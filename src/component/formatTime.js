// Official pages write 「2027/01/01 17:08」, 「2027-01-01 17:15」, 「1/1 8:48」…
export function formatTime(value) {
  const found = /^\s*(?:(\d{4})[./-])?(\d{1,2})[./-](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?\s*$/.exec(value ?? "");
  if (!found) return value;
  const [, year, month, day, hour, minute] = found;
  const pad = (text) => String(text).padStart(2, "0");
  // A page that leaves the year out means the latest such date.
  const now = new Date(Date.now() + 9 * 3600000);
  const guessed = now.getUTCFullYear() - (Number(month) > now.getUTCMonth() + 2 ? 1 : 0);
  return `${year ?? guessed}.${pad(month)}.${pad(day)}${hour ? ` ${pad(hour)}:${minute}` : ""}`;
}

