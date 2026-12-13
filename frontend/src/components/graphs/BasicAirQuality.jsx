import React from 'react';
import LocationBars from './LocationBars';

const AirQualityChart = ({ airQualityData, locatoinsNames, highlight }) => {
  return (
    <LocationBars
      labels={locatoinsNames ?? []}
      values={airQualityData ?? []}
      highlight={highlight}
      seriesLabel="Air quality index"
      format={(v) => String(Math.round(v))}
    />
  );
};

export default AirQualityChart;
