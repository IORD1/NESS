import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";

// The card is as tall as its content, or as its heading while it is minimized.
// When that changes (`watch`: a pin added or removed, minimized or not) it
// grows or shrinks to its new height instead of jumping there.
//
// The height it has when it is not minimized is kept on the element, as
// data-rest-height: camera moves leave room for the whole card even while it
// is out of the way (see listBox in lib/mapLayout.js).
function useSmoothHeight(ref, watch, minimized) {
  const settled = useRef(null);
  const resizing = useRef(null);

  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const shown = card.offsetHeight;
    const midway = resizing.current?.playState === "running";
    resizing.current?.cancel();
    resizing.current = null;
    const next = card.offsetHeight;
    const from = midway ? shown : settled.current;
    settled.current = next;
    if (!minimized) card.dataset.restHeight = String(next);
    if (from == null || Math.abs(from - next) < 1 || !card.animate) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    resizing.current = card.animate([{ height: `${from}px` }, { height: `${next}px` }], {
      duration: 280,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
  }, [ref, watch, minimized]);

  // a new window size can change the height too: the next change starts from there
  useEffect(() => {
    const card = ref.current;
    if (!card || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      if (resizing.current?.playState === "running") return;
      settled.current = card.offsetHeight;
      if (!card.classList.contains("is-minimized")) card.dataset.restHeight = String(settled.current);
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, [ref]);
}

/**
 * The card that floats over the map while pins are being picked: the list of
 * pins and the actions under it (styled in map.css and mapMobile.css).
 *
 * Props:
 *   pins        the number of pins in the list
 *   minimized   show only the heading, so the map has the screen (on a phone,
 *               while the map is being moved)
 *   onExpand()  the minimized card was tapped
 * The ref gives the card's element.
 */
const PickerCard = React.forwardRef(function PickerCard({ pins, minimized = false, onExpand, children }, ref) {
  const card = useRef(null);
  useImperativeHandle(ref, () => card.current);
  useSmoothHeight(card, `${pins}:${minimized}`, minimized);

  // What the minimized card hides (the parts marked data-below-heading) is out
  // of reach of the keyboard and of screen readers too.
  useEffect(() => {
    card.current?.querySelectorAll("[data-below-heading]").forEach((part) => {
      part.inert = minimized;
    });
  }, [minimized]);

  return (
    <div
      id="pickerCard"
      ref={card}
      className={minimized ? "is-minimized" : undefined}
      // on the way down, so the tap still reaches what was tapped (the profile button)
      onClickCapture={minimized ? onExpand : undefined}
    >
      {children}
    </div>
  );
});

export default PickerCard;
