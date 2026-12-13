import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { AlertTriangle } from "lucide-react";
import ButtonMain from "./ButtonMain";
import MapCities from "./MapCities";
import { TourSpots } from "./MapboxTour";
import "./styles/mapbox.css";
import { locationColor } from "@/lib/locationColors";
import { roomTakenByList } from "@/lib/mapLayout";
import {
  flyDownTo,
  flyToArea,
  framePins,
  keepLeaning,
  pitchForZoom,
  showPin,
} from "@/lib/mapboxCamera";
import { createFoundDots } from "@/lib/mapboxFound";
import { createGlobeTurn, globeView } from "@/lib/mapboxGlobe";
import { createRings } from "@/lib/mapboxRings";
import { useTour } from "@/lib/mapboxTour";
import { MAPBOX_TOKEN } from "@/lib/mapProvider";

// Mapbox's own look, as it comes: the default colours, labels and 3D buildings.
const STYLE = "mapbox://styles/mapbox/standard";

// Where the map opens when there are pins to show already: Pune, from far
// enough to take in the whole city (the pins are brought into view from
// there). With none it opens on the Earth, turning (lib/mapboxGlobe.js).
const START = { lat: 18.5204, lng: 73.8567, zoom: 9 };
// From further out than this a tap cannot mean one street: the map comes
// closer instead of taking a pin.
const PIN_FROM_ZOOM = 8;

// The pin's outline, the same one the Google map draws (Map2.jsx): 24 wide by
// 32 tall with the tip at the bottom centre, shown at 1.25x (styles/mapbox.css).
const PIN_PATH = "M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z";
// The drawing leaves 1.25px under the tip (room for the outline).
const PIN_TIP = [0, 1.25];
// How far above the pin's tip its card opens: just clear of the pin's head.
const CARD_LIFT = 44;

function pinElement() {
  const element = document.createElement("button");
  element.type = "button";
  element.className = "nessPin";
  element.innerHTML =
    `<svg viewBox="-1 -1 26 34" aria-hidden="true"><path d="${PIN_PATH}"/></svg>` +
    '<span class="nessPin__number"></span>';
  return element;
}

// Puts the pins on the map: a numbered pin in its location's colour, the one
// its row in the list and its bars in the charts use. `shown` (id -> { marker,
// element, pin }) is what is on the map already: only what changed is touched.
function syncPins(map, shown, pins, onSelect) {
  const listed = new Set();
  pins.forEach((pin, index) => {
    listed.add(pin.id);
    let entry = shown.get(pin.id);
    if (!entry) {
      const element = pinElement();
      const marker = new mapboxgl.Marker({ element, anchor: "bottom", offset: PIN_TIP });
      entry = { marker, element, pin };
      element.addEventListener("click", () => onSelect(entry.pin));
      marker.setLngLat([pin.lng, pin.lat]).addTo(map);
      shown.set(pin.id, entry);
    } else if (entry.pin.lat !== pin.lat || entry.pin.lng !== pin.lng) {
      entry.marker.setLngLat([pin.lng, pin.lat]);
    }
    entry.pin = pin;

    const number = index + 1;
    const { element } = entry;
    element.style.setProperty("--pin-color", locationColor(index));
    element.querySelector(".nessPin__number").textContent = String(number);
    element.title = pin.name ?? "";
    element.setAttribute("aria-label", pin.name ? `Pin ${number}: ${pin.name}` : `Pin ${number}`);
  });
  shown.forEach((entry, id) => {
    if (listed.has(id)) return;
    entry.marker.remove();
    shown.delete(id);
  });
}

/**
 * The map, drawn by Mapbox: what <GoogleMap> and its children are in Map2.jsx.
 * It fills its parent.
 *
 * Props:
 *   pins          [{ id, lat, lng, name }], numbered in this order
 *   ringRadius    metres: the area each pin is scored on, drawn around it
 *   ringStart     { id, at }: the newest pin and the performance.now() time
 *                 before which its ring should not start to grow
 *   selectedPin   the pin whose card is open, if any; `children` is the card
 *   listRef       ref to the floating list of pins, which camera moves avoid
 *   phoneLayout   whether the list runs along the bottom (see lib/mapLayout.js)
 *   onClick({ lat, lng })   the map was clicked or tapped away from any pin
 *   onPinSelect(pin)        a pin was clicked
 *   onCardClose()           the card's close button was used
 *   onReady()               the map can be moved (see the ref below)
 *
 * Through its ref, once ready: flyToArea(centre, radius) which answers how
 * long the move takes in ms, showPin(pin, toCentre), placeAt(clientX, clientY)
 * which answers the place under that point of the screen, frame(pins), tour,
 * which shows the places found while a comparison is counted (lib/mapboxTour.js),
 * and comeCloser(place): from too far out to take a pin, the map flies down
 * to the place, { lat, lng }, and the answer is true.
 */
const MapboxMap = React.forwardRef(function MapboxMap(
  {
    pins,
    ringRadius,
    ringStart,
    selectedPin,
    listRef,
    phoneLayout,
    onClick,
    onPinSelect,
    onCardClose,
    onReady,
    children,
  },
  ref
) {
  const holder = useRef(null);
  // how things stood when the map was made: no pins yet, and where the list is
  const atStart = useRef({ empty: pins.length === 0, listRef });
  // how many pins there are now, for listeners that are set up once
  const pinCount = useRef(0);
  pinCount.current = pins.length;
  // { map, lean, globe, rings, found, markers, gone } once the map exists. `gone` is set
  // when that map has been removed (leaving the screen, or a hot reload while
  // developing), after which nothing may be asked of it.
  const [scene, setScene] = useState(null);
  // why there is no map to show: null, "connection" or "token"
  const [failed, setFailed] = useState(null);
  const [cardHolder] = useState(() => document.createElement("div"));
  // the latest handlers, for listeners that are set up once
  const handlers = useRef({});
  handlers.current = { onClick, onPinSelect, onCardClose, onReady };
  const { spots, tour } = useTour(scene);

  useImperativeHandle(
    ref,
    () =>
      scene && {
        comeCloser: (place) => {
          if (scene.map.getZoom() >= PIN_FROM_ZOOM) return false;
          flyDownTo(
            scene.map,
            scene.lean,
            place,
            roomTakenByList(scene.map.getContainer(), listRef?.current)
          );
          return true;
        },
        flyToArea: (centre, radius) =>
          flyToArea(
            scene.map,
            scene.lean,
            centre,
            radius,
            roomTakenByList(scene.map.getContainer(), listRef?.current)
          ),
        showPin: (pin, toCentre) => showPin(scene.map, listRef?.current, pin, toCentre),
        // the place under a point of the screen (clientX, clientY), as { lat, lng }
        placeAt: (clientX, clientY) => {
          const frame = scene.map.getContainer().getBoundingClientRect();
          const at = scene.map.unproject([clientX - frame.left, clientY - frame.top]);
          return { lat: at.lat, lng: at.lng };
        },
        frame: (wanted) =>
          framePins(
            scene.map,
            scene.lean,
            wanted,
            roomTakenByList(scene.map.getContainer(), listRef?.current)
          ),
        tour,
      },
    [scene, listRef, tour]
  );

  useEffect(() => {
    if (scene && !scene.gone) handlers.current.onReady?.();
  }, [scene]);

  // Zoom buttons and compass, clear of the floating list.
  useEffect(() => {
    if (!scene || scene.gone) return undefined;
    const control = new mapboxgl.NavigationControl({ visualizePitch: true });
    scene.map.addControl(control, phoneLayout ? "top-right" : "bottom-left");
    return () => {
      if (!scene.gone) scene.map.removeControl(control);
    };
  }, [scene, phoneLayout]);

  useEffect(() => {
    if (!scene || scene.gone) return;
    // a place has been picked: the Earth stops turning, if it still was
    if (pins.length > 0) scene.globe.stop();
    syncPins(scene.map, scene.markers, pins, (pin) => handlers.current.onPinSelect?.(pin));
  }, [scene, pins]);

  useEffect(() => {
    if (!scene || scene.gone) return;
    scene.rings.sync(
      pins.map((pin, index) => ({
        id: pin.id,
        lat: pin.lat,
        lng: pin.lng,
        radius: ringRadius,
        color: locationColor(index),
        startAt: ringStart?.id === pin.id ? ringStart.at : 0,
      }))
    );
  }, [scene, pins, ringRadius, ringStart]);

  // The selected pin's card: a Mapbox popup above the pin, with `children` in it.
  const selectedId = selectedPin?.id ?? null;
  const selectedLat = selectedPin?.lat;
  const selectedLng = selectedPin?.lng;
  useEffect(() => {
    if (!scene || scene.gone || selectedId == null) return undefined;
    const popup = new mapboxgl.Popup({
      className: "nessPinPopup",
      anchor: "bottom",
      offset: CARD_LIFT,
      maxWidth: "none",
      // a click on the map drops a pin, and Map2 closes the card then
      closeOnClick: false,
      // or the keyboard would land on the card's Remove button
      focusAfterOpen: false,
    })
      .setLngLat([selectedLng, selectedLat])
      .setDOMContent(cardHolder)
      .addTo(scene.map);
    const closed = () => handlers.current.onCardClose?.();
    popup.on("close", closed);
    return () => {
      popup.off("close", closed);
      popup.remove();
    };
  }, [scene, selectedId, selectedLat, selectedLng, cardHolder]);

  // The map itself. This effect comes last so that, when the screen is left,
  // everything above lets go of the map before the map is removed.
  useEffect(() => {
    const { empty, listRef: list } = atStart.current;
    const view = empty
      ? globeView(holder.current, roomTakenByList(holder.current, list?.current).bottom)
      : { ...START, pitch: pitchForZoom(START.zoom) };
    let map;
    try {
      map = new mapboxgl.Map({
        container: holder.current,
        accessToken: MAPBOX_TOKEN,
        style: STYLE,
        center: [view.lng, view.lat],
        zoom: view.zoom,
        pitch: view.pitch,
      });
    } catch (error) {
      console.error("Could not start the Mapbox map:", error);
      setFailed("connection");
      return undefined;
    }

    // While developing: the live map, for the browser's console and for tests.
    if (import.meta.env.DEV) window.__nessMapbox = map;

    let styleArrived = false;
    map.once("style.load", () => {
      styleArrived = true;
      setFailed(null);
    });
    map.on("error", (event) => {
      const status = event.error?.status;
      const refused = status === 401 || status === 403;
      if (refused) console.error('Mapbox refused the token (VITE_MAPBOX_TOKEN in .env).');
      else console.error("Mapbox:", event.error ?? event);
      // without the style there is nothing to show
      if (!styleArrived) setFailed(refused ? "token" : "connection");
    });
    map.on("click", (event) => {
      const tap = event.originalEvent;
      // A tap on a pin opens its card (the pin's own listener). The second
      // click of a double click only zooms in.
      if (tap?.target?.closest?.(".nessPin") || tap?.detail > 1) return;
      handlers.current.onClick?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });

    const made = {
      map,
      lean: keepLeaning(map),
      globe: createGlobeTurn(map),
      rings: createRings(map),
      found: createFoundDots(map),
      markers: new Map(),
      gone: false,
    };
    // The Earth starts to turn when there is something of it to see, unless
    // pins have arrived meanwhile (a saved comparison) and the camera is theirs.
    if (empty) {
      map.once("style.load", () => {
        if (!made.gone && pinCount.current === 0) made.globe.start();
      });
    }
    setFailed(null);
    setScene(made);
    return () => {
      made.gone = true;
      made.globe.destroy();
      made.rings.destroy();
      made.found.destroy();
      made.lean.stop();
      made.markers.forEach((entry) => entry.marker.remove());
      map.remove();
    };
  }, []);

  return (
    <div className="nessMapbox">
      <div ref={holder} className="nessMapbox__map" />
      {failed && (
        <div className="ness-state nessMapbox__state" role="alert">
          <AlertTriangle size={40} strokeWidth={2.2} aria-hidden="true" />
          <p className="ness-state__title">The map didn&apos;t load</p>
          <p className="ness-state__text">
            {failed === "token"
              ? "Mapbox didn't accept this app's map token."
              : "Check your connection, then try again."}
          </p>
          <div style={{ width: 220 }}>
            <ButtonMain size="md" text={"Try again"} onClick={() => window.location.reload()} />
          </div>
        </div>
      )}
      {scene && !scene.gone && <TourSpots map={scene.map} spots={spots} />}
      {/* nothing picked yet, and room to offer them (a phone has none): cities to start in */}
      {scene && !scene.gone && !failed && !phoneLayout && pins.length === 0 && (
        <MapCities
          onChoose={(city) =>
            flyDownTo(
              scene.map,
              scene.lean,
              city,
              roomTakenByList(scene.map.getContainer(), listRef?.current)
            )
          }
        />
      )}
      {selectedPin && createPortal(children, cardHolder)}
    </div>
  );
});

export default MapboxMap;
