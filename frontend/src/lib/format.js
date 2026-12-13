const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const dayMonth = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });
const monthYear = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" });

export const metres = new Intl.NumberFormat("en-IN");

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "Today, 4:15 pm", "Yesterday, 9:02 am", "12 Dec, 4:15 pm" or "12 Dec 2025, 4:15 pm". */
export function formatWhen(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  let day;
  if (daysAgo === 0) day = "Today";
  else if (daysAgo === 1) day = "Yesterday";
  else if (date.getFullYear() === now.getFullYear()) day = dayMonth.format(date);
  else day = dayMonthYear.format(date);
  return `${day}, ${time.format(date)}`;
}

/** "March 2024", or "" when the date cannot be read. */
export function formatMonth(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : monthYear.format(date);
}
