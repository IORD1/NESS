// The places found around the pins while a comparison is being counted, as
// dots on the Mapbox map: one for every place counted, in its pin's colour.
// Each new batch swells as it lands, then settles among the rest.
// (A few of the places also get a labelled pin: see components/MapboxTour.jsx.)

import { clamp01, easeInOut, easeOut, prefersReducedMotion } from "@/lib/ringMotion";

const SETTLED = "ness-found";
const FRESH = "ness-found-new";
// In Mapbox's standard style: drawn over the 3D buildings, so a dot behind a
// building still shows.
const SLOT = "top";
const DOT = 3.5; // radius in pixels
const SWELL_MS = 450;
const SWELL_TO = 1.9; // times DOT, half-way through

const collection = (features) => ({ type: "FeatureCollection", features });
const swell = (t) =>
  t < 0.5 ? SWELL_TO * easeOut(t / 0.5) : SWELL_TO - (SWELL_TO - 1) * easeInOut((t - 0.5) / 0.5);

/**
 * Draws the dots on a mapboxgl.Map. add() a batch of places as it is found,
 * clear() when the comparison is over, destroy() before the map goes.
 */
export function createFoundDots(map) {
  let settled = [];
  let fresh = [];
  let began = 0;
  let frame = 0;
  let installed = false;
  let gone = false;

  function install() {
    if (gone || installed) return;
    [SETTLED, FRESH].forEach((id) => {
      map.addSource(id, { type: "geojson", data: collection([]) });
      map.addLayer({
        id,
        type: "circle",
        source: id,
        slot: SLOT,
        paint: {
          "circle-radius": DOT,
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1,
          // the pin's own colour, whatever light the map is in
          "circle-emissive-strength": 1,
        },
      });
    });
    installed = true;
    push();
  }

  function push() {
    if (gone || !installed) return;
    map.getSource(SETTLED)?.setData(collection(settled));
    map.getSource(FRESH)?.setData(collection(fresh));
  }

  function settle() {
    if (fresh.length === 0) return;
    settled = settled.concat(fresh);
    fresh = [];
  }

  function grow(now) {
    frame = 0;
    if (gone || !installed) return;
    const t = clamp01((now - began) / SWELL_MS);
    map.setPaintProperty(FRESH, "circle-radius", DOT * swell(t));
    if (t < 1) {
      frame = requestAnimationFrame(grow);
    } else {
      settle();
      push();
    }
  }

  /** places: [{ lat, lng }], color: the colour of the pin they were found around. */
  function add(places, color) {
    if (gone || places.length === 0) return;
    settle(); // the batch before this one, if it was still landing
    fresh = places.map(({ lat, lng }) => ({
      type: "Feature",
      properties: { color },
      geometry: { type: "Point", coordinates: [lng, lat] },
    }));
    if (!installed || prefersReducedMotion()) {
      settle();
      push();
      return;
    }
    began = performance.now();
    map.setPaintProperty(FRESH, "circle-radius", 0);
    push();
    if (!frame) frame = requestAnimationFrame(grow);
  }

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    settled = [];
    fresh = [];
    push();
  }

  function destroy() {
    gone = true;
    cancelAnimationFrame(frame);
    map.off("style.load", install);
  }

  // Layers can only be added once the map's style has arrived.
  map.once("style.load", install);

  return { add, clear, destroy };
}
