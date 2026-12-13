// What floats over the map screen, and how the map makes room for it.
//
// The list of pins is a card over the map: top right, or along the bottom on a
// phone (the breakpoint of mapMobile.css). Google's own buttons are sent where
// the card never is, and camera moves treat the part of the map under the card
// as out of sight.

import { useCallback, useEffect, useRef, useState } from "react";
import { cancelFlight } from "@/lib/mapCamera";

const PHONE_LAYOUT = "(max-width: 768px)";

export function usePhoneLayout() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_LAYOUT).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE_LAYOUT);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

// Map options that put Google's zoom, camera and Street View buttons clear of
// the floating list.
export function controlPlacement(phone) {
  const { ControlPosition } = window.google.maps;
  const position = phone ? ControlPosition.RIGHT_TOP : ControlPosition.LEFT_BOTTOM;
  return {
    zoomControlOptions: { position },
    cameraControlOptions: { position },
    rotateControlOptions: { position },
    streetViewControlOptions: { position },
  };
}

// How long the list stays out of the way after the map was last moved by hand,
// and how far a finger may wander before a tap counts as a drag.
const REST_MS = 1200;
const TAP_SLOP = 6;
// A tap is over this soon, and a second one this soon after it and this close
// to it makes a double tap, which zooms the map in (Mapbox's own measures).
const TAP_MS = 500;
const DOUBLE_TAP_MS = 500;
const DOUBLE_TAP_REACH = 30;
// Inside the map's element, but not the map: dragging on these moves nothing.
const NOT_THE_MAP = "#setRadiusButton, .pinCard, .mapboxgl-popup, .mapboxgl-ctrl, .gm-style-iw, .gmnoprint";

/**
 * Whether the map is being moved by hand: dragged, pinched, zoomed with the
 * wheel or with a double tap. It stays true for a moment after the last touch,
 * so a string of moves counts as one. A single tap is not a move, and neither
 * is a finger resting on the map (see useLongPress). On a phone the floating
 * list steps aside while this is true (see PickerCard).
 *
 * paneRef: ref to the element the map is in. enabled: whether to watch at all.
 * Returns [inUse, release]; release() ends it at once (a pin was dropped, the
 * list was asked for).
 */
export function useMapInUse(paneRef, enabled) {
  const [inUse, setInUse] = useState(false);
  const stop = useRef(() => {});

  useEffect(() => {
    const pane = paneRef.current;
    if (!enabled || !pane) return undefined;

    // fingers and mouse buttons that went down on the map, and where
    const contacts = new Map();
    let moving = false;
    let timer = 0;
    // the last tap, in case the next one makes it a double tap: { at, x, y }
    let lastTap = null;

    const begin = () => {
      clearTimeout(timer);
      if (moving) return;
      moving = true;
      setInUse(true);
    };
    const end = () => {
      clearTimeout(timer);
      moving = false;
      setInUse(false);
    };
    const restSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(end, REST_MS);
    };
    stop.current = end;

    const down = (key, at, target) => {
      if (target?.closest?.(NOT_THE_MAP)) return;
      const now = performance.now();
      const spot = { x: at.clientX, y: at.clientY, since: now, still: true };
      contacts.set(key, spot);
      const doubleTap =
        lastTap != null &&
        now - lastTap.at < DOUBLE_TAP_MS &&
        Math.hypot(spot.x - lastTap.x, spot.y - lastTap.y) < DOUBLE_TAP_REACH;
      lastTap = null;
      // a second finger is a pinch, a second tap a zoom; a first one may still be a tap
      if (contacts.size > 1 || doubleTap) begin();
      // touched again while the list was on its way back: it waits
      else if (moving) clearTimeout(timer);
    };
    const moved = (key, at) => {
      const from = contacts.get(key);
      if (!from || Math.hypot(at.clientX - from.x, at.clientY - from.y) <= TAP_SLOP) return;
      from.still = false;
      begin();
    };
    const up = (key) => {
      const from = contacts.get(key);
      if (!from) return;
      contacts.delete(key);
      if (contacts.size > 0) return;
      const now = performance.now();
      if (from.still && now - from.since < TAP_MS) lastTap = { at: now, x: from.x, y: from.y };
      if (moving) restSoon();
    };

    // Fingers are followed through touch events, which keep coming whatever the
    // browser decides about the gesture; the mouse and pen through pointer events.
    const touchStart = (event) => {
      for (const touch of event.changedTouches) down(`t${touch.identifier}`, touch, event.target);
    };
    const touchMove = (event) => {
      for (const touch of event.changedTouches) moved(`t${touch.identifier}`, touch);
    };
    const touchEnd = (event) => {
      for (const touch of event.changedTouches) up(`t${touch.identifier}`);
    };
    const pointerDown = (event) => {
      if (event.pointerType !== "touch") down(`p${event.pointerId}`, event, event.target);
    };
    const pointerMove = (event) => {
      if (event.pointerType !== "touch") moved(`p${event.pointerId}`, event);
    };
    const pointerUp = (event) => {
      if (event.pointerType !== "touch") up(`p${event.pointerId}`);
    };
    const wheel = (event) => {
      if (event.target?.closest?.(NOT_THE_MAP)) return;
      begin();
      if (contacts.size === 0) restSoon();
    };

    // Heard on the way down, before the map's own handlers can keep an event to
    // themselves. A finger or button can be let go anywhere, so those are heard
    // on the window.
    const quiet = { capture: true, passive: true };
    pane.addEventListener("touchstart", touchStart, quiet);
    pane.addEventListener("pointerdown", pointerDown, quiet);
    pane.addEventListener("wheel", wheel, quiet);
    window.addEventListener("touchmove", touchMove, quiet);
    window.addEventListener("touchend", touchEnd, quiet);
    window.addEventListener("touchcancel", touchEnd, quiet);
    window.addEventListener("pointermove", pointerMove, quiet);
    window.addEventListener("pointerup", pointerUp, quiet);
    window.addEventListener("pointercancel", pointerUp, quiet);

    return () => {
      pane.removeEventListener("touchstart", touchStart, quiet);
      pane.removeEventListener("pointerdown", pointerDown, quiet);
      pane.removeEventListener("wheel", wheel, quiet);
      window.removeEventListener("touchmove", touchMove, quiet);
      window.removeEventListener("touchend", touchEnd, quiet);
      window.removeEventListener("touchcancel", touchEnd, quiet);
      window.removeEventListener("pointermove", pointerMove, quiet);
      window.removeEventListener("pointerup", pointerUp, quiet);
      window.removeEventListener("pointercancel", pointerUp, quiet);
      stop.current = () => {};
      end();
    };
  }, [paneRef, enabled]);

  const release = useCallback(() => stop.current(), []);
  return [inUse, release];
}

// How long a finger rests on the map before a pin drops under it, how far it
// may stray meanwhile, and how soon the press shows (a tap is over by then).
const HOLD_MS = 500;
const HOLD_SLOP = 10;
const HOLD_SHOWS_MS = 150;
// On the map, but not bare map: a press on a pin is about that pin.
const NOT_BARE_MAP = `${NOT_THE_MAP}, .nessPin, .gm-style [role="button"]`;

/**
 * Pressing and holding the bare map, the way a pin is dropped on a phone,
 * where a tap is too easily a slip and a double tap zooms in. One finger (or
 * the mouse button) held still for HOLD_MS; a drag, a second finger or an
 * early lift is not one.
 *
 * paneRef: ref to the element the map is in. enabled: whether to watch at all.
 * onLongPress(clientX, clientY): the press was held to the end, there.
 * Returns where a press is under way, { x, y } in pixels from the pane's
 * top-left corner, or null: the screen shows it closing in on the spot.
 */
export function useLongPress(paneRef, enabled, onLongPress) {
  const [held, setHeld] = useState(null);
  const act = useRef(onLongPress);
  act.current = onLongPress;

  useEffect(() => {
    const pane = paneRef.current;
    if (!enabled || !pane) return undefined;

    // the press that may last: { key, x, y (where it began), nowX, nowY, shows, ends }
    let press = null;

    const drop = () => {
      if (!press) return;
      clearTimeout(press.shows);
      clearTimeout(press.ends);
      press = null;
      setHeld(null);
    };
    const complete = () => {
      if (!press) return;
      const { nowX, nowY } = press;
      drop();
      act.current?.(nowX, nowY);
    };
    const start = (key, at, target) => {
      drop();
      if (target?.closest?.(NOT_BARE_MAP)) return;
      const mine = { key, x: at.clientX, y: at.clientY, nowX: at.clientX, nowY: at.clientY };
      mine.shows = setTimeout(() => {
        const frame = pane.getBoundingClientRect();
        setHeld({ x: mine.nowX - frame.left, y: mine.nowY - frame.top });
      }, HOLD_SHOWS_MS);
      mine.ends = setTimeout(complete, HOLD_MS);
      press = mine;
    };
    const move = (key, at) => {
      if (press?.key !== key) return;
      press.nowX = at.clientX;
      press.nowY = at.clientY;
      if (Math.hypot(at.clientX - press.x, at.clientY - press.y) > HOLD_SLOP) drop();
    };
    const end = (key) => {
      if (press?.key === key) drop();
    };

    const touchStart = (event) => {
      // a second finger makes it a pinch
      if (event.touches.length > 1) drop();
      else start(`t${event.touches[0].identifier}`, event.touches[0], event.target);
    };
    const touchMove = (event) => {
      if (event.touches.length > 1) drop();
      else for (const touch of event.changedTouches) move(`t${touch.identifier}`, touch);
    };
    const touchEnd = (event) => {
      for (const touch of event.changedTouches) end(`t${touch.identifier}`);
    };
    const pointerDown = (event) => {
      if (event.pointerType === "touch") return;
      if (event.button === 0) start(`p${event.pointerId}`, event, event.target);
      else drop();
    };
    const pointerMove = (event) => {
      if (event.pointerType !== "touch") move(`p${event.pointerId}`, event);
    };
    const pointerUp = (event) => {
      if (event.pointerType !== "touch") end(`p${event.pointerId}`);
    };
    // Android has its own idea of how long a long press is, and says so with
    // this event (a browser menu would follow). With a finger resting on the
    // map, that is the long press.
    const menu = (event) => {
      if (!press || !press.key.startsWith("t")) return;
      event.preventDefault();
      complete();
    };

    const quiet = { capture: true, passive: true };
    pane.addEventListener("touchstart", touchStart, quiet);
    pane.addEventListener("pointerdown", pointerDown, quiet);
    pane.addEventListener("wheel", drop, quiet);
    pane.addEventListener("contextmenu", menu, true);
    window.addEventListener("touchmove", touchMove, quiet);
    window.addEventListener("touchend", touchEnd, quiet);
    window.addEventListener("touchcancel", touchEnd, quiet);
    window.addEventListener("pointermove", pointerMove, quiet);
    window.addEventListener("pointerup", pointerUp, quiet);
    window.addEventListener("pointercancel", pointerUp, quiet);
    window.addEventListener("blur", drop);

    return () => {
      pane.removeEventListener("touchstart", touchStart, quiet);
      pane.removeEventListener("pointerdown", pointerDown, quiet);
      pane.removeEventListener("wheel", drop, quiet);
      pane.removeEventListener("contextmenu", menu, true);
      window.removeEventListener("touchmove", touchMove, quiet);
      window.removeEventListener("touchend", touchEnd, quiet);
      window.removeEventListener("touchcancel", touchEnd, quiet);
      window.removeEventListener("pointermove", pointerMove, quiet);
      window.removeEventListener("pointerup", pointerUp, quiet);
      window.removeEventListener("pointercancel", pointerUp, quiet);
      window.removeEventListener("blur", drop);
      drop();
    };
  }, [paneRef, enabled]);

  return held;
}

// The place under a point of the screen (clientX, clientY) on Google's map,
// as { lat, lng }, or null if it cannot be told. `lens`: see screenLens.
export function placeUnder(lens, pane, clientX, clientY) {
  const projection = lens?.getProjection?.();
  if (!projection || !pane) return null;
  const frame = pane.getBoundingClientRect();
  const at = projection.fromContainerPixelToLatLng(
    new window.google.maps.Point(clientX - frame.left, clientY - frame.top)
  );
  return at ? { lat: at.lat(), lng: at.lng() } : null;
}

// The floating list's box on screen as it is at rest. While the map is being
// moved on a phone the list shrinks to its heading (see PickerCard, which
// keeps the height it will come back to), and the map has to leave room for
// all of it, not for the heading.
function listBox(card) {
  const box = card.getBoundingClientRect();
  const height = Math.max(box.height, Number(card.dataset.restHeight) || 0);
  // it hangs from the bottom of the screen on a phone, from the top otherwise
  const top = window.matchMedia(PHONE_LAYOUT).matches ? box.bottom - height : box.top;
  return { left: box.left, right: box.right, top, bottom: top + height };
}

/**
 * The part of the map the floating list covers, in pixels from the top-left
 * corner of `pane` (the map's element), or null when it covers nothing: there
 * is no list, or it is under the results dock.
 */
export function coveredByList(pane, card) {
  if (!pane || !card || card.closest(".has-results")) return null;
  const frame = pane.getBoundingClientRect();
  const box = listBox(card);
  return {
    left: box.left - frame.left,
    right: box.right - frame.left,
    top: box.top - frame.top,
    bottom: box.bottom - frame.top,
  };
}

// How much of the map the floating list keeps for itself, in pixels: a strip
// down the right-hand side, or along the bottom on a phone. Camera moves aim
// for the middle of what is left.
export function roomTakenByList(pane, card) {
  const room = { right: 0, bottom: 0 };
  const covered = coveredByList(pane, card);
  if (!covered) return room;
  const map = pane.getBoundingClientRect();
  if (covered.right - covered.left > map.width / 2) room.bottom = Math.max(0, map.height - covered.top);
  else room.right = Math.max(0, map.width - covered.left);
  return room;
}

// Google only says where a place is on screen through an overlay: this one
// draws nothing and is kept for that. Give it back with lens.setMap(null).
export function screenLens(map) {
  const lens = new window.google.maps.OverlayView();
  lens.onAdd = () => {};
  lens.draw = () => {};
  lens.onRemove = () => {};
  lens.setMap(map);
  return lens;
}

// Room a pin's card needs around the tip of its pin (it opens above the pin),
// and the gap to keep from the map's edges and from the floating list.
const PIN_CARD = { above: 226, below: 14, side: 158 };
const CLEARANCE = 12;

// Where on the map a pin should rest for its card to be whole: inside the map
// and clear of `blocked`, the floating list. Everything is in pixels from the
// map's top-left corner; `point` is where the pin would be otherwise.
export function restingPoint(point, size, blocked) {
  const span = {
    left: CLEARANCE + PIN_CARD.side,
    right: size.width - CLEARANCE - PIN_CARD.side,
    top: CLEARANCE + PIN_CARD.above,
    bottom: size.height - CLEARANCE - PIN_CARD.below,
  };
  // a map too small for the card: settle for its middle
  const within = (value, low, high) => (low > high ? (low + high) / 2 : Math.min(Math.max(value, low), high));
  const x = within(point.x, span.left, span.right);
  const y = within(point.y, span.top, span.bottom);
  if (!blocked) return { x, y };

  const covered =
    x + PIN_CARD.side + CLEARANCE > blocked.left &&
    x - PIN_CARD.side - CLEARANCE < blocked.right &&
    y + PIN_CARD.below + CLEARANCE > blocked.top &&
    y - PIN_CARD.above - CLEARANCE < blocked.bottom;
  if (!covered) return { x, y };

  // step aside by the shortest way that still fits on the map
  const ways = [
    { x: blocked.left - CLEARANCE - PIN_CARD.side, y },
    { x: blocked.right + CLEARANCE + PIN_CARD.side, y },
    { x, y: blocked.top - CLEARANCE - PIN_CARD.below },
    { x, y: blocked.bottom + CLEARANCE + PIN_CARD.above },
  ].filter((way) => way.x >= span.left && way.x <= span.right && way.y >= span.top && way.y <= span.bottom);
  ways.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return ways[0] ?? { x, y };
}

/**
 * Moves the map so a pin's card can be read. Chosen from the list (`toCentre`)
 * the pin is brought to the middle of the visible map; tapped on the map it
 * moves only as far as it has to, and not at all if its card is already whole.
 *
 * screen: { map, lens (see screenLens), pane (the map's element), card (the
 * floating list's element, if any) }. pin: { lat, lng }.
 */
export function bringPinIntoView({ map, lens, pane, card }, pin, toCentre) {
  if (!map || !pane) return;
  cancelFlight(map); // a camera move still under way would undo this one
  const projection = lens?.getProjection?.();
  if (!projection) {
    if (toCentre) map.panTo?.(pin);
    return;
  }

  const frame = pane.getBoundingClientRect();
  const size = { width: frame.width, height: frame.height };
  const blocked = coveredByList(pane, card);

  const room = roomTakenByList(pane, card);
  let point = { x: (size.width - room.right) / 2, y: (size.height - room.bottom) / 2 };
  if (!toCentre) {
    const now = projection.fromLatLngToContainerPixel(new window.google.maps.LatLng(pin.lat, pin.lng));
    if (now && Number.isFinite(now.x) && Number.isFinite(now.y)) point = { x: now.x, y: now.y };
  }
  const rest = restingPoint(point, size, blocked);
  if (!toCentre && Math.hypot(rest.x - point.x, rest.y - point.y) < 1) return;

  // The pin lands on `rest` when the map is centred as far from the pin as its
  // centre is from `rest` today.
  const there = projection.fromContainerPixelToLatLng(new window.google.maps.Point(rest.x, rest.y));
  const centre = map.getCenter?.();
  if (!there || !centre) {
    map.panTo?.(pin);
    return;
  }
  map.panTo({
    lat: pin.lat - (there.lat() - centre.lat()),
    lng: pin.lng - (there.lng() - centre.lng()),
  });
}
