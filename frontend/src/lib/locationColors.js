// The app's location colours (the ones the pin numbers use). The order is
// chosen so that neighbouring colours stay easy to tell apart, including for
// colour-blind readers: every adjacent pair clears the usual separation
// thresholds, which the original order did not.
export const LOCATION_COLORS = [
  '#ec3a5a', '#349cdb', '#fb8231', '#3e6dd7',
  '#20bf6b', '#8c59d0', '#65b741', '#a367b1',
];

export const locationColor = (index) => LOCATION_COLORS[index % LOCATION_COLORS.length];
