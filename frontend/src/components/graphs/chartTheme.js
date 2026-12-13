// One look for every chart, taken from the app's palette.
// (Canvas can't read CSS variables, so the values are repeated here.)
import Chart from 'chart.js/auto';

export const INK = '#272323';         // --ness-ink
export const TEXT_MUTED = '#645959';  // --ness-text-muted
export const GRID = 'rgba(39, 35, 35, 0.1)';
export const ACCENT = '#3A3FC0';      // --ness-accent: the top-ranked location
export const NEUTRAL = '#756767';     // --ness-ink-3: every other location
export const CARD_SURFACE = '#DAD8D8'; // middle of the plot cards' gradient

// The location colours live outside this file so screens that only need a
// colour don't pull the whole chart library in with it.
export { LOCATION_COLORS, locationColor } from '@/lib/locationColors';

Chart.defaults.font.family = '"SF-Pro", system-ui, -apple-system, "Segoe UI", sans-serif';
Chart.defaults.font.size = 12;
Chart.defaults.color = TEXT_MUTED;
Chart.defaults.borderColor = GRID;
Chart.defaults.responsive = true;
Chart.defaults.maintainAspectRatio = false;
Chart.defaults.animation.duration = 800;
Chart.defaults.animation.easing = 'easeOutQuart';

Chart.defaults.plugins.legend.labels.color = INK;
Chart.defaults.plugins.legend.labels.usePointStyle = true;
Chart.defaults.plugins.legend.labels.pointStyle = 'circle';
Chart.defaults.plugins.legend.labels.boxWidth = 8;
Chart.defaults.plugins.legend.labels.boxHeight = 8;
Chart.defaults.plugins.legend.labels.padding = 16;

Chart.defaults.plugins.tooltip.backgroundColor = INK;
Chart.defaults.plugins.tooltip.titleColor = '#f5f5f5';
Chart.defaults.plugins.tooltip.bodyColor = '#f5f5f5';
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.plugins.tooltip.cornerRadius = 8;
Chart.defaults.plugins.tooltip.boxPadding = 4;
Chart.defaults.plugins.tooltip.usePointStyle = true;

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Fits a category name beside horizontal bars. Chart.js gives a side axis at
 * most half the chart's width and simply cuts off anything longer, so on a
 * narrow card the name is wrapped onto two lines (or, with maxLines 1, kept
 * on one) and trimmed with an ellipsis if it still doesn't fit.
 *   reserved: px kept free on the right of the chart (value labels)
 */
export function fitAxisLabel(label, chartWidth, { reserved = 0, charWidth = 7.4, maxLines = 2 } = {}) {
  const text = String(label ?? '');
  const room = (chartWidth - reserved) / 2 - 16;
  const max = Math.max(7, Math.floor(room / charWidth));
  if (text.length <= max) return text;

  const clip = (line) => (line.length > max ? line.slice(0, max - 1).trimEnd() + '…' : line);
  if (maxLines < 2) return clip(text);

  const lines = [];
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + word).length <= max) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  if (lines.length > 2) lines.splice(1, lines.length - 1, lines.slice(1).join(' '));
  return lines.map(clip);
}

export { Chart };
