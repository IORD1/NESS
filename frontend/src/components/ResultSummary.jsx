import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, RefreshCw, Sparkles } from 'lucide-react';
import PlotCard from './PlotCard';
import MarkDownView from './MarkDownView.jsx';
import { Button } from './ui/button';

// A summary taller than `height` + `slack` is folded down to `height`, with
// a "Read more" under it. The slack keeps it from hiding just a few lines.
// One narrow column (a phone) runs longer for the same words, so it gets
// more room: an answer of the length that was asked for should never fold.
const FOLD_WIDE = { height: 216, slack: 72 };
const FOLD_NARROW = { height: 300, slack: 220 };
const NARROW_BELOW = 600;

/**
 * The AI's explanation of the ranking.
 *   summary: { status: "idle" | "loading" | "done" | "error", text }
 */
const ResultSummary = ({ summary, onRetry, index = 0 }) => {
  const cardRef = useRef(null);
  const textRef = useRef(null);
  const [text, setText] = useState({ width: 0, height: 0 });
  const [expanded, setExpanded] = useState(false);

  const done = summary.status === 'done';

  // The text re-wraps when the results column changes width, so keep measuring.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!done || !el) return undefined;
    const measure = () => setText({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [done, summary.text]);

  useEffect(() => {
    setExpanded(false);
  }, [summary.text]);

  const fold = text.width < NARROW_BELOW ? FOLD_NARROW : FOLD_WIDE;
  const foldable = done && text.height > fold.height + fold.slack;
  const folded = foldable && !expanded;

  function toggle() {
    if (expanded) {
      // folding it away from far down the text: bring the card's top back
      const card = cardRef.current;
      const scroller = card?.closest('#resultContainer');
      if (card && scroller && card.getBoundingClientRect().top < scroller.getBoundingClientRect().top) {
        card.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    }
    setExpanded((value) => !value);
  }

  return (
    <PlotCard
      ref={cardRef}
      title={<><Sparkles size={18} strokeWidth={2.4} aria-hidden="true" /> Why this ranking</>}
      span="full"
      index={index}
      className="summaryCard"
    >
      <div id="promptResults" aria-live="polite">
        {summary.status === 'loading' && (
          <div className="summarySkeleton" role="status" aria-label="Writing the summary">
            <span /><span /><span /><span />
          </div>
        )}

        {done && (
          <>
            <div
              className={`summaryFold ${folded ? 'is-folded' : ''}`}
              style={foldable ? { maxHeight: folded ? fold.height : text.height } : undefined}
            >
              <div ref={textRef} className="summaryText">
                <MarkDownView markdownText={summary.text} />
              </div>
            </div>
            <div className="summaryFoot">
              {foldable && (
                <button type="button" className="summaryMore" aria-expanded={expanded} onClick={toggle}>
                  {expanded ? 'Show less' : 'Read more'}
                  <ChevronDown size={16} strokeWidth={2.6} aria-hidden="true" />
                </button>
              )}
              <p className="summaryNote">Written by AI from the numbers on this page. It can get details wrong.</p>
            </div>
          </>
        )}

        {summary.status === 'error' && (
          <div className="summaryError">
            <p className="ness-sub">The summary couldn&apos;t be generated right now.</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
          </div>
        )}
      </div>
    </PlotCard>
  );
};

export default ResultSummary;
