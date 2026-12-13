import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import mapboxgl from "mapbox-gl";
import {
  Banknote,
  Building2,
  Car,
  CarTaxiFront,
  Clapperboard,
  Coffee,
  Cross,
  Flag,
  Flame,
  GraduationCap,
  Landmark,
  Library,
  MapPin,
  ParkingCircle,
  ParkingSquare,
  PartyPopper,
  Pill,
  School,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Stethoscope,
  Store,
  Trees,
  Utensils,
  Waves,
} from "lucide-react";

// The labelled pins of the tour: the places the Mapbox map points out while a
// comparison is being counted. Which places, and when, is decided in
// lib/mapboxTour.js; how they look, in styles/mapbox.css.

// An icon for each kind of amenity counted (the ids in assests/poiShort.json).
const ICONS = {
  7321: Cross, // Hospital
  9376: Coffee, // Café/Pub
  9663: Stethoscope, // Health Care Service
  7332: Store, // Market
  9932: Building2, // Public Amenity
  7377: GraduationCap, // College/University
  7369: ParkingCircle, // Open Parking Area
  7372: School, // School
  9362: Trees, // Park & Recreation Area
  7342: Clapperboard, // Movie Theater
  7339: Landmark, // Place of Worship
  9155: Car, // Car Wash
  7328: Banknote, // Bank
  7313: ParkingSquare, // Parking Garage
  7322: Shield, // Police Station
  9913: Library, // Library
  7373: ShoppingBag, // Shopping Center
  7326: Pill, // Pharmacy
  7338: Waves, // Swimming Pool
  9911: Flag, // Golf Course
  7392: Flame, // Fire Station
  9942003: CarTaxiFront, // Taxi Stand
  9361023: ShoppingBasket, // Grocery Store
  7315015: Utensils, // Fast Food
  9361010: Shirt, // Dry Cleaner
  9361009: ShoppingCart, // Convenience Store
  7315146: PartyPopper, // Banquet Rooms
};

// One labelled pin: a round badge with the amenity's icon, its tip on the
// place, and the place's name under it.
function Spot({ map, spot }) {
  const [holder] = useState(() => {
    const element = document.createElement("div");
    element.className = "nessSpot";
    return element;
  });

  useEffect(() => {
    const marker = new mapboxgl.Marker({ element: holder, anchor: "center" })
      .setLngLat([spot.lng, spot.lat])
      .addTo(map);
    return () => marker.remove();
  }, [map, holder, spot.lat, spot.lng]);

  const Icon = ICONS[spot.kind] ?? MapPin;
  return createPortal(
    <div
      className={spot.leaving ? "nessSpot__body nessSpot__body--leaving" : "nessSpot__body"}
      style={{ "--spot-color": spot.color }}
    >
      <div className="nessSpot__badge">
        <Icon size={17} strokeWidth={2.2} aria-hidden="true" />
      </div>
      <div className="nessSpot__label">{spot.name}</div>
    </div>,
    holder
  );
}

/**
 * The tour's labelled pins, drawn on `map` (a mapboxgl.Map). spots: what
 * useTour (lib/mapboxTour.js) hands out.
 */
export function TourSpots({ map, spots }) {
  return spots.map((spot) => <Spot key={spot.id} map={map} spot={spot} />);
}
