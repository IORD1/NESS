// The tour: what the Mapbox map shows while a comparison is being counted. The
// camera flies to each pin in turn and circles it, close enough for the 3D
// buildings, while the places found around it turn up: every one as a dot
// (lib/mapboxFound.js), and one per kind of amenity as a labelled pin
// (components/MapboxTour.jsx).

import { useEffect, useMemo, useRef, useState } from "react";
import { locationColor } from "@/lib/locationColors";
import { createTourCamera, metresBetween } from "@/lib/mapboxCamera";

// Labelled pins turn up one at a time, this far apart.
const REVEAL_EVERY = 140; // ms
// They wait until the camera is this far into its flight to their pin: by then
// the place is in view, and their arrival is seen.
const REVEAL_FROM = 0.6;
// Metres kept between one labelled pin and the next, so their names can be read.
const LABEL_GAP = 130;
// How long a labelled pin takes to fade when the camera moves on (styles/mapbox.css).
const LEAVE_MS = 260;

/**
 * The tour on one map. scene: what MapboxMap keeps about its map ({ map, lean,
 * found }), or null while there is none.
 *
 * Returns { spots, tour }. `spots` are the labelled pins to draw (give them to
 * <TourSpots>): { id, lat, lng, name, kind, color, leaving }. `tour` is what
 * the map screen drives while it counts:
 *   start()                          a comparison begins
 *   visit(pin)                       its places are counted next: { lat, lng }
 *   found(index, amenity, places)    TomTom's results for one kind of amenity
 *                                    around pin number `index` (from 0)
 *   overview(pins, radius)           all counted: step back to every pin
 *   finish()                         over, whatever the outcome: clear the map
 */
export function useTour(scene) {
  const [spots, setSpots] = useState([]);
  // waiting: labelled pins found but not yet on the map; placed: where the
  // labelled pins of the pin being visited are; revealFrom: when they may start
  const run = useRef({ waiting: [], placed: [], revealFrom: 0, timer: 0, serial: 0 });

  useEffect(() => {
    const state = run.current;
    return () => clearInterval(state.timer);
  }, []);

  const tour = useMemo(() => {
    if (!scene) return null;
    const state = run.current;
    const camera = createTourCamera(scene.map, scene.lean);

    // The labelled pins on the map fade out and go; those waiting are dropped.
    const dismiss = () => {
      state.waiting = [];
      setSpots((shown) => shown.map((spot) => (spot.leaving ? spot : { ...spot, leaving: true })));
      setTimeout(() => setSpots((shown) => shown.filter((spot) => !spot.leaving)), LEAVE_MS);
    };

    const reveal = () => {
      if (state.waiting.length === 0 || performance.now() < state.revealFrom) return;
      const next = state.waiting.shift();
      setSpots((shown) => [...shown, next]);
    };

    return {
      start() {
        camera.start();
        scene.found.clear();
        state.waiting = [];
        setSpots([]);
        clearInterval(state.timer);
        state.timer = setInterval(reveal, REVEAL_EVERY);
      },

      visit(pin) {
        dismiss();
        state.placed = [pin];
        state.revealFrom = performance.now() + camera.visit(pin) * REVEAL_FROM;
      },

      found(index, amenity, places) {
        const color = locationColor(index);
        const here = (Array.isArray(places) ? places : [])
          .map((place) => ({
            lat: Number(place?.position?.lat),
            lng: Number(place?.position?.lon),
            name: place?.poi?.name,
          }))
          .filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lng));
        if (here.length === 0) return;
        scene.found.add(here, color);

        // One of them gets a labelled pin: the nearest (TomTom lists them
        // nearest first) that is not on top of a pin already there.
        const clear = (place) => state.placed.every((other) => metresBetween(place, other) >= LABEL_GAP);
        const chosen = here.find((place) => place.name && clear(place));
        if (!chosen) return;
        state.placed.push(chosen);
        state.waiting.push({ ...chosen, id: ++state.serial, kind: amenity.id, color, leaving: false });
      },

      overview(pins, radius) {
        dismiss();
        camera.overview(pins, radius);
      },

      finish() {
        clearInterval(state.timer);
        state.timer = 0;
        dismiss();
        scene.found.clear();
        camera.finish();
      },
    };
  }, [scene]);

  return { spots, tour };
}
