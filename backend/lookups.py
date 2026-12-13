"""Calls to outside services, made here so their keys stay on the server.

The app needs three services that are paid for by key: TomTom (the places
around a pin), OpenCage (the name of the place a pin sits on) and Gemini (the
explanation of a result). The browser asks this backend and the backend asks
the service, so none of those keys is ever sent to a browser.

Every route needs a login. The keys are read from the environment:
TOM_TOM_KEY, OPENCAGE_KEY and GEMINI_KEY.
"""

import os
import re
import threading
import time

import requests
from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

lookups = Blueprint("lookups", __name__)

TOMTOM_NEARBY = "https://api.tomtom.com/search/2/nearbySearch/.json"
OPENCAGE_GEOCODE = "https://api.opencagedata.com/geocode/v1/json"
GEMINI_MODELS = "https://generativelanguage.googleapis.com/v1/models"
# GEMINI_MODEL in the environment replaces it, for when this model is retired
DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite"

LOOKUP_TIMEOUT = 15  # seconds to wait for TomTom or OpenCage
SUMMARY_TIMEOUT = 60  # seconds to wait for Gemini

MAX_SEARCH_RADIUS = 50000  # metres: the widest search TomTom allows
MAX_SEARCH_LIMIT = 100  # the most places TomTom returns for one search
CATEGORY_IDS = re.compile(r"\d{1,10}(,\d{1,10}){0,9}")

# The explanation is the one route that takes free text and costs money for
# every call, so it is bounded: how long the question may be, how long the
# answer may be, and how many one person may ask for in a while.
MAX_PROMPT_CHARS = 40000
MAX_SUMMARY_TOKENS = 2048
SUMMARIES_PER_WINDOW = 20
SUMMARY_WINDOW = 600  # seconds

# the part of an OpenCage address that names a pin, first one found wins
PLACE_PARTS = ("suburb", "town", "road", "neighbourhood", "village", "city_district", "city", "county")

_http = requests.Session()
_recent_summaries = {}
_recent_lock = threading.Lock()


def _number(given, name, low, high):
    """given[name] as a number from low to high, else None."""
    value = given.get(name)
    try:
        value = None if isinstance(value, bool) else float(value)
    except (TypeError, ValueError):
        return None
    return value if value is not None and low <= value <= high else None


def _failed(service, reason):
    """The answer when an outside service let us down. Only the service and a
    status or error type are logged and returned, never the error's own text:
    requests puts the address in it, and the address carries the key."""
    print(f"{service} lookup failed: {reason}")
    return jsonify({"msg": f"{service} did not answer"}), 502


def _ask(service, send):
    """Run one request to an outside service. Returns (data, None) with its
    JSON answer, or (None, response) with the answer to give instead."""
    try:
        reply = send()
    except requests.RequestException as error:
        return None, _failed(service, type(error).__name__)
    if reply.status_code != 200:
        return None, _failed(service, f"HTTP {reply.status_code}")
    try:
        return reply.json(), None
    except ValueError:
        return None, _failed(service, "an answer that is not JSON")


def _may_summarise(username):
    """True, and counted, unless this person has had SUMMARIES_PER_WINDOW
    explanations in the last SUMMARY_WINDOW seconds."""
    now = time.monotonic()
    with _recent_lock:
        recent = [at for at in _recent_summaries.get(username, ()) if now - at < SUMMARY_WINDOW]
        allowed = len(recent) < SUMMARIES_PER_WINDOW
        if allowed:
            recent.append(now)
        _recent_summaries[username] = recent
        return allowed


@lookups.route("/api/v1/get_amenities", methods=["POST"])
@jwt_required()
def amenities():
    """The places of one category around a point, as TomTom lists them:
    {"summary": {"numResults": ...}, "results": [...]}.

    The search is sent as JSON to this one address, not in the address itself:
    a comparison makes dozens of these in a row, and a browser on another
    domain asks permission once per address before it sends anything."""
    key = os.environ.get("TOM_TOM_KEY")
    if not key:
        return jsonify({"msg": "Amenity search is not set up on the server"}), 503

    asked = request.get_json(silent=True)
    asked = asked if isinstance(asked, dict) else {}
    latitude = _number(asked, "latitude", -90, 90)
    longitude = _number(asked, "longitude", -180, 180)
    radius = _number(asked, "radius", 1, MAX_SEARCH_RADIUS)
    limit = _number(asked, "limit", 1, MAX_SEARCH_LIMIT)
    category = asked.get("category_id")
    category = str(category) if isinstance(category, (int, str)) and not isinstance(category, bool) else ""
    if None in (latitude, longitude, radius, limit) or not CATEGORY_IDS.fullmatch(category):
        return jsonify({"msg": "latitude, longitude, radius, limit and category_id are needed"}), 400

    data, problem = _ask("TomTom", lambda: _http.get(TOMTOM_NEARBY, timeout=LOOKUP_TIMEOUT, params={
        "key": key,
        "lat": latitude,
        "lon": longitude,
        "radius": int(radius),
        "limit": int(limit),
        "categorySet": category,
    }))
    if problem:
        return problem
    return jsonify(data), 200


@lookups.route("/api/v1/place_name", methods=["GET"])
@jwt_required()
def place_name():
    """What the place at a point is called, to label a pin: {"name": ...}.
    The name is null when OpenCage has none for it."""
    key = os.environ.get("OPENCAGE_KEY")
    if not key:
        return jsonify({"msg": "Place names are not set up on the server"}), 503

    lat = _number(request.args, "lat", -90, 90)
    lng = _number(request.args, "lng", -180, 180)
    if lat is None or lng is None:
        return jsonify({"msg": "lat and lng are needed"}), 400

    data, problem = _ask("OpenCage", lambda: _http.get(OPENCAGE_GEOCODE, timeout=LOOKUP_TIMEOUT, params={
        "key": key,
        "q": f"{lat},{lng}",
        "limit": 1,
        "no_annotations": 1,
    }))
    if problem:
        return problem

    results = data.get("results") if isinstance(data, dict) else None
    parts = results[0].get("components") if results and isinstance(results[0], dict) else None
    parts = parts if isinstance(parts, dict) else {}
    name = next((parts[part] for part in PLACE_PARTS if parts.get(part)), None)
    return jsonify({"name": name}), 200


@lookups.route("/api/v1/summary", methods=["POST"])
@jwt_required()
def summary():
    """Gemini's answer to the app's question about a result: {"text": ...}."""
    key = os.environ.get("GEMINI_KEY")
    if not key:
        return jsonify({"msg": "Explanations are not set up on the server"}), 503

    body = request.get_json(silent=True)
    prompt = body.get("prompt") if isinstance(body, dict) else None
    if not isinstance(prompt, str) or not prompt.strip():
        return jsonify({"msg": "A prompt is needed"}), 400
    if len(prompt) > MAX_PROMPT_CHARS:
        return jsonify({"msg": "The prompt is too long"}), 413
    if not _may_summarise(get_jwt_identity()):
        return jsonify({"msg": "Too many explanations in a short time. Try again in a few minutes."}), 429

    model = os.environ.get("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL
    data, problem = _ask("Gemini", lambda: _http.post(
        f"{GEMINI_MODELS}/{model}:generateContent",
        timeout=SUMMARY_TIMEOUT,
        headers={"x-goog-api-key": key},
        json={
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"maxOutputTokens": MAX_SUMMARY_TOKENS},
        },
    ))
    if problem:
        return problem

    try:
        parts = data["candidates"][0]["content"]["parts"]
        text = "".join(part.get("text", "") for part in parts)
    except (KeyError, IndexError, TypeError, AttributeError):
        text = ""
    if not text.strip():
        # Gemini answered, but with nothing to show (a blocked or empty reply)
        return _failed("Gemini", "an answer with no text")
    return jsonify({"text": text}), 200
