import preferencesList from "@/components/assests/poiShort.json";

/** The preference categories a person ranks: [{ id, name }]. */
export const PREFERENCES = preferencesList.preferences;

/** Only ids the app knows, each once, in the order given. */
export function knownPreferences(list) {
  const known = new Set(PREFERENCES.map((category) => category.id));
  return (Array.isArray(list) ? list : []).filter((id, at, all) => known.has(id) && all.indexOf(id) === at);
}
