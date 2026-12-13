// Cities to start in, offered along the foot of the map while no place has
// been picked yet. Choosing one takes the map there. How they look:
// styles/mapbox.css.

// The cities most people look for a home in. Pune first: NESS's price data
// covers it.
const CITIES = [
  { name: "Pune", lat: 18.5204, lng: 73.8567 },
  { name: "Mumbai", lat: 19.076, lng: 72.8777 },
  { name: "Delhi", lat: 28.6139, lng: 77.209 },
  { name: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  { name: "Hyderabad", lat: 17.385, lng: 78.4867 },
  { name: "Chennai", lat: 13.0827, lng: 80.2707 },
  { name: "Kolkata", lat: 22.5726, lng: 88.3639 },
  { name: "Ahmedabad", lat: 23.0225, lng: 72.5714 },
  { name: "Jaipur", lat: 26.9124, lng: 75.7873 },
];

/** onChoose(city): a city was chosen, { name, lat, lng }. */
export default function MapCities({ onChoose }) {
  return (
    <nav className="nessCities" aria-label="Go to a city">
      {CITIES.map((city, index) => (
        <button
          key={city.name}
          type="button"
          className="nessCities__city"
          style={{ "--order": index }}
          onClick={() => onChoose(city)}
        >
          {city.name}
        </button>
      ))}
    </nav>
  );
}
