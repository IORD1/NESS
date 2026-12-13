import React from 'react';
import PlotCard from './PlotCard';

/**
 * One measure compared across the locations: a name, its value and a bar
 * for each. The best value wears the accent.
 *   rows: [{ name, value }] in ranking order
 *   better: "higher" | "lower" | null (null: nothing is marked as best)
 */
const MetricCard = ({ title, hint, rows, better = null, format = String, index = 0 }) => {
  const values = rows.map((row) => (Number.isFinite(row.value) ? row.value : null));
  const known = values.filter((value) => value != null);
  const max = Math.max(0, ...known);

  let best = null;
  if (better && known.length > 1) {
    const target = better === 'lower' ? Math.min(...known) : Math.max(...known);
    // a tie right across the board has no winner to point at
    if (known.some((value) => value !== target)) best = target;
  }

  return (
    <PlotCard title={title} subtitle={hint} span="cell" index={index} className="metricCard">
      <ul className="barList">
        {rows.map((row, i) => {
          const value = values[i];
          const isBest = best != null && value === best;
          const size = value == null || max <= 0 ? 0 : Math.max(0, value) / max;
          return (
            <li key={`${row.name}-${i}`} className={`barList__row ${isBest ? 'is-best' : ''}`} style={{ '--r': i }}>
              <span className="barList__name" title={row.name}>{row.name}</span>
              <span className="barList__value">
                {value == null ? '–' : format(value)}
                {isBest && <span className="sr-only"> (best)</span>}
              </span>
              <span className="barList__track" aria-hidden="true">
                <span className="barList__bar" style={{ '--v': size }} />
              </span>
            </li>
          );
        })}
      </ul>
    </PlotCard>
  );
};

export default MetricCard;
