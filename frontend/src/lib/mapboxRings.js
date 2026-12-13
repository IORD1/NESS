// The scoring rings on the Mapbox map: the area each pin is scored on, drawn on
// the ground around it in the pin's colour. What RadiusRing.jsx does on Google
// Maps, with the same motion (lib/ringMotion.js).

import {
  SWEEP_MS,
  RESIZE_MS,
  ECHO_STARTS_AT,
  FILL_AT_REST,
  FILL_AT_START,
  EDGE_OPACITY,
  ECHO_OPACITY,
  easeOut,
  easeInOut,
  clamp01,
  prefersReducedMotion,
} from "@/lib/ringMotion";

const SOURCE = "ness-rings";
const FILL_LAYER = "ness-ring-fill";
const EDGE_LAYER = "ness-ring-edge";
// In Mapbox's standard style this puts the rings on the ground: over the roads,
// under the 3D buildings and the labels.
const SLOT = "middle";

const METRES_PER_DEGREE = 111320;
const CORNERS = 72;
// The most an animation moves on in one frame, in ms. The map can freeze for a
// moment while it loads the tiles of a place it has just flown to: the rings
// then wait and carry on, where plain clock time would skip most of the sweep.
const LONGEST_STEP = 50;

// A circle on the ground as a closed line of [lng, lat] points.
function outline(lat, lng, radius) {
  const north = radius / METRES_PER_DEGREE;
  const east = radius / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
  const points = [];
  for (let i = 0; i <= CORNERS; i++) {
    const angle = (i / CORNERS) * 2 * Math.PI;
    points.push([lng + east * Math.cos(angle), lat + north * Math.sin(angle)]);
  }
  return points;
}

/**
 * Draws the rings on a mapboxgl.Map. Call sync() with the rings wanted, as
 * often as anything about them changes, and destroy() before the map goes.
 */
export function createRings(map) {
  // id -> { lat, lng, color, target, shown, sweep, resize }
  //   target: the radius the ring is heading for, shown: the one drawn now
  //   sweep: { notBefore, ran } while it arrives: when it may start, and how
  //     many ms of it have played (null once it has arrived)
  //   resize: { from, ran } while it glides to a new radius
  const rings = new Map();
  let frame = 0;
  let lastFrame = 0; // when the previous frame of a running animation was drawn
  let installed = false;
  let stale = false; // something other than an animation changed what to draw
  let gone = false;

  function install() {
    if (gone || installed) return;
    map.addSource(SOURCE, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
      // Few, large tiles, so redrawing on every frame of an animation is cheap.
      maxzoom: 12,
    });
    map.addLayer({
      id: FILL_LAYER,
      type: "fill",
      source: SOURCE,
      slot: SLOT,
      filter: ["==", ["get", "kind"], "area"],
      paint: {
        "fill-color": ["get", "color"],
        "fill-opacity": ["get", "fill"],
        // the pin's own colour, whatever light the map is in
        "fill-emissive-strength": 1,
      },
    });
    map.addLayer({
      id: EDGE_LAYER,
      type: "line",
      source: SOURCE,
      slot: SLOT,
      layout: { "line-join": "round" },
      paint: {
        "line-color": ["get", "color"],
        "line-opacity": ["get", "edge"],
        "line-width": 2,
        "line-emissive-strength": 1,
      },
    });
    installed = true;
    stale = true;
    redraw();
  }

  function draw(now) {
    frame = 0;
    if (gone || !installed) return;
    const step = lastFrame ? Math.min(now - lastFrame, LONGEST_STEP) : 0;
    lastFrame = now;
    let moving = false;
    let changed = stale;
    const features = [];

    rings.forEach((ring) => {
      let fill = FILL_AT_REST;
      let echo = null;
      if (ring.sweep) {
        if (now >= ring.sweep.notBefore) ring.sweep.ran += step;
        const t = clamp01(ring.sweep.ran / SWEEP_MS);
        if (t > 0) changed = true;
        ring.shown = ring.target * easeOut(t);
        fill = FILL_AT_REST + (FILL_AT_START - FILL_AT_REST) * (1 - t);
        const chase = clamp01((t - ECHO_STARTS_AT) / (1 - ECHO_STARTS_AT));
        if (chase > 0 && chase < 1) {
          echo = { radius: ring.target * easeOut(chase), opacity: ECHO_OPACITY * (1 - chase) };
        }
        if (t < 1) moving = true;
        else ring.sweep = null;
      } else if (ring.resize) {
        ring.resize.ran += step;
        const t = clamp01(ring.resize.ran / RESIZE_MS);
        changed = true;
        ring.shown = ring.resize.from + (ring.target - ring.resize.from) * easeInOut(t);
        if (t < 1) moving = true;
        else ring.resize = null;
      }

      if (ring.shown > 0) {
        features.push({
          type: "Feature",
          properties: { kind: "area", color: ring.color, fill, edge: EDGE_OPACITY },
          geometry: { type: "Polygon", coordinates: [outline(ring.lat, ring.lng, ring.shown)] },
        });
      }
      if (echo) {
        features.push({
          type: "Feature",
          properties: { kind: "echo", color: ring.color, edge: echo.opacity },
          geometry: { type: "LineString", coordinates: outline(ring.lat, ring.lng, echo.radius) },
        });
      }
    });

    if (changed) {
      stale = false;
      map.getSource(SOURCE)?.setData({ type: "FeatureCollection", features });
    }
    if (moving) frame = requestAnimationFrame(draw);
    else lastFrame = 0;
  }

  function redraw() {
    if (!frame && !gone) frame = requestAnimationFrame(draw);
  }

  /**
   * wanted: [{ id, lat, lng, radius (metres), color, startAt }]. A ring new to
   * the map sweeps out from its pin, not before `startAt` (a performance.now()
   * time, so it can wait for the camera to arrive). One whose radius changed
   * glides to the new size. One no longer listed is removed.
   */
  function sync(wanted) {
    const still = prefersReducedMotion();
    const listed = new Set();

    wanted.forEach(({ id, lat, lng, radius, color, startAt = 0 }) => {
      listed.add(id);
      const ring = rings.get(id);
      if (!ring || ring.lat !== lat || ring.lng !== lng) {
        rings.set(id, {
          lat,
          lng,
          color,
          target: radius,
          shown: still ? radius : 0,
          sweep: still ? null : { notBefore: startAt, ran: 0 },
          resize: null,
        });
        return;
      }
      // pins are renumbered when one is removed, and the colour follows the number
      ring.color = color;
      if (ring.target === radius) return;
      ring.target = radius;
      ring.sweep = null;
      if (still) {
        ring.shown = radius;
        ring.resize = null;
      } else {
        ring.resize = { from: ring.shown, ran: 0 };
      }
    });
    rings.forEach((_, id) => {
      if (!listed.has(id)) rings.delete(id);
    });

    stale = true;
    redraw();
  }

  function destroy() {
    gone = true;
    cancelAnimationFrame(frame);
    map.off("style.load", install);
    rings.clear();
  }

  // Layers can only be added once the map's style has arrived. Rings asked for
  // before that are kept, and drawn then.
  map.once("style.load", install);

  return { sync, destroy };
}
