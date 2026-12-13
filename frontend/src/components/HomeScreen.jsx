import "../App.css";

import Loader from "./Loader";
import Map2 from "./Map2";
import { ProgressBox } from "./PogressBox";

import React,{useRef, useState} from "react";
import { Outlet } from "react-router-dom";
import { MAP_PROVIDER } from "@/lib/mapProvider";

// On the Mapbox map the places being counted are shown as they are found, so
// the progress sits in a small card over a clear view of the map (App.css).
const OVER_MAP = MAP_PROVIDER === "mapbox";

function HomeScreen() {
  const [isLoading, setIsLoading] = useState(false);
  const [numberLoaded,setNumberLoaded] = useState(0);
  const [totalToBeLoaded, setTotalToBeLoaded] = useState(54);
  const mapScreen = useRef(null);

  // Phase 1 counts amenities around every pin; phase 2 waits for the backend's scores.
  const counting = numberLoaded < totalToBeLoaded;

  return (
    <>
    {isLoading ?
    <div className={OVER_MAP ? "isLoading isLoading--overMap" : "isLoading"} role="status" aria-live="polite">
        <div>
          <Loader size={OVER_MAP ? 44 : 72} label={null} />
          <p className="isLoading__title">
            {counting ? "Counting what's nearby" : "Scoring the neighbourhoods"}
          </p>
          <ProgressBox numberLoaded={numberLoaded} totalToBeLoaded={totalToBeLoaded}/>
          <p className="isLoading__count">
            {counting ? `${numberLoaded} of ${totalToBeLoaded} checks` : "Almost there"}
          </p>
        </div>
    </div>
    : <></>}
    <Map2
      ref={mapScreen}
      isLoading={isLoading}
      setIsLoading={setIsLoading}
      numberLoaded={numberLoaded}
      setNumberLoaded={setNumberLoaded}
      setTotalToBeLoaded={setTotalToBeLoaded}
      />
    {/* The profile opens here, over the map (it is a child route, see App.jsx),
        and can put a saved comparison back on the map. */}
    <Outlet context={{ showSavedRun: (run) => mapScreen.current?.showSavedRun(run) }} />
    </>
  )
}


export default HomeScreen;
