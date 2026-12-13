import React, { Suspense, useState, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  GoogleMap,
  Marker,
  InfoWindowF,
} from "@react-google-maps/api";
import { AlertTriangle } from "lucide-react";
import keys from "@/lib/keys";
import MarkerList from "./MarkerList";
import "./styles/map.css";
import "./styles/mapMobile.css";
import ButtonMain from "./ButtonMain";
import ButtonLight from "./ButtonLight";
// import poiShort from './assests/poiTemp.json';
import poiShort from "./assests/poiShort.json";
import locatoinDataTest from "../../../Temporary/testLocationData.json";
import Results from "./Results";
import { Button } from "./ui/button";
import { ToastAction } from "./ui/toast";
import { useToast } from "./ui/use-toast";
import { SetRadius } from "./SetRadius";
import Loader from "./Loader";
import PickerCard from "./PickerCard";
import ProfileButton from "./ProfileButton";
import RadiusRing from "./RadiusRing";
import { API_BASE, getJson, isSignedOut, postJson, requestJson } from "@/lib/api";
import { formatWhen } from "@/lib/format";
import { locationColor } from "@/lib/locationColors";
import { flyToArea, leanWithZoom } from "@/lib/mapCamera";
import {
  bringPinIntoView,
  controlPlacement,
  placeUnder,
  roomTakenByList,
  screenLens,
  useLongPress,
  useMapInUse,
  usePhoneLayout,
} from "@/lib/mapLayout";
import { MAP_PROVIDER, useMapScript } from "@/lib/mapProvider";
import { useNessNavigate } from "@/lib/navigate";

// Mapbox or Google draws the map: lib/mapProvider.js says which, and how to go
// back to Google Maps. The Mapbox map and its library are only fetched when
// Mapbox is the one.
const USE_MAPBOX = MAP_PROVIDER === "mapbox";
const MapboxMap = React.lazy(() => import("./MapboxMap"));

const center = {
  lat: 18.5204,
  lng: 73.8567,
};

const mapContainerStyle = {
  width: "100%",
  height: "100%",
};

const mapOptions = {
  mapTypeControl: false,
  // the map already fills the screen, and Google's full screen would leave the
  // list of pins and the radius button behind
  fullscreenControl: false,
  // a tap on a shop or landmark icon should drop a pin, not open Google's own card
  clickableIcons: false,
  // 3D view. A vector map can tilt and rotate, and draws buildings in 3D once
  // zoomed in. Google caps the tilt by zoom (30° at the city overview, 67.5° from
  // zoom 16), so asking for the maximum makes the view lean over as you zoom in.
  // Without hardware WebGL, Google falls back to the flat map on its own.
  renderingType: "VECTOR",
  tilt: 67.5,
  tiltInteractionEnabled: true,
  headingInteractionEnabled: true,
  // The map's colours, and which places get an icon, come from a Google Cloud
  // map style (google-map-style.json) linked to this map ID: a 3D map cannot be
  // styled from code. Without an ID the map keeps Google's standard look.
  ...(keys.googleMapId ? { mapId: keys.googleMapId } : {}),
};

const DEFAULT_RADIUS = 1000;
// The most places TomTom returns for one amenity search, so a count this
// high means "this many or more".
const AMENITY_LIMIT = 100;

// The question put to the AI: the ranking, every number behind it, and a
// tight shape for the answer so it fits its card instead of filling the page.
function buildPrompt(result, radius) {
  const ranked = result.results
    .map((entry, i) => `${i + 1}. ${entry.index} (score ${Number(entry.value).toFixed(1)})`)
    .join(", ");

  const names = result.namesOfAmmenites ?? [];
  const places = (result.givenOrder ?? []).map((name, at) => {
    const counts = [];
    // the last three entries are air quality, real estate and traffic, given separately below
    for (let i = 0; i < Math.min(27, names.length); i++) {
      counts.push(`${names[i]} ${result.ammenitiesList?.[at]?.[i] ?? 0}`);
    }
    return (
      `- ${name}: ${counts.join(", ")}. ` +
      `Air quality index ${result.airQuality?.[at]} (lower is better). ` +
      `Real estate ${result.realEstateRates?.[at]} rupees per square foot. ` +
      `Traffic ${result.avgJamFactor?.[at]} minutes lost per km of driving at weekday peak hours, ` +
      `compared with an empty road (lower is better).`
    );
  });

  return [
    "You are explaining the result of a neighbourhood comparison to someone choosing where to live.",
    `Ranking, best first (a higher score is better): ${ranked}.`,
    `The data for each place follows. Amenity counts are the places found within ${radius} metres; ` +
      `the search stops at ${AMENITY_LIMIT}, so a count of ${AMENITY_LIMIT} means "${AMENITY_LIMIT} or more".`,
    places.join("\n"),
    "Write the explanation in Markdown, in exactly this shape:",
    "1. One sentence in bold that names the top-ranked place and the main reason it ranks first.",
    "2. Three or four bullet points. Start each with a bold label of two or three words, then compare the places using the actual numbers.",
    '3. One last bullet point that starts with "**Trade-off:**" and says where a lower-ranked place does better. Leave it out if there is none.',
    "No headings, no introduction and no conclusion. Keep the whole answer under 120 words and use only the numbers given above.",
  ].join("\n\n");
}

// Pin outline, 24 wide by 32 tall with the tip at the bottom centre. Drawn at
// 1.25x it stands 40px tall, which the pin card's offset above it relies on.
const PIN_PATH = "M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z";

// A numbered pin in its location's colour, the one its row in the list and its
// bars in the charts use. Memoised so the map is only touched when this pin
// changes, not on every re-render of the screen (progress ticks, typing, ...).
const PinMarker = React.memo(function PinMarker({ id, lat, lng, name, number, onSelect }) {
  const position = useMemo(() => ({ lat, lng }), [lat, lng]);
  const icon = useMemo(
    () => ({
      path: PIN_PATH,
      fillColor: locationColor(number - 1),
      fillOpacity: 1,
      strokeColor: "#272323",
      strokeWeight: 1.5,
      scale: 1.25,
      anchor: new window.google.maps.Point(12, 32),
      labelOrigin: new window.google.maps.Point(12, 12),
    }),
    [number]
  );
  const label = useMemo(
    () => ({ text: String(number), color: "#ffffff", fontWeight: "700", fontSize: "13px" }),
    [number]
  );
  return (
    <Marker
      position={position}
      icon={icon}
      label={label}
      title={name ?? undefined}
      onClick={() => onSelect({ id, lat, lng })}
    />
  );
});

// Brings every pin into view (for a comparison opened from the profile,
// whose pins may be anywhere).
function frameMarkers(map, pins) {
  try {
    if (pins.length === 1) {
      map.setCenter({ lat: pins[0].lat, lng: pins[0].lng });
      map.setZoom(14);
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    pins.forEach((pin) => bounds.extend({ lat: pin.lat, lng: pin.lng }));
    map.fitBounds(bounds, 56);
  } catch (error) {
    console.error("Could not frame the pins:", error);
  }
}

/**
 * The map screen. Through its ref it offers showSavedRun(run), which puts a
 * comparison from the user's history back on screen (the profile uses it).
 */
const Map2 = React.forwardRef(function Map2(props, ref) {
  const [libraries] = useState(["places"]);

  // { id, lat, lng, name } — name is null while it is being looked up
  const [markers, setMarkers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [resultAvailable, setResultAvailable] = useState(false);
  const [results, setResults] = useState(null);
  // goes up with every set of results shown, so each one arrives afresh
  const [resultsVersion, setResultsVersion] = useState(0);
  // AI explanation of the ranking: idle | loading | done | error
  const [summary, setSummary] = useState({ status: "idle", text: "" });
  const [radius, setRadius] = useState(DEFAULT_RADIUS);
  // the radius the results on screen were counted with
  const [comparedRadius, setComparedRadius] = useState(DEFAULT_RADIUS);
  // Where the results on screen live in the user's history: `id` once they
  // are saved, and `at` (a date) when they were opened from the history.
  const [savedRun, setSavedRun] = useState({ id: null, at: null });

  const nextMarkerId = useRef(1);
  const mapRef = useRef(null);
  // The Mapbox map's camera (see MapboxMap.jsx), when Mapbox draws the map.
  // mapRef is Google's map and stays empty then.
  const mapboxRef = useRef(null);
  // The map's element, the floating list of pins over it, and Google's way of
  // telling where a pin is on screen: what a camera move has to know to keep
  // clear of the list (see lib/mapLayout.js).
  const paneRef = useRef(null);
  const pickerRef = useRef(null);
  const lensRef = useRef(null);
  // The newest pin and the moment its ring may start growing (see dropPin).
  const ringStart = useRef({ id: null, at: 0 });
  const lastPrompt = useRef("");
  const resultsRef = useRef(null);
  // the run a finished summary belongs to, and which request for one is the latest
  const runIdRef = useRef(null);
  const summaryTicket = useRef(0);
  // pins waiting to be brought into view (see showSavedRun)
  const frameTimer = useRef(null);
  const pendingFrame = useRef(null);

  const { toast } = useToast();
  const go = useNessNavigate();
  const navigate = useNavigate();

  // Google's script, when Google draws the map. Mapbox has nothing to wait for.
  const { isLoaded, loadError } = useMapScript(libraries);

  const selectedMarker = markers.find((marker) => marker.id === selectedId) ?? null;
  const selectedIndex = selectedMarker ? markers.indexOf(selectedMarker) : -1;
  const selectedLat = selectedMarker?.lat;
  const selectedLng = selectedMarker?.lng;
  const infoWindowPosition = useMemo(
    () => (selectedLat == null ? null : { lat: selectedLat, lng: selectedLng }),
    [selectedLat, selectedLng]
  );
  // Lift the card above the pin's head instead of covering it. Google would
  // pan the map to fit the card inside it, list or no list in the way, so the
  // room is made here instead (see showPin).
  const infoWindowOptions = useMemo(
    () =>
      isLoaded && !USE_MAPBOX
        ? { pixelOffset: new window.google.maps.Size(0, -40), disableAutoPan: true }
        : undefined,
    [isLoaded]
  );

  // Google's own buttons keep clear of the floating list.
  const phoneLayout = usePhoneLayout();
  useEffect(() => {
    mapRef.current?.setOptions(controlPlacement(phoneLayout));
  }, [phoneLayout]);

  // On a phone the list steps aside while the map is being dragged or zoomed,
  // so the map has the screen. It is back a moment after the map is let go,
  // and at once when a pin is dropped or tapped (releaseMap).
  const [mapInUse, releaseMap] = useMapInUse(paneRef, phoneLayout && isLoaded && !resultAvailable);
  const listMinimized = phoneLayout && mapInUse;

  // Moves the map so that a pin's card is whole and clear of the list.
  const showPin = useCallback((pin, toCentre) => {
    if (USE_MAPBOX) {
      mapboxRef.current?.showPin(pin, toCentre);
      return;
    }
    bringPinIntoView(
      { map: mapRef.current, lens: lensRef.current, pane: paneRef.current, card: pickerRef.current },
      pin,
      toCentre
    );
  }, []);

  // A pin tapped on the map: open its card, moving the map only if it must.
  const handlePinSelect = useCallback(
    (pin) => {
      releaseMap();
      setSelectedId(pin.id);
      showPin(pin, false);
    },
    [showPin, releaseMap]
  );

  // The preferences live in the profile, which opens over this screen: the
  // pins stay where they are while they are changed.
  function openPreferences() {
    navigate("/profile", { state: { overMap: true, tab: "preferences" } });
  }

  // Start every visit from the backend's defaults (radius and weights accumulator).
  useEffect(() => {
    fetch(`${API_BASE}/refreshBackend`).catch((error) => {
      console.error("Could not reach the backend:", error);
    });
  }, []);

  useEffect(() => () => clearTimeout(frameTimer.current), []);

  useImperativeHandle(ref, () => ({ showSavedRun }));

  // When the results slide in, start them from the top.
  useEffect(() => {
    if (resultAvailable) resultsRef.current?.scrollTo?.({ top: 0 });
  }, [resultAvailable]);

  const namesPending = markers.some((marker) => marker.name == null);
  const isButtonDisabled = markers.length < 2 || namesPending || props.isLoading;
  const handleClick = () => {
    if (!isButtonDisabled) {
      getData();
    }
  };

  async function run(prompt) {
    // An answer that arrives after the screen has moved on (a new comparison,
    // or a retry) is not shown, but it is still saved with the run it is about.
    const runId = runIdRef.current;
    const ticket = ++summaryTicket.current;
    lastPrompt.current = prompt;
    setSummary({ status: "loading", text: "" });
    try {
      // the backend asks the AI: its key is kept there, not in the app
      const { ok, status, data } = await postJson("/api/v1/summary", { prompt });
      if (!ok || typeof data.text !== "string" || !data.text) {
        throw new Error(`The summary answered ${status}`);
      }
      const text = data.text;
      if (runId && text) saveSummary(runId, text);
      if (ticket === summaryTicket.current) setSummary({ status: "done", text });
    } catch (error) {
      console.error("Could not generate the summary:", error);
      if (ticket === summaryTicket.current) setSummary({ status: "error", text: "" });
    }
  }

  // Keeps the explanation with the run in the user's history, so opening the
  // run again does not have to ask the AI a second time. Nothing on screen
  // depends on it.
  async function saveSummary(runId, text) {
    try {
      const { ok, status } = await requestJson("PATCH", `/api/v1/runs/${runId}`, { summary: text });
      if (!ok) console.warn(`Saving the summary answered ${status}`);
    } catch (error) {
      console.error("Could not save the summary:", error);
    }
  }

  // Puts a comparison from the user's history (GET /api/v1/runs/<id>) back on
  // screen: its pins on the map and its results in the dock.
  function showSavedRun(savedComparison) {
    const pins = (Array.isArray(savedComparison.locations) ? savedComparison.locations : [])
      .map((place, index) => ({
        id: index + 1,
        lat: Number(place.lat),
        lng: Number(place.lng),
        name: place.name ?? `Pin ${index + 1}`,
      }))
      .filter((pin) => Number.isFinite(pin.lat) && Number.isFinite(pin.lng));
    const savedRadius = Number(savedComparison.radius) || DEFAULT_RADIUS;
    const wasShowingResults = resultAvailable;

    nextMarkerId.current = pins.length + 1;
    runIdRef.current = savedComparison.id ?? null;
    setMarkers(pins);
    setSelectedId(null);
    setResults(savedComparison.result);
    setResultsVersion((version) => version + 1);
    setComparedRadius(savedRadius);
    setSavedRun({ id: savedComparison.id ?? null, at: savedComparison.createdAt ?? null });
    setResultAvailable(true);
    resultsRef.current?.scrollTo?.({ top: 0 });

    if (savedComparison.summary) {
      // the explanation was kept with the run: no need to ask the AI again
      summaryTicket.current++;
      setSummary({ status: "done", text: savedComparison.summary });
    } else {
      run(buildPrompt(savedComparison.result, savedRadius));
    }

    // Bring the pins into view once the map has its new size: it narrows as
    // the results open, which takes --dur-layout.
    clearTimeout(frameTimer.current);
    pendingFrame.current = pins;
    frameTimer.current = setTimeout(framePending, wasShowingResults ? 0 : 700);
  }

  function framePending() {
    // no map yet (still loading): the map does it when it is ready
    const map = USE_MAPBOX ? mapboxRef.current : mapRef.current;
    if (!map || !pendingFrame.current) return;
    if (pendingFrame.current.length > 0) {
      if (USE_MAPBOX) map.frame(pendingFrame.current);
      else frameMarkers(map, pendingFrame.current);
    }
    pendingFrame.current = null;
  }

  // Development helper: swap it in for getData() in handleClick to score the
  // saved sample locations without spending TomTom requests.
  // eslint-disable-next-line no-unused-vars
  async function getData2() {
    try {
      const result = await postDataToBackend(locatoinDataTest);
      showResults(result);
    } catch (error) {
      reportCompareError(error);
    }
  }

  // From too far out to tell one street from the next (the Mapbox map opens on
  // the whole Earth), a tap means "closer, here": the map flies down to the
  // place and no pin is dropped. Answers whether that is what happened.
  const cameCloser = (place) =>
    USE_MAPBOX && !resultAvailable && !props.isLoading && Number.isFinite(place?.lat)
      ? mapboxRef.current?.comeCloser(place) ?? false
      : false;

  // Drops a pin at `place`, { lat, lng }.
  const dropPin = (place) => {
    // Pins are picked before comparing; "New comparison" brings this back.
    if (resultAvailable || props.isLoading || !Number.isFinite(place?.lat)) return;
    if (cameCloser(place)) return;

    const id = nextMarkerId.current++;
    const { lat, lng } = place;
    // the list comes back to show the new pin
    releaseMap();

    // Show the pin straight away, then fill in its name when it arrives.
    setMarkers((prevMarkers) => [...prevMarkers, { id, lat, lng, name: null }]);
    setSelectedId(null);

    // Bring the pin's whole scoring area into view. Its ring waits until the
    // camera has nearly arrived, so the sweep is seen rather than missed.
    const flight = USE_MAPBOX
      ? mapboxRef.current?.flyToArea({ lat, lng }, radius) ?? 0
      : flyToArea(mapRef.current, { lat, lng }, radius, roomTakenByList(paneRef.current, pickerRef.current));
    ringStart.current = { id, at: performance.now() + flight * 0.6 };

    fetchLocationInfo(lat, lng).then((name) => {
      setMarkers((prevMarkers) => {
        const taken = new Set(
          prevMarkers.filter((marker) => marker.id !== id && marker.name).map((marker) => marker.name)
        );
        // Names label the results, so two pins must not share one.
        const base = name || `Pin ${id}`;
        let unique = base;
        for (let n = 2; taken.has(unique); n++) unique = `${base} (${n})`;
        return prevMarkers.map((marker) => (marker.id === id ? { ...marker, name: unique } : marker));
      });
    });
  };

  // A click or tap on the map, away from any pin. `event` is Google's click
  // event, or { lat, lng } from the Mapbox map. With a mouse it drops a pin.
  // On a phone a tap is too easily a slip while moving the map, and a double
  // tap zooms in: there a tap only puts away an open pin card, and a pin is
  // dropped by pressing and holding (below).
  const handleMapClick = (event) => {
    const place = event.latLng ? { lat: event.latLng.lat(), lng: event.latLng.lng() } : event;
    if (phoneLayout) {
      setSelectedId(null);
      // no pin, but from far out the tap still brings the map closer
      cameCloser(place);
      return;
    }
    dropPin(place);
  };

  // `pressHeld` is where on the map a press is under way, for the screen to show.
  const pressHeld = useLongPress(
    paneRef,
    phoneLayout && isLoaded && !resultAvailable && !props.isLoading,
    (clientX, clientY) => {
      const place = USE_MAPBOX
        ? mapboxRef.current?.placeAt(clientX, clientY)
        : placeUnder(lensRef.current, paneRef.current, clientX, clientY);
      if (!place) return;
      // what the phone does when a long press is taken
      try {
        navigator.vibrate?.(12);
      } catch {
        // no vibration here
      }
      dropPin(place);
    }
  );

  // From the list: open the pin's card and bring it into view on the map.
  const handleListSelect = (marker) => {
    setSelectedId(marker.id);
    showPin(marker, true);
  };

  const handleInfoWindowClose = () => {
    setSelectedId(null);
  };

  // What the place under a pin is called, or null when that is not known. The
  // backend looks it up (GET /api/v1/place_name), so the key stays there.
  const fetchLocationInfo = async (lat, lng) => {
    try {
      const { ok, status, data } = await getJson(`/api/v1/place_name?${new URLSearchParams({ lat, lng })}`);
      if (!ok) console.warn(`The place name answered ${status}`);
      return ok && typeof data.name === "string" && data.name ? data.name : null;
    } catch (error) {
      console.error("Error fetching location information:", error);
      return null;
    }
  };

  if (loadError) {
    return (
      <div className="ness-state" role="alert">
        <AlertTriangle size={40} strokeWidth={2.2} aria-hidden="true" />
        <p className="ness-state__title">The map didn&apos;t load</p>
        <p className="ness-state__text">Check your connection, then try again.</p>
        <div style={{ width: 220 }}>
          <ButtonMain size="md" text={"Try again"} onClick={() => window.location.reload()} />
        </div>
      </div>
    );
  }

  const mapLoading = (
    <div className="ness-state">
      <Loader size={72} label="Loading the map" />
      <p className="ness-state__title">Loading the map</p>
    </div>
  );

  if (!isLoaded) return mapLoading;

  // Number of places of one category around a point. The backend asks TomTom
  // (POST /api/v1/get_amenities), so the key stays there. Resolves to null when
  // the lookup fails, so the caller can tell "none nearby" from "don't know".
  // Throws when the login has run out: no lookup after that one can work.
  const fetchData = async (lat, lon, searchRadius, limit, categoryId, ammenitiData) => {
    let reply = null;
    try {
      reply = await postJson("/api/v1/get_amenities", {
        latitude: lat,
        longitude: lon,
        radius: searchRadius,
        limit,
        category_id: categoryId,
      });
    } catch (error) {
      // the backend could not be reached at all
      console.error(`Error fetching amenity count for category ${categoryId}:`, error);
      return null;
    }
    if (isSignedOut(reply.status)) {
      const error = new Error("Not signed in");
      error.code = "signed-out";
      throw error;
    }

    try {
      if (!reply.ok) throw new Error(`The amenity lookup answered ${reply.status}`);

      const data = reply.data;
      const count = data.summary.numResults;
      for (const singleAmmenitiy of data.results) {
        ammenitiData.results.push(singleAmmenitiy);
      }
      return count;
    } catch (error) {
      console.error(`Error fetching amenity count for category ${categoryId}:`, error);
      return null;
    }
  };

  function reportCompareError(error) {
    console.error("Comparison failed:", error);
    if (error?.code === "signed-out") {
      toast({
        variant: "destructive",
        title: "Please log in again",
        description: "Your session has ended, so the locations couldn't be scored.",
        action: (
          <ToastAction altText="Go to login" onClick={() => go("/login")}>
            Log in
          </ToastAction>
        ),
      });
      return;
    }
    toast({
      variant: "destructive",
      title: "Couldn't compare these locations",
      description: error?.userMessage ?? "Something went wrong. Check your connection and try again.",
    });
  }

  function showResults(result) {
    // the backend keeps each run in the user's history and says where
    runIdRef.current = result.runId ?? null;
    setSavedRun({ id: result.runId ?? null, at: null });
    setResults(result);
    setResultsVersion((version) => version + 1);
    setComparedRadius(radius);
    setSelectedId(null);
    setResultAvailable(true);
    run(buildPrompt(result, radius));
  }

  async function getData() {
    const picked = markers;
    const total = poiShort.list.length * picked.length;

    props.setNumberLoaded(0);
    props.setTotalToBeLoaded(total);
    props.setIsLoading(true);
    setSelectedId(null);

    const ammenitiData = { results: [] };
    const locationData = { locations: [] };
    let failed = 0;

    // While the places are counted, the Mapbox map shows them: it flies to
    // each pin in turn and marks what is found around it (lib/mapboxTour.js).
    // The counting never waits for it.
    const tour = USE_MAPBOX ? mapboxRef.current?.tour ?? null : null;
    let resultsShown = false;
    tour?.start();

    try {
      for (const [index, location] of picked.entries()) {
        const locationCount = {
          name: location.name,
          lat: location.lat,
          lng: location.lng,
        };
        tour?.visit(location);

        for (const ammenity of poiShort.list) {
          const seen = ammenitiData.results.length;
          const count = await fetchData(
            location.lat,
            location.lng,
            radius,
            AMENITY_LIMIT,
            ammenity.id,
            ammenitiData
          );
          if (count == null) failed++;
          else {
            locationCount[ammenity.id] = count;
            tour?.found(index, ammenity, ammenitiData.results.slice(seen));
          }

          props.setNumberLoaded((prevNumberLoaded) => prevNumberLoaded + 1);
        }
        locationData.locations.push(locationCount);
      }

      if (failed === total) {
        const error = new Error("Every amenity lookup failed");
        error.userMessage = "The amenity counts couldn't be loaded. Check your connection and try again.";
        throw error;
      }

      // everything is counted: step back to all the pins while the scores are worked out
      tour?.overview(picked, radius);

      await saveDataToBackend(ammenitiData);
      const result = await postDataToBackend(locationData);
      showResults(result);
      resultsShown = true;

      if (failed > 0) {
        toast({
          title: "Some counts are missing",
          description: `${failed} of ${total} amenity lookups failed and were counted as zero, so the scores may be a little off.`,
        });
      }
    } catch (error) {
      reportCompareError(error);
    } finally {
      props.setIsLoading(false);
      if (tour) {
        tour.finish();
        // The pins back in view: once the map has narrowed beside the results
        // (which takes --dur-layout), or straight away if there are none.
        clearTimeout(frameTimer.current);
        pendingFrame.current = picked;
        frameTimer.current = setTimeout(framePending, resultsShown ? 700 : 0);
      }
    }
  }

  // Keeps a copy of the raw amenity data on the backend. Nothing on screen
  // depends on it, so a failure here must not stop the comparison.
  async function saveDataToBackend(data) {
    try {
      const { ok, status } = await postJson("/append_data", data);
      if (!ok) console.warn(`append_data answered ${status}`);
    } catch (error) {
      console.error("Could not save the amenity data:", error);
    }
  }

  // --------------Change this------------------receive_data---get_json_data_dummy

  // Sends the counts to be scored and returns the ranking. Throws (with a
  // message that is safe to show) if the backend refuses or the reply is not
  // a ranking.
  async function postDataToBackend(data) {
    let reply;
    try {
      reply = await postJson("/api/v1/receive_data", data);
    } catch (cause) {
      const error = new Error("Backend unreachable", { cause });
      error.userMessage = "Couldn't reach the server. Check your connection and try again.";
      throw error;
    }

    const { ok, status, data: result } = reply;
    if (status === 401 || status === 422) {
      const error = new Error("Not signed in");
      error.code = "signed-out";
      throw error;
    }
    if (!ok || !Array.isArray(result?.results) || result.results.length === 0) {
      const error = new Error(`receive_data answered ${status}`);
      error.userMessage = "The server couldn't score these locations. Please try again.";
      throw error;
    }
    return result;
  }

  function handleRemoveLocation(marker) {
    setMarkers((prevMarkers) => prevMarkers.filter((item) => item.id !== marker.id));
    setSelectedId(null);
  }

  // Back to picking pins, keeping the ones already on the map.
  function startNewComparison() {
    // an explanation still on its way belongs to the results being left
    summaryTicket.current++;
    runIdRef.current = null;
    setSavedRun({ id: null, at: null });
    setResultAvailable(false);
    setSelectedId(null);
    setSummary({ status: "idle", text: "" });
  }

  // The line under the "Results" heading.
  let resultsNote = null;
  if (savedRun.at) resultsNote = `Saved comparison · ${formatWhen(savedRun.at)}`;
  else if (savedRun.id) resultsNote = "Saved to your profile";

  // "is-comparing": the Mapbox map is showing what is being counted, and the
  // list and the buttons over it step out of the way (styles/mapbox.css).
  const screenState = [resultAvailable && "has-results", USE_MAPBOX && props.isLoading && "is-comparing"]
    .filter(Boolean)
    .join(" ");

  // What the card on a pin says. Google shows it in an info window, Mapbox in
  // a popup.
  const pinCard = selectedMarker && (
    <div className="pinCard">
      <div className="pinCard__head">
        <span className="pinCard__index" style={{ color: locationColor(selectedIndex) }}>
          {selectedIndex + 1}
        </span>
        <div className="pinCard__text">
          <div className="pinCard__name">{selectedMarker.name ?? "Finding the name…"}</div>
          <div className="pinCard__coords">
            {selectedMarker.lat.toFixed(5)}, {selectedMarker.lng.toFixed(5)}
          </div>
        </div>
      </div>
      {!resultAvailable && (
        <div id="selectedMarkersBox">
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              handleRemoveLocation(selectedMarker);
            }}
          >
            Remove
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              handleInfoWindowClose();
            }}
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div id="mapContainer" className={screenState}>
      <div id="mapPane" ref={paneRef}>
        {!resultAvailable && <SetRadius radius={radius} onSave={setRadius} />}
        {/* a finger resting on the map: a ring closes in on where the pin will drop */}
        {pressHeld && (
          <span className="mapHold" style={{ left: pressHeld.x, top: pressHeld.y }} aria-hidden="true" />
        )}

        {USE_MAPBOX ? (
          <Suspense fallback={mapLoading}>
            <MapboxMap
              ref={mapboxRef}
              pins={markers}
              ringRadius={resultAvailable ? comparedRadius : radius}
              ringStart={ringStart.current}
              selectedPin={selectedMarker}
              listRef={pickerRef}
              phoneLayout={phoneLayout}
              onClick={handleMapClick}
              onPinSelect={handlePinSelect}
              onCardClose={handleInfoWindowClose}
              onReady={framePending}
            >
              {pinCard}
            </MapboxMap>
          </Suspense>
        ) : (
          <GoogleMap
            mapContainerStyle={mapContainerStyle}
            id="mapMobile"
            zoom={10}
            center={center}
            onClick={handleMapClick}
            onLoad={(map) => {
              mapRef.current = map;
              lensRef.current = screenLens(map);
              map.setOptions(controlPlacement(phoneLayout));
              // a saved comparison was opened before the map was ready
              if (pendingFrame.current) framePending();
            }}
            onUnmount={() => {
              lensRef.current?.setMap(null);
              lensRef.current = null;
              mapRef.current = null;
            }}
            options={mapOptions}
            onIdle={() => leanWithZoom(mapRef.current)}
          >
            {markers.map((marker, index) => (
              <RadiusRing
                key={marker.id}
                lat={marker.lat}
                lng={marker.lng}
                radius={resultAvailable ? comparedRadius : radius}
                color={locationColor(index)}
                startAt={ringStart.current.id === marker.id ? ringStart.current.at : 0}
              />
            ))}
            {markers.map((marker, index) => (
              <PinMarker
                key={marker.id}
                id={marker.id}
                lat={marker.lat}
                lng={marker.lng}
                name={marker.name}
                number={index + 1}
                onSelect={handlePinSelect}
              />
            ))}
            {selectedMarker && (
              <InfoWindowF
                key={selectedMarker.id}
                position={infoWindowPosition}
                options={infoWindowOptions}
                onCloseClick={handleInfoWindowClose}
              >
                {pinCard}
              </InfoWindowF>
            )}
          </GoogleMap>
        )}
      </div>

      {/* The list of pins floats over the map. It stays where it is while the
          results dock opens over it, and is there again when the dock leaves. */}
      <PickerCard ref={pickerRef} pins={markers.length} minimized={listMinimized} onExpand={releaseMap}>
        <div id="mapDockLocationsContainer">
          <MarkerList
            markers={markers}
            selectedId={selectedId}
            onSelect={handleListSelect}
            action={<ProfileButton />}
            collapsed={listMinimized}
            pressToDrop={phoneLayout}
          />
        </div>
        <div id="mapDockButtonContainer" data-below-heading="">
          <div className="buttonHolder">
            <ButtonMain
              text={"Compare"}
              disable={isButtonDisabled}
              onClick={() => {
                handleClick();
              }}
            />
          </div>

          <div className="buttonHolder">
            <ButtonLight
              text={"Change Preferences"}
              onClick={() => {
                openPreferences();
              }}
            />
          </div>
        </div>
      </PickerCard>

      <div id="MapDock">
        {resultAvailable && results && (
          <Results
            key={resultsVersion}
            ref={resultsRef}
            results={results}
            summary={summary}
            radius={comparedRadius}
            amenityLimit={AMENITY_LIMIT}
            note={resultsNote}
            onRetrySummary={() => run(lastPrompt.current)}
            onNewComparison={startNewComparison}
          />
        )}
      </div>
    </div>
  );
});

export default Map2;
