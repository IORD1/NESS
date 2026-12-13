import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import ButtonLight from "./ButtonLight";
import MetricCard from "./MetricCard";
import AmenityTable from "./AmenityTable";
import ResultSummary from "./ResultSummary";
import ProfileButton from "./ProfileButton";
import fallbackThumbnail from "./assests/markerThumbnail.png";
import "./styles/results.css";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const toNumber = (value) => (value == null || value === "" ? NaN : Number(value));

/** Counts from 0 up to `value` once, when the score first appears. */
function CountUp({ value, decimals = 1, duration = 900 }) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || !Number.isFinite(value)) {
      setShown(value);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      setShown(value * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return <>{Number.isFinite(shown) ? shown.toFixed(decimals) : "–"}</>;
}

/**
 * Everything shown once the scores are back: who ranks where, why, the
 * headline numbers side by side, then every amenity.
 *   radius: the search radius (metres) the amenities were counted with
 *   amenityLimit: the most places one amenity search can return
 *   note: a line under the heading (where these results are saved, or when they are from)
 */
const Results = React.forwardRef(function Results(
  { results, summary, radius, amenityLimit, note, onRetrySummary, onNewComparison },
  ref
) {
  const ranking = results.results;

  // The ranking is sorted by score, but everything else comes back in the
  // order the pins were placed: match each ranked name to its own numbers.
  const locations = useMemo(() => {
    const order = Array.isArray(results.givenOrder) ? results.givenOrder : [];
    const used = new Set();
    return ranking.map((entry, rank) => {
      let at = order.findIndex((name, i) => name === entry.index && !used.has(i));
      if (at === -1) at = rank;
      used.add(at);
      const areaClass = results.locationClass?.[at];
      return {
        name: entry.index,
        score: toNumber(entry.value),
        image: results.locationImageUrl?.[at],
        url: results.locationSeeMoreUrl?.[at],
        // the dataset marks most places "N/A"; the backend turns blanks into "NotAvbl"
        areaClass: areaClass && !/^(nan|n\/a|notavbl|none|null)$/i.test(String(areaClass).trim())
          ? String(areaClass)
          : null,
        airQuality: toNumber(results.airQuality?.[at]),
        traffic: toNumber(results.avgJamFactor?.[at]),
        rate: toNumber(results.realEstateRates?.[at]),
        values: Array.isArray(results.ammenitiesList?.[at]) ? results.ammenitiesList[at] : [],
      };
    });
  }, [results, ranking]);

  // The cards and their bars arrive one after another. Once that is over,
  // anything drawn again (a switched table, a re-flowed layout) skips the wait.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 2600);
    return () => clearTimeout(timer);
  }, []);

  const metric = (key) => locations.map((location) => ({ name: location.name, value: location[key] }));
  // cards come in after the ranking chips
  const after = locations.length + 2;

  return (
    <div id="resultContainer" className="ness-scroll" ref={ref}>
      <div id="resultsHeader">
        <p id="resultsHeading">Results</p>
        <div className="resultsHeader__actions">
          <ButtonLight size="md" text={"New comparison"} onClick={onNewComparison} />
          <ProfileButton />
        </div>
        {note && <p className="resultsNote">{note}</p>}
      </div>

      <p className="rankingHeading ness-rise" style={{ "--i": 1 }}>Rankings</p>
      <div id="rankingHolder">
        {locations.map(({ name, score, image, url, areaClass }, index) => {
          const Chip = url ? "a" : "div";
          return (
            <Chip
              className={`resultsChips ness-rise ${index === 0 ? "resultsChips--top" : ""}`}
              style={{ "--i": index + 2 }}
              key={`${name}-${index}`}
              {...(url
                ? { href: url, target: "_blank", rel: "noopener noreferrer", title: `Property rates in ${name}` }
                : {})}
            >
              <div className="rankingIndex" aria-hidden="true">{index + 1}</div>
              <div className="rankingImage">
                <img
                  src={image || fallbackThumbnail}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    if (!e.currentTarget.dataset.fallback) {
                      e.currentTarget.dataset.fallback = "1";
                      e.currentTarget.src = fallbackThumbnail;
                    }
                  }}
                />
              </div>
              <div className="rankingText">
                <div className={`rankingName ${areaClass ? "rankingName--oneLine" : ""}`}>
                  <span className="sr-only">Rank {index + 1}: </span>
                  {name}
                  {url && <ArrowUpRight className="rankingLink" size={16} strokeWidth={2.5} aria-hidden="true" />}
                </div>
                {areaClass && <div className="rankingClass">{areaClass}</div>}
              </div>
              <div className="rankingScore">
                <span className="sr-only">Score </span>
                <CountUp value={score} />
              </div>
            </Chip>
          );
        })}
      </div>

      <div id="plotGrid" className={settled ? "is-settled" : ""}>
        <ResultSummary summary={summary} onRetry={onRetrySummary} index={after} />

        <MetricCard
          title="Overall score"
          hint="Higher is better"
          rows={metric("score")}
          better="higher"
          format={(value) => value.toFixed(1)}
          index={after + 1}
        />
        <MetricCard
          title="Air quality"
          hint="AQI, lower is better"
          rows={metric("airQuality")}
          better="lower"
          format={(value) => String(Math.round(value))}
          index={after + 2}
        />
        <MetricCard
          title="Traffic"
          hint="Minutes lost per km at peak hours, lower is better"
          rows={metric("traffic")}
          better="lower"
          format={(value) => value.toFixed(2)}
          index={after + 3}
        />
        <MetricCard
          title="Real estate"
          hint="Rupees per sq. ft."
          rows={metric("rate")}
          format={(value) => rupees.format(value)}
          index={after + 4}
        />

        <AmenityTable
          names={Array.isArray(results.namesOfAmmenites) ? results.namesOfAmmenites : []}
          weights={Array.isArray(results.weights) ? results.weights : []}
          locations={locations}
          radius={radius}
          limit={amenityLimit}
          index={after + 5}
        />
      </div>
    </div>
  );
});

export default Results;
