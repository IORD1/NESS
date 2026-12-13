import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Chart, ACCENT, GRID, INK, TEXT_MUTED, fitAxisLabel, prefersReducedMotion } from './chartTheme';

// Below this width thirty labels no longer fit around a radar.
const RADAR_MIN_WIDTH = 560;
const ROW_HEIGHT = 20;

// How much each amenity counts towards the score (scaled so the heaviest is 1).
// A radar where there is room for it; on a phone the same numbers as a list
// of bars, because the labels around a small radar pile onto each other.
const RadarChart = ({ weights, amenityNames }) => {
  const boxRef = useRef(null);
  const chartRef = useRef(null);
  const [narrow, setNarrow] = useState(false);
  const hasData = Array.isArray(weights) && weights.length > 0;

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const measure = () => setNarrow(box.getBoundingClientRect().width < RADAR_MIN_WIDTH);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [hasData]);

  useEffect(() => {
    if (!chartRef.current || !hasData) return undefined;

    const maxWeight = Math.max(...weights.map((weight) => Math.abs(weight))) || 1;
    const scaledWeights = weights.map(weight => weight / maxWeight);
    const motion = prefersReducedMotion() ? { animation: false } : {};
    const tooltip = {
      displayColors: false,
      callbacks: { label: (item) => `Relative weight: ${(narrow ? item.parsed.x : item.parsed.r).toFixed(2)}` },
    };

    const config = narrow
      ? {
          type: 'bar',
          data: {
            labels: amenityNames,
            datasets: [{
              label: 'Weight',
              data: scaledWeights,
              backgroundColor: ACCENT,
              borderRadius: 3,
              barThickness: 10,
            }],
          },
          options: {
            indexAxis: 'y',
            ...motion,
            scales: {
              x: {
                min: 0,
                suggestedMax: 1,
                position: 'top',
                grid: { color: GRID },
                border: { display: false },
                ticks: { maxTicksLimit: 3 },
              },
              y: {
                grid: { display: false },
                border: { color: TEXT_MUTED },
                ticks: {
                  color: INK,
                  autoSkip: false,
                  font: { size: 12, weight: 500 },
                  callback(value) {
                    return fitAxisLabel(this.getLabelForValue(value), this.chart.width, { charWidth: 6.8, maxLines: 1 });
                  },
                },
              },
            },
            plugins: { legend: { display: false }, tooltip },
          },
        }
      : {
          type: 'radar',
          data: {
            labels: amenityNames,
            datasets: [{
              label: 'Weight',
              data: scaledWeights,
              backgroundColor: 'rgba(58, 63, 192, 0.12)',
              borderColor: ACCENT,
              borderWidth: 2,
              pointBackgroundColor: ACCENT,
              pointBorderColor: '#DAD8D8',
              pointBorderWidth: 1,
              pointRadius: 3,
              pointHoverRadius: 5,
            }],
          },
          options: {
            ...motion,
            scales: {
              r: {
                suggestedMin: 0,
                suggestedMax: 1,
                grid: { color: GRID },
                angleLines: { color: GRID },
                ticks: { display: false, maxTicksLimit: 5 },
                pointLabels: { color: INK, font: { size: 11 } },
              },
            },
            plugins: { legend: { display: false }, tooltip },
          },
        };

    const chart = new Chart(chartRef.current.getContext('2d'), config);

    return () => chart.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weights, amenityNames, narrow]);

  if (!hasData) return <p className="chartEmpty">No weights to show.</p>;

  return (
    <div
      ref={boxRef}
      className={`chartBox ${narrow ? '' : 'chartBox--radar'}`}
      style={narrow ? { '--chart-h': `${weights.length * ROW_HEIGHT + 48}px` } : undefined}
    >
      <canvas ref={chartRef} role="img" aria-label="Relative weight of each amenity in the score"></canvas>
    </div>
  );
};

export default RadarChart;
