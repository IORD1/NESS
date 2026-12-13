// The keys and ids the app uses in the browser.
//
// They come from VITE_* environment variables: frontend/.env on your own
// machine (gitignored), and the host's environment settings when the app is
// built for deployment. .env.example lists every name.
//
// Vite copies these values into the built JavaScript, so anyone who opens the
// app can read them. Only keys meant for the browser belong here, each one
// restricted to the app's own address at its provider. A key that has to stay
// private lives in the backend (backend/.env) and is used from there: TomTom,
// OpenCage and Gemini are asked through the backend's own routes (lookups.py).
const keys = {
  googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "",
  googleMapId: import.meta.env.VITE_GOOGLE_MAP_ID || "",
  mapboxToken: import.meta.env.VITE_MAPBOX_TOKEN || "",
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || "",
};

export default keys;
