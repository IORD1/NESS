// Camera moves for the 3D (vector) Google map.

// Google's own ceiling on tilt for each zoom level.
export function maxTiltForZoom(zoom) {
  if (zoom <= 10) return 30;
  if (zoom <= 14) return 30 + (zoom - 10) * 3.75;
  if (zoom <= 15.5) return 45 + (zoom - 14) * 15;
  return 67.5;
}

// Keeps the camera leaning as far as the zoom allows, so zooming in turns the
// overview into a street-level 3D view (a zoom gesture alone leaves the tilt
// where it was). Runs when the map comes to rest: a tilt set mid-gesture is
// overwritten by the zoom animation. Someone who has flattened the view
// themselves is left alone.
const lastZoomOf = new WeakMap();
export function leanWithZoom(map) {
  if (!map || map.getRenderingType?.() !== "VECTOR") return;
  const zoom = map.getZoom();
  const before = lastZoomOf.get(map);
  lastZoomOf.set(map, zoom);
  const ceiling = maxTiltForZoom(zoom);
  const tilt = map.getTilt() ?? 0;
  const following = before === undefined || tilt >= Math.min(maxTiltForZoom(before), ceiling) - 0.5;
  if (following && Math.abs(tilt - ceiling) > 0.1) map.setTilt(ceiling);
}

// Metres per pixel at zoom 0 on the equator.
const METRES_PER_PIXEL = 156543.03392;
// The share of the map's shorter side a framed area should span, and the range
// inside which the view is left alone.
export const FRAMED_SHARE = 0.5;
export const FRAMED_ENOUGH = [0.25, 0.85];
// Any of these on the map means the user has taken the camera back.
const USER_INPUT = ["pointerdown", "wheel", "touchstart"];

const flights = new WeakMap();
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// Ends a flyToArea still under way, for a caller about to move the camera itself.
export function cancelFlight(map) {
  flights.get(map)?.();
}

const METRES_PER_DEGREE = 111320;

// Where the camera has to point for `centre` to sit in the middle of the part
// of the map that can be seen, when a strip of it (`covered`, in pixels) lies
// under something else. `scale` is metres per pixel where the camera will stop.
function aimFor(centre, covered, scale, tilt, heading) {
  const right = ((covered.right ?? 0) / 2) * scale;
  // the ground is foreshortened along the line of sight
  const down = (((covered.bottom ?? 0) / 2) * scale) / Math.cos((tilt * Math.PI) / 180);
  if (!right && !down) return centre;
  const turn = (heading * Math.PI) / 180;
  const east = right * Math.cos(turn) - down * Math.sin(turn);
  const north = -right * Math.sin(turn) - down * Math.cos(turn);
  return {
    lat: centre.lat + north / METRES_PER_DEGREE,
    lng: centre.lng + east / (METRES_PER_DEGREE * Math.cos((centre.lat * Math.PI) / 180)),
  };
}

/**
 * Eases the camera until a circular area (centre { lat, lng }, radius in
 * metres) sits comfortably in view, centred. Does nothing when the area is
 * already a reasonable size on screen, or when the user prefers reduced motion.
 * Touching the map hands the camera straight back to the user.
 *
 * covered: { right, bottom } in pixels, the strip of the map that lies under
 * the floating list of pins. The area is sized for, and centred in, the rest.
 *
 * Returns how long the move will take, in ms (0 when the camera stays put).
 */
export function flyToArea(map, centre, radius, covered = {}) {
  if (!map || !(radius > 0)) return 0;
  flights.get(map)?.(); // a newer move replaces one still under way

  const container = map.getDiv();
  const side = Math.min(
    container.clientWidth - (covered.right ?? 0),
    container.clientHeight - (covered.bottom ?? 0)
  );
  const zoom = map.getZoom();
  const start = map.getCenter();
  if (!side || zoom == null || !start) return 0;

  const scale = METRES_PER_PIXEL * Math.cos((centre.lat * Math.PI) / 180);
  const share = (2 * radius) / (scale / 2 ** zoom) / side;
  if (share >= FRAMED_ENOUGH[0] && share <= FRAMED_ENOUGH[1]) return 0;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return 0;

  const target = clamp(Math.log2((scale * side * FRAMED_SHARE) / (2 * radius)), 3, 20);
  const heading = map.getHeading?.() ?? 0;
  if (map.getRenderingType?.() !== "VECTOR" || !map.moveCamera) {
    // The flat map only has whole zoom levels and animates these itself.
    const level = Math.floor(target);
    map.panTo(aimFor(centre, covered, scale / 2 ** level, 0, heading));
    map.setZoom(level);
    return 0;
  }

  const from = { lat: start.lat(), lng: start.lng(), zoom, tilt: map.getTilt() ?? 0 };
  const leaning = from.tilt >= maxTiltForZoom(zoom) - 0.5;
  const aim = aimFor(centre, covered, scale / 2 ** target, leaning ? maxTiltForZoom(target) : from.tilt, heading);
  const duration = clamp(500 + 180 * Math.abs(target - zoom), 600, 1400);
  const began = performance.now();
  let frame = 0;
  let stopped = false;

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    USER_INPUT.forEach((type) => container.removeEventListener(type, stop, true));
    if (flights.get(map) === stop) flights.delete(map);
  };
  USER_INPUT.forEach((type) => container.addEventListener(type, stop, { capture: true, passive: true }));
  flights.set(map, stop);

  const step = (now) => {
    if (stopped) return;
    const t = clamp((now - began) / duration, 0, 1);
    const eased = easeInOut(t);
    const z = from.zoom + (target - from.zoom) * eased;
    // Shrinking the offset with the zoom makes the pin glide straight to the
    // middle of the screen instead of swinging out of view on the way in.
    const offset = (1 - eased) * 2 ** (from.zoom - z);
    map.moveCamera({
      center: {
        lat: aim.lat + (from.lat - aim.lat) * offset,
        lng: aim.lng + (from.lng - aim.lng) * offset,
      },
      zoom: z,
      tilt: leaning ? maxTiltForZoom(z) : from.tilt,
    });
    if (t < 1) frame = requestAnimationFrame(step);
    else stop();
  };
  frame = requestAnimationFrame(step);
  return duration;
}
