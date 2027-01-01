// The 「官方更新」 and 「最後檢查」 lines of a status card: one date format
// (2026.12.30 08:30) and two columns, so labels and times line up.
import { formatTime } from "./formatTime";

export default function SourceTimes({ rows }) {
  const shown = rows.filter(([, time]) => time);
  if (!shown.length) return null;
  return (
    <span className="source-times">
      {shown.map(([label, time]) => (
        <span key={label}>
          <span>{label}</span>
          <span>{formatTime(time)}（日本時間）</span>
        </span>
      ))}
    </span>
  );
}
