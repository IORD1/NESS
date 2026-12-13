import React, { useEffect, useRef } from 'react';
import { Chart, ACCENT, GRID, INK, NEUTRAL, TEXT_MUTED, fitAxisLabel, prefersReducedMotion } from './chartTheme';

// Room kept to the right of the bars for the value written at each tip.
const VALUE_ROOM = 64;

// Writes each bar's value just past its end.
const valueLabels = {
  id: 'nessValueLabels',
  afterDatasetsDraw(chart, _args, options) {
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    ctx.save();
    ctx.font = `600 12px ${Chart.defaults.font.family}`;
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    meta.data.forEach((bar, index) => {
      const value = chart.data.datasets[0].data[index];
      if (value == null || Number.isNaN(value)) return;
      ctx.fillText(options.format(value), bar.x + 8, bar.y);
    });
    ctx.restore();
  },
};

/**
 * One horizontal bar per location, value at the tip. The top-ranked location
 * (`highlight`) is drawn in the accent colour, the rest in grey, so the same
 * place stands out in every chart.
 */
const LocationBars = ({ labels = [], values = [], highlight, seriesLabel, format = (v) => String(v), axisFormat }) => {
  const chartRef = useRef(null);
  const hasData = labels.length > 0 && values.length > 0;

  useEffect(() => {
    if (!chartRef.current || !hasData) return undefined;

    const chart = new Chart(chartRef.current.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: seriesLabel,
          data: values,
          backgroundColor: labels.map((name) => (name === highlight ? ACCENT : NEUTRAL)),
          borderRadius: 4,
          barThickness: 20,
        }],
      },
      options: {
        indexAxis: 'y',
        ...(prefersReducedMotion() ? { animation: false } : {}),
        layout: { padding: { right: VALUE_ROOM } },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: GRID },
            border: { display: false },
            ticks: { maxTicksLimit: 5, callback: (v) => (axisFormat ?? format)(v) },
          },
          y: {
            grid: { display: false },
            border: { color: TEXT_MUTED },
            ticks: {
              color: INK,
              font: { size: 13, weight: 600 },
              // long names wrap rather than being cut off on narrow cards
              callback(value) {
                return fitAxisLabel(this.getLabelForValue(value), this.chart.width, { reserved: VALUE_ROOM });
              },
            },
          },
        },
        plugins: {
          legend: { display: false },
          nessValueLabels: { format },
          tooltip: {
            displayColors: false,
            callbacks: { label: (item) => `${seriesLabel}: ${format(item.parsed.x)}` },
          },
        },
      },
      plugins: [valueLabels],
    });

    return () => chart.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(labels), JSON.stringify(values), highlight, seriesLabel]);

  if (!hasData) return <p className="chartEmpty">No data for these locations.</p>;

  const summary = labels.map((name, i) => `${name}: ${format(values[i])}`).join(', ');

  return (
    <div className="chartBox" style={{ '--chart-h': `${labels.length * 40 + 44}px` }}>
      <canvas ref={chartRef} role="img" aria-label={`${seriesLabel}. ${summary}`}></canvas>
    </div>
  );
};

export default LocationBars;
