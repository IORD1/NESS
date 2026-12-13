import React from 'react';
import LocationBars from './LocationBars';

const rupees = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

const RealEsateRatePlot = ({ Rates, locatoinsNames, highlight }) => {
  return (
    <LocationBars
      labels={locatoinsNames ?? []}
      values={Rates ?? []}
      highlight={highlight}
      seriesLabel="Rate per sq. ft."
      format={(v) => `₹${rupees.format(v)}`}
      axisFormat={(v) => (v >= 1000 ? `₹${Number((v / 1000).toFixed(1))}K` : `₹${v}`)}
    />
  );
};

export default RealEsateRatePlot;
