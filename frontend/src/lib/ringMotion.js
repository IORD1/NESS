// How a pin's scoring ring moves, whichever map draws it (RadiusRing.jsx on
// Google Maps, mapboxRings.js on Mapbox).
//
// The ring sweeps out from the pin, with a second, fading ring chasing the
// first, then rests as a faint disc with a crisp edge.
export const SWEEP_MS = 850;
export const RESIZE_MS = 380;
export const ECHO_STARTS_AT = 0.3; // share of the sweep
export const FILL_AT_REST = 0.1;
export const FILL_AT_START = 0.3;
export const EDGE_OPACITY = 0.9;
export const ECHO_OPACITY = 0.75;

export const easeOut = (t) => 1 - (1 - t) ** 3;
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const clamp01 = (value) => Math.min(1, Math.max(0, value));
export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
