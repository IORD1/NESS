import React, { useEffect, useRef } from 'react';
import { Chart, CARD_SURFACE, GRID, INK, TEXT_MUTED, fitAxisLabel, locationColor, prefersReducedMotion } from './chartTheme';

// These three ride along in the backend's amenity matrix but are not counts
// of places; each has its own chart further down.
const NOT_AMENITIES = new Set(['Air Quality', 'Real Estate Rates', 'Traffic Jam Factor']);

const ROW_HEIGHT = 22;

// How many of each amenity every location has: one row per amenity,
// one coloured segment per location.
const BarChart = ({ data }) => {
  const chartRef = useRef(null);

  const names = Array.isArray(data?.namesOfAmmenites) ? data.namesOfAmmenites : [];
  const keep = names.map((name, i) => (NOT_AMENITIES.has(name) ? -1 : i)).filter((i) => i !== -1);
  const labels = keep.map((i) => names[i]);
  const locations = Array.isArray(data?.givenOrder) ? data.givenOrder : [];
  const rows = Array.isArray(data?.ammenitiesList) ? data.ammenitiesList : [];
  const hasData = labels.length > 0 && rows.length > 0;

  useEffect(() => {
    if (!chartRef.current || !hasData) return undefined;

    const datasets = rows.map((amenities, index) => ({
      label: locations[index] ?? `Location ${index + 1}`,
      data: keep.map((i) => amenities[i] ?? 0),
      backgroundColor: locationColor(index),
      // a sliver of the card colour between the stacked segments
      borderColor: CARD_SURFACE,
      borderWidth: { right: 2 },
      borderRadius: 2,
      barThickness: 14,
    }));

    const chart = new Chart(chartRef.current.getContext('2d'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        indexAxis: 'y',
        ...(prefersReducedMotion() ? { animation: false } : {}),
        interaction: { mode: 'index', axis: 'y', intersect: false },
        scales: {
          x: {
            stacked: true,
            beginAtZero: true,
            position: 'top',
            grid: { color: GRID },
            border: { display: false },
            ticks: { maxTicksLimit: 6 },
          },
          y: {
            stacked: true,
            grid: { display: false },
            border: { color: TEXT_MUTED },
            ticks: {
              color: INK,
              autoSkip: false,
              font: { size: 12, weight: 500 },
              // rows are too tight for two lines: trim long names on phones
              callback(value) {
                return fitAxisLabel(this.getLabelForValue(value), this.chart.width, { charWidth: 6.8, maxLines: 1 });
              },
            },
          },
        },
        plugins: {
          legend: { position: 'top', align: 'start' },
          tooltip: { itemSort: (a, b) => a.datasetIndex - b.datasetIndex },
        },
      },
    });

    return () => chart.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!hasData) return <p className="chartEmpty">No amenity counts for these locations.</p>;

  return (
    <div className="chartBox" style={{ '--chart-h': `${labels.length * ROW_HEIGHT + 96}px` }}>
      <canvas
        ref={chartRef}
        role="img"
        aria-label={`Number of each amenity near ${locations.join(', ')}`}
      ></canvas>
    </div>
  );
};

export default BarChart;
