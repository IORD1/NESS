// Camera moves for the Mapbox map: what mapCamera.js and bringPinIntoView (in
// mapLayout.js) do on Google Maps. Every function takes the mapboxgl.Map.

import { FRAMED_ENOUGH, FRAMED_SHARE, maxTiltForZoom } from "@/lib/mapCamera";
import { coveredByList, restingPoint, roomTakenByList } from "@/lib/mapLayout";
import { easeInOut, prefersReducedMotion } from "@/lib/ringMotion";

// Mapbox counts zoom on 512px tiles and Google on 256px ones, so the same view
// is one level lower here.
const GOOGLE_ZOOM = 1;
// Metres per pixel at zoom 0 on the equator.
const METRES_PER_PIXEL = 78271.51696;
// Mapbox would lean further, but past this the far distance costs a lot to draw.
const STEEPEST = 60;
// Marks the camera moves made here, to tell them from the user's own.
const OURS = { nessCamera: true };

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// How far the camera leans at each zoom: the overview nearly from above, the
// streets in 3D. The same curve as the Google map's.
export const pitchForZoom = (zoom) => Math.min(STEEPEST, maxTiltForZoom(zoom + GOOGLE_ZOOM));

/**
 * Keeps the camera leaning as far as pitchForZoom says, so zooming in turns
 * the overview into a street-level 3D view (a zoom gesture alone leaves the
 * pitch where it was). Someone who has set the pitch themselves, by dragging
 * or with the compass, is left alone until they bring it back.
 *
 * Returns { following(), stop() }.
 */
export function keepLeaning(map) {
  let following = true;

  const onPitchEnd = (event) => {
    if (event.nessCamera) return;
    following = Math.abs(map.getPitch() - pitchForZoom(map.getZoom())) < 3;
  };
  const onMoveEnd = (event) => {
    // Only after a move that was not made here: answering our own moves could
    // go round for ever if Mapbox ever holds the pitch short of what is asked.
    if (!following || event.nessCamera) return;
    const pitch = pitchForZoom(map.getZoom());
    if (Math.abs(map.getPitch() - pitch) > 0.5) map.easeTo({ pitch, duration: 350 }, OURS);
  };

  map.on("pitchend", onPitchEnd);
  map.on("moveend", onMoveEnd);
  return {
    following: () => following,
    stop() {
      map.off("pitchend", onPitchEnd);
      map.off("moveend", onMoveEnd);
    },
  };
}

/**
 * Eases the camera until a circular area (centre { lat, lng }, radius in
 * metres) sits comfortably in view, centred. Does nothing when the area is
 * already a reasonable size on screen, or when the user prefers reduced motion.
 * Touching the map hands the camera straight back to the user (Mapbox does).
 *
 * lean: what keepLeaning returned. covered: { right, bottom } in pixels, the
 * strip of the map that lies under the floating list of pins; the area is
 * sized for, and centred in, the rest.
 *
 * Returns how long the move will take, in ms (0 when the camera stays put).
 */
export function flyToArea(map, lean, centre, radius, covered = {}) {
  if (!map || !(radius > 0)) return 0;
  const box = map.getContainer();
  const side = Math.min(box.clientWidth - (covered.right ?? 0), box.clientHeight - (covered.bottom ?? 0));
  if (!(side > 0)) return 0;

  const zoom = map.getZoom();
  const scale = METRES_PER_PIXEL * Math.cos((centre.lat * Math.PI) / 180);
  const share = (2 * radius) / (scale / 2 ** zoom) / side;
  if (share >= FRAMED_ENOUGH[0] && share <= FRAMED_ENOUGH[1]) return 0;
  if (prefersReducedMotion()) return 0;

  const target = clamp(Math.log2((scale * side * FRAMED_SHARE) / (2 * radius)), 2, 19);
  const duration = clamp(500 + 180 * Math.abs(target - zoom), 600, 1400);
  map.easeTo(
    {
      center: [centre.lng, centre.lat],
      zoom: target,
      pitch: lean?.following() ? pitchForZoom(target) : map.getPitch(),
      // where the centre lands, measured from the middle of the map
      offset: [-(covered.right ?? 0) / 2, -(covered.bottom ?? 0) / 2],
      duration,
      easing: easeInOut,
    },
    OURS
  );
  return duration;
}

/**
 * Moves the map so a pin's card can be read. Chosen from the list (`toCentre`)
 * the pin is brought to the middle of the visible map; tapped on the map it
 * moves only as far as it has to, and not at all if its card is already whole.
 *
 * list: the floating list's element, if any. pin: { lat, lng }.
 */
export function showPin(map, list, pin, toCentre) {
  if (!map) return;
  const pane = map.getContainer();
  const frame = pane.getBoundingClientRect();
  const size = { width: frame.width, height: frame.height };
  // the list as it is at rest, even if it has stepped aside for the moment
  const blocked = coveredByList(pane, list);

  const room = roomTakenByList(pane, list);
  let point = { x: (size.width - room.right) / 2, y: (size.height - room.bottom) / 2 };
  if (!toCentre) {
    const now = map.project([pin.lng, pin.lat]);
    if (Number.isFinite(now.x) && Number.isFinite(now.y)) point = { x: now.x, y: now.y };
  }
  const rest = restingPoint(point, size, blocked);
  if (!toCentre && Math.hypot(rest.x - point.x, rest.y - point.y) < 1) return;

  map.easeTo(
    {
      center: [pin.lng, pin.lat],
      offset: [rest.x - size.width / 2, rest.y - size.height / 2],
      duration: 450,
    },
    OURS
  );
}

// Room left around the pins when all of them are brought into view, in pixels.
const FRAME_MARGIN = 56;
// The zoom for a single pin, and the closest the camera goes for several.
const FRAME_ZOOM = 13;
const FRAME_CLOSEST = 15;

const METRES_PER_DEGREE = 111320;

/** Metres between two { lat, lng } places near each other. */
export function metresBetween(a, b) {
  const north = (a.lat - b.lat) * METRES_PER_DEGREE;
  const east = (a.lng - b.lng) * METRES_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(north, east);
}

// The box around some pins, with `margin` metres to spare on every side:
// [[west, south], [east, north]].
function boxAround(pins, margin = 0) {
  const lats = pins.map((pin) => pin.lat);
  const lngs = pins.map((pin) => pin.lng);
  const north = margin / METRES_PER_DEGREE;
  const east = margin / (METRES_PER_DEGREE * Math.cos((lats[0] * Math.PI) / 180));
  return [
    [Math.min(...lngs) - east, Math.min(...lats) - north],
    [Math.max(...lngs) + east, Math.max(...lats) + north],
  ];
}

// Moves the camera until a box is in view. Asked for nothing, Mapbox would look
// straight down with north up: the bearing is given, and so is the pitch, or
// (`following`) it comes from the zoom the box needs, which is found first.
function fitInView(map, box, { padding, bearing, following, pitch, duration }) {
  const frame = { padding, maxZoom: FRAME_CLOSEST, bearing };
  let lean = pitch;
  if (following) {
    const flat = map.cameraForBounds(box, { ...frame, pitch: 0 });
    if (flat?.zoom != null) lean = pitchForZoom(flat.zoom);
  }
  map.fitBounds(box, { ...frame, pitch: lean, duration }, OURS);
}

/**
 * Brings every pin into view (for a comparison opened from the profile, whose
 * pins may be anywhere). pins: [{ lat, lng }]. covered: { right, bottom } in
 * pixels, the strip of the map under the floating list of pins, if any.
 */
export function framePins(map, lean, pins, covered = {}) {
  if (!map || pins.length === 0) return;
  const following = lean?.following() ?? false;
  const right = covered.right ?? 0;
  const bottom = covered.bottom ?? 0;
  try {
    if (pins.length === 1) {
      map.easeTo(
        {
          center: [pins[0].lng, pins[0].lat],
          zoom: FRAME_ZOOM,
          pitch: following ? pitchForZoom(FRAME_ZOOM) : map.getPitch(),
          offset: [-right / 2, -bottom / 2],
          duration: 700,
        },
        OURS
      );
      return;
    }
    fitInView(map, boxAround(pins), {
      padding: {
        top: FRAME_MARGIN,
        left: FRAME_MARGIN,
        right: FRAME_MARGIN + right,
        bottom: FRAME_MARGIN + bottom,
      },
      bearing: map.getBearing(),
      following,
      pitch: map.getPitch(),
      duration: 700,
    });
  } catch (error) {
    console.error("Could not frame the pins:", error);
  }
}

// ---- Down from far out -----------------------------------------------------

// A city-sized view: how far around a place it reaches, in metres, and the
// zooms it stays between.
const CITY_RADIUS = 9000;
const CITY_ZOOM = [9, 12.5];

/**
 * Flies down to a city-sized view of a place, { lat, lng }: a city chosen by
 * name, or the spot where the Earth was tapped from too far out to mean one
 * street. lean and covered: as for flyToArea.
 *
 * Returns how long the flight takes, in ms.
 */
export function flyDownTo(map, lean, place, covered = {}) {
  if (!map) return 0;
  const box = map.getContainer();
  const right = covered.right ?? 0;
  const bottom = covered.bottom ?? 0;
  const side = Math.min(box.clientWidth - right, box.clientHeight - bottom);
  if (!(side > 0)) return 0;

  const scale = METRES_PER_PIXEL * Math.cos((place.lat * Math.PI) / 180);
  const zoom = clamp(Math.log2((scale * side * FRAMED_SHARE) / (2 * CITY_RADIUS)), ...CITY_ZOOM);
  const from = map.getCenter();
  const km = metresBetween({ lat: from.lat, lng: from.lng }, place) / 1000;
  // longer from further off and from higher up; with reduced motion Mapbox jumps
  const duration = prefersReducedMotion()
    ? 0
    : clamp(2200 + 220 * Math.abs(zoom - map.getZoom()) + km * 0.5, 2400, 5000);
  map.flyTo(
    {
      center: [place.lng, place.lat],
      zoom,
      pitch: lean?.following() ? pitchForZoom(zoom) : map.getPitch(),
      offset: [-right / 2, -bottom / 2],
      duration,
    },
    OURS
  );
  return duration;
}

// ---- The tour, while a comparison is being counted ------------------------

// Close enough for Mapbox to draw its buildings in 3D (they start near zoom 16).
const TOUR_ZOOM = 16.2;
const TOUR_PITCH = 60;
// How fast the camera circles a pin, in degrees a second, and how far it turns
// in one go. Mapbox always turns the short way round, so a go is under 180.
const TOUR_TURN = 6;
const TOUR_TURN_STEP = 120;
// Room kept clear at the foot of the map for the progress card, in pixels.
const TOUR_CARD = 170;

/**
 * The camera's part in the tour: it flies to each pin in turn and circles it
 * slowly, then steps back to take in all of them. Nobody can touch the map
 * meanwhile (the progress overlay covers it), so the camera is ours throughout.
 *
 * Returns { start(), visit(pin), overview(pins, radius), finish() }.
 */
export function createTourCamera(map, lean) {
  // how the user had the camera before the tour
  let before = { bearing: 0, pitch: 0, following: true };
  // goes up with every new move, so a move that ends knows if it is still wanted
  let move = 0;

  // Runs `then` when the move numbered `ticket` has ended, unless another has
  // replaced it. (A resize of the window ends in "moveend" too: not ours.)
  function whenDone(ticket, then) {
    const ended = (event) => {
      if (ticket !== move) return;
      if (!event.nessCamera) {
        map.once("moveend", ended);
        return;
      }
      then();
    };
    map.once("moveend", ended);
  }

  function circle(pin, ticket) {
    // with reduced motion Mapbox would jump through every turn at once
    if (ticket !== move || prefersReducedMotion()) return;
    whenDone(ticket, () => circle(pin, ticket));
    map.easeTo(
      {
        center: [pin.lng, pin.lat],
        bearing: map.getBearing() + TOUR_TURN_STEP,
        duration: (TOUR_TURN_STEP / TOUR_TURN) * 1000,
        easing: (t) => t,
      },
      OURS
    );
  }

  return {
    start() {
      before = {
        bearing: map.getBearing(),
        pitch: map.getPitch(),
        following: lean?.following() ?? true,
      };
    },

    /** Flies to a pin, then circles it. Returns how long the flight takes, in ms. */
    visit(pin) {
      const ticket = ++move;
      map.stop();
      const from = map.getCenter();
      const km = metresBetween({ lat: from.lat, lng: from.lng }, pin) / 1000;
      // with reduced motion Mapbox jumps there
      const duration = prefersReducedMotion() ? 0 : clamp(1600 + km * 110, 1600, 3200);
      whenDone(ticket, () => circle(pin, ticket));
      map.flyTo(
        {
          center: [pin.lng, pin.lat],
          zoom: TOUR_ZOOM,
          pitch: TOUR_PITCH,
          bearing: map.getBearing() + 40,
          duration,
          // a low arc: flying high would load the whole city on the way
          curve: 1.1,
        },
        OURS
      );
      return duration;
    },

    /** Steps back until every pin and the area around it (radius, metres) is in view. */
    overview(pins, radius) {
      move++;
      map.stop();
      if (pins.length === 0) return;
      try {
        fitInView(map, boxAround(pins, radius), {
          padding: { top: 70, left: 60, right: 60, bottom: TOUR_CARD },
          bearing: before.bearing,
          following: before.following,
          pitch: before.pitch,
          duration: 2200,
        });
      } catch (error) {
        console.error("Could not step back to the pins:", error);
      }
    },

    finish() {
      move++;
      map.stop();
    },
  };
}
