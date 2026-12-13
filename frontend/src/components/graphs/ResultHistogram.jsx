import React from 'react';
import LocationBars from './LocationBars';

// Final score of each location, best first.
const ResultHistogram = ({ results, highlight }) => {
  const list = Array.isArray(results) ? results : [];
  return (
    <LocationBars
      labels={list.map((result) => result.index)}
      values={list.map((result) => result.value)}
      highlight={highlight}
      seriesLabel="Score"
      format={(v) => Number(v).toFixed(1)}
      axisFormat={(v) => String(v)}
    />
  );
};

export default ResultHistogram;
