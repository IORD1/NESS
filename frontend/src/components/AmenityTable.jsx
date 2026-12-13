import React, { useMemo, useState } from 'react';
import PlotCard from './PlotCard';

// These three ride along in the backend's amenity matrix but are not counts
// of places. They have their own cards above; here they only appear when the
// table shows what each line adds to the score.
const NOT_PLACES = new Set(['Air Quality', 'Real Estate Rates', 'Traffic Jam Factor']);
const LABELS = {
  'Air Quality': 'Air quality',
  'Real Estate Rates': 'Real estate rate',
  'Traffic Jam Factor': 'Traffic delay',
};

const MINUS = '−';
const signed = (value, digits) => `${value < 0 ? MINUS : '+'}${Math.abs(value).toFixed(digits)}`;
const percent = (share) => {
  const value = Math.abs(share) * 100;
  return `${share < 0 ? MINUS : ''}${value.toFixed(value < 10 ? 1 : 0)}%`;
};

const MODES = [
  { id: 'places', label: 'Places' },
  { id: 'points', label: 'Score impact' },
];

/**
 * Every amenity as a row, every location as a column.
 *   "Places": how many were found around each pin.
 *   "Score impact": what that adds to (or takes off) each location's score,
 *   which is the count times the amenity's weight.
 * The largest value in a row wears the accent.
 *
 *   locations: [{ name, score, values }] in ranking order; values line up
 *   with `names` and `weights`.
 *   limit: the most places one search can return, so that count means "or more"
 */
const AmenityTable = ({ names, weights, locations, radius, limit = 100, index = 0 }) => {
  const [mode, setMode] = useState('places');
  // once the switch has been used, the bars stop waiting for the card's entrance
  const [switched, setSwitched] = useState(false);

  const table = useMemo(() => {
    const totalWeight = weights.reduce((sum, weight) => sum + Math.abs(Number(weight) || 0), 0) || 1;
    const all = names.map((name, i) => {
      const weight = Number(weights[i]) || 0;
      const counts = locations.map((location) => Number(location.values?.[i]) || 0);
      return {
        name,
        // a zero-width space lets "College/University" wrap after the slash
        label: (LABELS[name] ?? name).replace(/\//g, '/\u200b'),
        isPlace: !NOT_PLACES.has(name),
        share: weight / totalWeight,
        counts,
        points: counts.map((count) => count * weight),
      };
    });
    const peak = (list) => Math.max(...list.map(Math.abs));
    const byPeak = (key) => (a, b) =>
      peak(b[key]) - peak(a[key]) || Math.abs(b.share) - Math.abs(a.share);

    return {
      places: all.filter((row) => row.isPlace && peak(row.counts) > 0).sort(byPeak('counts')),
      points: all.filter((row) => peak(row.points) >= 0.005).sort(byPeak('points')),
      missing: all.filter((row) => row.isPlace && peak(row.counts) === 0),
      maxShare: Math.max(...all.map((row) => Math.abs(row.share)), 0) || 1,
    };
  }, [names, weights, locations]);

  const showPoints = mode === 'points';
  const key = showPoints ? 'points' : 'counts';
  const rows = showPoints ? table.points : table.places;
  const scale = Math.max(...rows.flatMap((row) => row[key].map(Math.abs)), 0) || 1;

  const formatValue = (value) => {
    if (showPoints) return Math.abs(value) < 0.005 ? '0' : signed(value, 2);
    return value >= limit ? `${limit}+` : String(value);
  };

  const where = Number.isFinite(radius) ? `within ${radius.toLocaleString()} m of` : 'around';
  const subtitle = showPoints
    ? 'What each line adds to a score: the number found times its weight.'
    : `Places found ${where} each pin.`;

  const toggle = (
    <div className="segmented" role="group" aria-label="What the table shows">
      {MODES.map((option) => (
        <button
          key={option.id}
          type="button"
          className={`segmented__option ${mode === option.id ? 'is-on' : ''}`}
          aria-pressed={mode === option.id}
          onClick={() => {
            setMode(option.id);
            setSwitched(true);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );

  if (names.length === 0 || locations.length === 0) {
    return (
      <PlotCard title="Amenities nearby" span="full" index={index}>
        <p className="chartEmpty">No amenity counts for these locations.</p>
      </PlotCard>
    );
  }

  return (
    <PlotCard title="Amenities nearby" subtitle={subtitle} span="full" index={index} action={toggle}
      className={`amenityCard ${switched ? 'amenityCard--switched' : ''}`}
    >
      <p className="amenityLegend">
        <span className="amenityLegend__swatch" aria-hidden="true" />
        {showPoints ? 'Adds the most in its row' : 'Most in its row'}
        {showPoints && (
          <>
            <span className="amenityLegend__swatch amenityLegend__swatch--minus" aria-hidden="true" />
            Takes points off
          </>
        )}
      </p>

      <table className="amenityTable">
        <caption className="sr-only">
          {showPoints
            ? 'Score points from each amenity, by location'
            : 'Number of each amenity found near each location'}
        </caption>
        <thead>
          <tr>
            <th scope="col">Amenity</th>
            <th scope="col" className="amenityTable__weight" title="Share of the scoring formula">Weight</th>
            {locations.map((location, i) => (
              <th
                scope="col"
                key={`${location.name}-${i}`}
                className={`amenityTable__place ${i === 0 ? 'amenityTable__place--top' : ''}`}
                title={location.name}
              >
                <span className="placeHead">
                  <span className="placeHead__in">
                    <span className="placeHead__rank">
                      <span className="sr-only">Rank </span>{i + 1}
                    </span>
                    <span className="placeHead__name">{location.name}</span>
                  </span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        {/* keyed by mode so the bars draw themselves again when it changes */}
        <tbody key={mode}>
          {rows.map((row, r) => {
            const values = row[key];
            const top = Math.max(...values);
            const hasLead = values.some((value) => value !== top);
            return (
              <tr key={row.name} style={{ '--r': Math.min(r, 24) }}>
                <th scope="row">{row.label}</th>
                <td className="amenityTable__weight">
                  <span className="weightCell">
                    <span className="weightCell__num">{percent(row.share)}</span>
                    <span className="weightCell__track" aria-hidden="true">
                      <span
                        className={`weightCell__bar ${row.share < 0 ? 'is-negative' : ''}`}
                        style={{ '--v': Math.abs(row.share) / table.maxShare }}
                      />
                    </span>
                  </span>
                </td>
                {values.map((value, i) => {
                  const isLead = hasLead && value === top;
                  return (
                    <td key={i}>
                      <span className={`amenityCell ${isLead ? 'is-lead' : ''}`}>
                        <span className="amenityCell__num">
                          {formatValue(value)}
                          {isLead && <span className="sr-only"> (most)</span>}
                        </span>
                        <span className="amenityCell__track" aria-hidden="true">
                          {value !== 0 && (
                            <span
                              className={`amenityCell__bar ${value < 0 ? 'is-negative' : ''}`}
                              style={{ '--v': Math.abs(value) / scale }}
                            />
                          )}
                        </span>
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {showPoints && (
          <tfoot>
            <tr>
              <th scope="row">Score</th>
              <td className="amenityTable__weight" />
              {locations.map((location, i) => (
                <td key={i}>
                  <span className="amenityCell">
                    <span className="amenityCell__num">
                      {Number.isFinite(location.score) ? location.score.toFixed(1) : '–'}
                    </span>
                  </span>
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>

      {table.missing.length > 0 && (
        <div className="amenityNone">
          <p className="ness-sub">Searched for, but not found near any pin</p>
          <ul>
            {table.missing.map((row) => (
              <li key={row.name} className="poiTag">{row.label}</li>
            ))}
          </ul>
        </div>
      )}
    </PlotCard>
  );
};

export default AmenityTable;
