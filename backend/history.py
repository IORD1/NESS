"""Past comparisons ("runs").

Every finished comparison is stored as one MongoDB document that belongs to
the user who ran it, so the profile page can list them and open one again.
"""

import datetime
import math

from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

# Only the newest runs are kept for each user; older ones are removed when a
# new one is saved.
MAX_RUNS_PER_USER = 50
MAX_SUMMARY_CHARS = 20000
# dates are stored to the millisecond; the id settles two runs saved in the same one
NEWEST_FIRST = [("createdAt", -1), ("_id", -1)]

history = Blueprint("history", __name__)

_runs = None
_index_ready = False


def init_history(app, collection):
    """Point the history at its collection and add its routes to the app."""
    global _runs
    _runs = collection
    app.register_blueprint(history)


def _clean(value):
    """A copy of `value` that both MongoDB and JSON can hold: plain Python
    types only, with NaN and infinity (pandas' "no value") turned into None."""
    if isinstance(value, dict):
        return {str(key): _clean(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_clean(item) for item in value]
    if hasattr(value, "item") and not isinstance(value, (str, bytes)):
        value = value.item()  # numpy number -> Python number
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if value is None or isinstance(value, (str, bool, int, float)):
        return value
    return str(value)


def _iso(moment):
    """MongoDB hands dates back without a timezone; they are UTC."""
    if not isinstance(moment, datetime.datetime):
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=datetime.timezone.utc)
    return moment.astimezone(datetime.timezone.utc).isoformat().replace("+00:00", "Z")


def _object_id(run_id):
    try:
        return ObjectId(run_id)
    except (InvalidId, TypeError):
        return None


def _ranking(result):
    """The ranked places of one run: name, score and picture, best first."""
    result = result or {}
    order = result.get("givenOrder") or []
    images = result.get("locationImageUrl") or []
    used = set()
    ranking = []
    for entry in result.get("results") or []:
        name = entry.get("index")
        # everything but the ranking comes back in the order the pins were placed
        at = next((i for i, given in enumerate(order) if given == name and i not in used), None)
        if at is not None:
            used.add(at)
        ranking.append({
            "name": name,
            "score": entry.get("value"),
            "image": images[at] if at is not None and at < len(images) else None,
        })
    return ranking


def save_run(username, result, locations, radius):
    """Store one finished comparison. Returns its id, or None when it could
    not be saved: the comparison itself must still be answered."""
    global _index_ready
    try:
        if not _index_ready:
            _runs.create_index([("username", 1), ("createdAt", -1)])
            _index_ready = True

        run_id = _runs.insert_one({
            "username": username,
            "createdAt": datetime.datetime.now(datetime.timezone.utc),
            "radius": _clean(radius),
            "locations": [
                {"name": place.get("name"), "lat": _clean(place.get("lat")), "lng": _clean(place.get("lng"))}
                for place in locations
            ],
            "result": _clean(result),
            "summary": None,
        }).inserted_id

        # keep only the newest MAX_RUNS_PER_USER
        extra = _runs.find({"username": username}, {"_id": 1}).sort(NEWEST_FIRST).skip(MAX_RUNS_PER_USER)
        extra_ids = [doc["_id"] for doc in extra]
        if extra_ids:
            _runs.delete_many({"_id": {"$in": extra_ids}})

        return str(run_id)
    except Exception as error:
        print("Could not save the run to the history:", error)
        return None


@history.route("/api/v1/runs", methods=["GET"])
@jwt_required()
def list_runs():
    """The signed-in user's runs, newest first, without the full results."""
    try:
        cursor = _runs.find(
            {"username": get_jwt_identity()},
            {"createdAt": 1, "radius": 1, "result.results": 1, "result.givenOrder": 1, "result.locationImageUrl": 1},
        ).sort(NEWEST_FIRST).limit(MAX_RUNS_PER_USER)
        runs = [{
            "id": str(doc["_id"]),
            "createdAt": _iso(doc.get("createdAt")),
            "radius": doc.get("radius"),
            "ranking": _ranking(doc.get("result")),
        } for doc in cursor]
        return jsonify({"runs": runs, "keeps": MAX_RUNS_PER_USER}), 200
    except Exception as error:
        return jsonify({"msg": "Could not load the history", "error": str(error)}), 500


@history.route("/api/v1/runs/<run_id>", methods=["GET"])
@jwt_required()
def get_run(run_id):
    """One run in full. Someone else's run answers 404, the same as a missing one."""
    try:
        doc = _runs.find_one({"_id": _object_id(run_id), "username": get_jwt_identity()})
        if not doc:
            return jsonify({"msg": "Run not found"}), 404
        return jsonify({"run": {
            "id": str(doc["_id"]),
            "createdAt": _iso(doc.get("createdAt")),
            "radius": doc.get("radius"),
            "locations": doc.get("locations") or [],
            "result": doc.get("result") or {},
            "summary": doc.get("summary"),
        }}), 200
    except Exception as error:
        return jsonify({"msg": "Could not load the run", "error": str(error)}), 500


@history.route("/api/v1/runs/<run_id>", methods=["PATCH"])
@jwt_required()
def update_run(run_id):
    """Attach the AI's explanation to a run once the app has it."""
    try:
        summary = (request.get_json(silent=True) or {}).get("summary")
        if not isinstance(summary, str) or not summary.strip():
            return jsonify({"msg": "A summary is required"}), 400
        outcome = _runs.update_one(
            {"_id": _object_id(run_id), "username": get_jwt_identity()},
            {"$set": {"summary": summary[:MAX_SUMMARY_CHARS]}},
        )
        if outcome.matched_count == 0:
            return jsonify({"msg": "Run not found"}), 404
        return jsonify({"msg": "Summary saved"}), 200
    except Exception as error:
        return jsonify({"msg": "Could not save the summary", "error": str(error)}), 500


@history.route("/api/v1/runs/<run_id>", methods=["DELETE"])
@jwt_required()
def delete_run(run_id):
    try:
        outcome = _runs.delete_one({"_id": _object_id(run_id), "username": get_jwt_identity()})
        if outcome.deleted_count == 0:
            return jsonify({"msg": "Run not found"}), 404
        return jsonify({"msg": "Run deleted"}), 200
    except Exception as error:
        return jsonify({"msg": "Could not delete the run", "error": str(error)}), 500
