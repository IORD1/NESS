import React, { useEffect, useRef } from "react";
import { useGoogleMap } from "@react-google-maps/api";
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

/**
 * The area a pin is scored on, drawn on the ground around it in the pin's
 * colour. Must be rendered inside <GoogleMap>. (The Mapbox map draws the same
 * ring with lib/mapboxRings.js.)
 *
 * Props: lat, lng; radius in metres; color; startAt, an optional
 * performance.now() time before which the ring should not start to grow (so it
 * can wait for the camera to arrive).
 */
const RadiusRing = React.memo(function RadiusRing({ lat, lng, radius, color, startAt = 0 }) {
  const map = useGoogleMap();
  const area = useRef(null);
  const echo = useRef(null);
  const frame = useRef(0);
  const shown = useRef(0); // the radius on the map right now
  const aimedAt = useRef(null); // the radius the current animation ends on
  const latest = useRef({ radius, color, startAt });
  latest.current = { radius, color, startAt };

  // The ring exists for as long as its pin does. It arrives with the sweep.
  useEffect(() => {
    if (!map || !window.google?.maps?.Circle) return undefined;
    const { radius: target, color: tint, startAt: notBefore } = latest.current;
    const centre = { lat, lng };
    // Not clickable, so a tap inside the ring still drops the next pin.
    const base = { map, center: centre, clickable: false, strokeColor: tint, strokeWeight: 2 };
    const circle = new window.google.maps.Circle({
      ...base,
      radius: 0,
      strokeOpacity: EDGE_OPACITY,
      fillColor: tint,
      fillOpacity: FILL_AT_REST,
    });
    area.current = circle;
    aimedAt.current = target;

    const dropEcho = () => {
      echo.current?.setMap(null);
      echo.current = null;
    };

    if (prefersReducedMotion()) {
      circle.setRadius(target);
      shown.current = target;
    } else {
      const chaser = new window.google.maps.Circle({ ...base, radius: 0, strokeOpacity: 0, fillOpacity: 0 });
      echo.current = chaser;
      const begins = Math.max(performance.now(), notBefore);
      const tick = (now) => {
        const t = clamp01((now - begins) / SWEEP_MS);
        if (t > 0) {
          const size = aimedAt.current * easeOut(t);
          shown.current = size;
          circle.setOptions({ radius: size, fillOpacity: FILL_AT_REST + (FILL_AT_START - FILL_AT_REST) * (1 - t) });
          const chase = clamp01((t - ECHO_STARTS_AT) / (1 - ECHO_STARTS_AT));
          if (chase > 0) {
            chaser.setOptions({ radius: aimedAt.current * easeOut(chase), strokeOpacity: ECHO_OPACITY * (1 - chase) });
          }
        }
        if (t < 1) frame.current = requestAnimationFrame(tick);
        else dropEcho();
      };
      frame.current = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(frame.current);
      dropEcho();
      circle.setMap(null);
      area.current = null;
      shown.current = 0;
      aimedAt.current = null;
    };
  }, [map, lat, lng]);

  // A new radius setting: glide from wherever the ring is to the new size.
  useEffect(() => {
    const circle = area.current;
    if (!circle || aimedAt.current === radius) return;
    cancelAnimationFrame(frame.current);
    echo.current?.setMap(null);
    echo.current = null;
    aimedAt.current = radius;
    if (prefersReducedMotion()) {
      circle.setOptions({ radius, fillOpacity: FILL_AT_REST });
      shown.current = radius;
      return;
    }
    const from = shown.current;
    const began = performance.now();
    const tick = (now) => {
      const t = clamp01((now - began) / RESIZE_MS);
      const size = from + (radius - from) * easeInOut(t);
      shown.current = size;
      circle.setOptions({ radius: size, fillOpacity: FILL_AT_REST });
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [radius]);

  // Pins are renumbered when one is removed, and the colour follows the number.
  useEffect(() => {
    area.current?.setOptions({ strokeColor: color, fillColor: color });
    echo.current?.setOptions({ strokeColor: color });
  }, [color]);

  return null;
});

export default RadiusRing;
