// The Mapbox map's opening view, while nobody has picked a place yet: the Earth
// from far off, turning slowly eastwards until someone takes the map.

import { pitchForZoom } from "@/lib/mapboxCamera";
import { prefersReducedMotion } from "@/lib/ringMotion";

// The middle of India: where the turning Earth is headed first.
const INDIA = { lat: 22, lng: 78.9 };
// How fast the Earth turns, in degrees of longitude a second, and how long
// after it starts India is in the middle of the map. The view opens that much
// to the west of India (over Arabia) and carries on east past it afterwards.
const TURN = 1.5;
const INDIA_AFTER = 15; // seconds
// The turn is made in goes of this many degrees. Mapbox takes the short way
// round, so a go is under 180; and a short one means a tab left in the
// background comes back near where it was.
const TURN_STEP = 30;

// How the Earth sits in the map. Its far edge shows this share of the way down
// the open map (what the floating list leaves free), with sky above it...
const SKY = 0.13;
// ...but the globe is drawn no larger than this, its radius in map widths: on
// a narrow map, India (29 degrees across) then still fits from side to side.
const WIDEST = 2.18;
// Mapbox draws a globe up to zoom 5 or so.
const ZOOM_RANGE = [1.5, 4.6];
// Mapbox's camera looks at the middle of the map from this many map heights
// away (its field of view is 36.87 degrees).
const CAMERA_AWAY = 1.5;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const rad = (degrees) => (degrees * Math.PI) / 180;
const deg = (radians) => (radians * 180) / Math.PI;

function smoothstep(from, to, value) {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

// The value between low and high at which a rising function reaches `wanted`.
function whereReaches(rising, wanted, low, high) {
  let below = low;
  let above = high;
  for (let i = 0; i < 40; i++) {
    const middle = (below + above) / 2;
    if (rising(middle) < wanted) below = middle;
    else above = middle;
  }
  return (below + above) / 2;
}

// ---- Where the globe falls on screen ---------------------------------------
//
// Seen from the side: the globe is a circle of `radius` pixels, and the camera
// looks at a point on it from `away` pixels off, leaning `pitch` (radians) from
// straight above that point, towards the north.

// How many pixels above the middle of the map the globe's far edge shows.
function horizonAbove(radius, away, pitch) {
  // from the camera to the globe's centre
  const reach = Math.hypot(away * Math.sin(pitch), radius + away * Math.cos(pitch));
  // half of what the globe fills of the view, less how far its centre lies
  // under the line of sight
  const fills = Math.asin(radius / reach);
  const under = Math.acos((away + radius * Math.cos(pitch)) / reach);
  return away * Math.tan(fills - under);
}

// How many degrees north of the map's centre the place is that shows `up`
// pixels above the middle of the map (south of it and below: negative). Null
// when that pixel shows sky.
function degreesNorth(up, radius, away, pitch) {
  // the line of sight through that pixel, as an angle from straight down
  const slope = pitch + Math.atan(up / away);
  const ray = [Math.sin(slope), -Math.cos(slope)];
  // the camera, measured from the globe's centre
  const eye = [-away * Math.sin(pitch), away * Math.cos(pitch) + radius];
  const along = eye[0] * ray[0] + eye[1] * ray[1];
  const inside = along * along - (eye[0] ** 2 + eye[1] ** 2 - radius ** 2);
  if (inside < 0) return null;
  const far = -along - Math.sqrt(inside);
  return deg(Math.atan2(eye[0] + far * ray[0], eye[1] + far * ray[1]));
}

// The globe's radius on screen, in pixels, at a zoom, with the camera over
// latitude `lat` on a map `size` pixels on its longer side. Far out, Mapbox
// draws the globe as large as its flat map is at latitude 45; close in, as
// large as the flat map is at the camera's own latitude. It goes from one to
// the other between zoom 3 and 5 (sooner on a map under 1024 pixels).
function globeRadius(zoom, lat, size) {
  const sooner = Math.log2(Math.min(1024, size) / 1024);
  const blend = smoothstep(3 + sooner, 5 + sooner, zoom);
  const farOut = 1 / Math.cos(rad(45));
  const closeIn = 1 / Math.cos(rad(lat));
  return (512 * 2 ** zoom * (farOut + (closeIn - farOut) * blend)) / (2 * Math.PI);
}

/**
 * Where the camera starts: { lng, lat, zoom, pitch }, the Earth with sky above
 * its edge and India coming up on the right.
 *
 * pane: the map's element. coveredBottom: how many pixels at its foot lie
 * under the floating list of pins (on a phone); the Earth is placed in the
 * rest.
 */
export function globeView(pane, coveredBottom = 0) {
  // with reduced motion the Earth does not turn: India is there from the start
  const lng = prefersReducedMotion() ? INDIA.lng : INDIA.lng - TURN * INDIA_AFTER;
  const lean = pitchForZoom(ZOOM_RANGE[0]);
  const width = pane?.clientWidth ?? 0;
  const height = pane?.clientHeight ?? 0;
  if (!(width > 0 && height > 0)) return { lng, lat: INDIA.lat, zoom: 3.4, pitch: lean };

  const pitch = rad(lean);
  const away = CAMERA_AWAY * height;
  const size = Math.max(width, height);
  const open = Math.max(height - coveredBottom, height * 0.4);

  // The globe as large as puts its edge where it is wanted...
  const edgeWanted = height / 2 - SKY * open;
  const fitted = whereReaches((radius) => horizonAbove(radius, away, pitch), edgeWanted, height * 0.05, height * 8);
  // ...within what a narrow map can show of India, and what Mapbox draws as a globe
  const radius = clamp(
    Math.min(fitted, WIDEST * width),
    globeRadius(ZOOM_RANGE[0], INDIA.lat, size),
    globeRadius(ZOOM_RANGE[1], INDIA.lat, size)
  );

  // India's middle goes halfway between the globe's edge and the foot of the
  // open map: the camera looks that much north or south of it.
  const edge = height / 2 - horizonAbove(radius, away, pitch);
  const indiaUp = height / 2 - (edge + open) / 2;
  const lat = clamp(INDIA.lat - (degreesNorth(indiaUp, radius, away, pitch) ?? 0), -10, 40);

  const zoom = whereReaches((level) => globeRadius(level, lat, size), radius, ZOOM_RANGE[0] - 1, ZOOM_RANGE[1] + 1);
  return { lng, lat, zoom: clamp(zoom, ...ZOOM_RANGE), pitch: lean };
}

// ---- The turn --------------------------------------------------------------

// Marks the camera moves of the turn: ours (see lib/mapboxCamera.js), and the
// globe's in particular.
const TURNING = { nessCamera: true, nessGlobe: true };

/**
 * Turns the Earth under the camera, eastwards along the latitude the camera is
 * over, for as long as nothing else moves the map. A drag, the wheel, a zoom
 * button or a flight to somewhere ends it for good.
 *
 * Returns { start(), stop(), destroy() }.
 */
export function createGlobeTurn(map) {
  let turning = false;
  // when the go under way began
  let began = 0;
  const goMs = (TURN_STEP / TURN) * 1000;

  const go = () => {
    const centre = map.getCenter();
    began = performance.now();
    map.easeTo(
      { center: [centre.lng + TURN_STEP, centre.lat], duration: goMs, easing: (t) => t },
      TURNING
    );
  };

  // Any other move that starts has taken the map.
  const onMoveStart = (event) => {
    if (!event.nessGlobe) turning = false;
  };
  // A go that ran its full time is followed by the next. One that was cut
  // short was interrupted, and (with the turn still on) only something that
  // moved the map can have done that.
  const onMoveEnd = (event) => {
    if (!turning || !event.nessGlobe) return;
    if (performance.now() - began >= goMs - 20) go();
    else turning = false;
  };
  map.on("movestart", onMoveStart);
  map.on("moveend", onMoveEnd);

  return {
    start() {
      // with reduced motion Mapbox would jump through every go at once
      if (turning || prefersReducedMotion()) return;
      turning = true;
      go();
    },
    stop() {
      if (!turning) return;
      turning = false;
      map.stop();
    },
    destroy() {
      turning = false;
      map.off("movestart", onMoveStart);
      map.off("moveend", onMoveEnd);
    },
  };
}
