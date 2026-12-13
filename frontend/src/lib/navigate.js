import { useCallback } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";

/**
 * Client-side navigation (no full page reload), animated with the browser's
 * View Transitions API where it exists: screens cross-fade and the shared
 * pieces (logo, artwork) glide between their old and new positions.
 * Falls back to a plain route change everywhere else.
 */
export function useNessNavigate() {
  const navigate = useNavigate();

  return useCallback(
    (to, options) => {
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (!document.startViewTransition || reduceMotion) {
        navigate(to, options);
        return;
      }
      document.startViewTransition(() => {
        flushSync(() => navigate(to, options));
      });
    },
    [navigate]
  );
}
