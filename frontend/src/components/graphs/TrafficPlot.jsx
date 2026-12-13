import React from 'react';
import LocationBars from './LocationBars';

const TrafficPlot = ({ jamFactor, locatoinsNames, highlight }) => {
  return (
    <LocationBars
      labels={locatoinsNames ?? []}
      values={jamFactor ?? []}
      highlight={highlight}
      seriesLabel="Min lost per km"
      format={(v) => Number(v).toFixed(2)}
      axisFormat={(v) => String(Number(v.toFixed(2)))}
    />
  );
};

export default TrafficPlot;
