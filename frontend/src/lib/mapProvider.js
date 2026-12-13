// Which map the app draws.
//
// Both maps stay in the code, and only the chosen one is loaded:
//   "mapbox"  Mapbox GL in its standard style     (components/MapboxMap.jsx)
//   "google"  Google Maps with the NESS map style (the <GoogleMap> in Map2.jsx)
//
// To go back to Google Maps, change DEFAULT_PROVIDER to "google".
//
// To look at the other map without changing anything, open the app with
// ?map=google or ?map=mapbox in the address. That choice lasts until the tab
// is closed, so two tabs can show the two maps side by side.
import { useLoadScript } from "@react-google-maps/api";
import keys from "./keys";

const DEFAULT_PROVIDER = "mapbox";

const PROVIDERS = ["mapbox", "google"];
const REMEMBERED_AS = "ness.map";

// The Mapbox public token (it starts with "pk."): VITE_MAPBOX_TOKEN in .env.
export const MAPBOX_TOKEN = keys.mapboxToken;

// The map asked for in the address, now or earlier in this tab.
function askedFor() {
  try {
    const inAddress = new URLSearchParams(window.location.search).get("map");
    if (PROVIDERS.includes(inAddress)) window.sessionStorage.setItem(REMEMBERED_AS, inAddress);
    const remembered = window.sessionStorage.getItem(REMEMBERED_AS);
    return PROVIDERS.includes(remembered) ? remembered : null;
  } catch {
    return null; // no access to the tab's storage
  }
}

// Mapbox needs its token and WebGL 2. Without either, Google draws the map.
function canDrawMapbox() {
  if (!MAPBOX_TOKEN) {
    console.warn('No Mapbox token (VITE_MAPBOX_TOKEN in .env): showing Google Maps instead.');
    return false;
  }
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) throw new Error("no WebGL 2");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    console.warn("This browser cannot draw the Mapbox map (no WebGL 2): showing Google Maps instead.");
    return false;
  }
}

const wanted = askedFor() ?? DEFAULT_PROVIDER;
export const MAP_PROVIDER = wanted === "mapbox" && canDrawMapbox() ? "mapbox" : "google";

const READY = { isLoaded: true, loadError: undefined };

function useGoogleScript(libraries) {
  return useLoadScript({ googleMapsApiKey: keys.googleMapsApiKey, libraries });
}

function useNoScript() {
  return READY;
}

// Google's script is fetched only when Google draws the map (Mapbox comes with
// the app's own code). The provider never changes while the page is open, so
// this is the same hook on every render.
export const useMapScript = MAP_PROVIDER === "google" ? useGoogleScript : useNoScript;
