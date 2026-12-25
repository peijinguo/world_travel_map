// The resort's own course list (princehotels.co.jp, 2026-27): [name, level,
// length m, steepest °, average °]. Whether a run is open changes daily, so it
// is left to the official page.
const zones = [
  ["富良野 ZONE", [
    ["D1", "初級", 795, 26, 12], ["D2", "初級", 510, 23, 10], ["B1", "初級", 1410, 25, 12], ["B2", "初級", 660, 18, 10],
    ["C1", "初級", 700, 19, 10], ["E2", "中級", 620, 31, 17], ["D3", "中級", 530, 22, 13], ["A2", "中級", 1750, 22, 12],
    ["A1", "中級", 850, 21, 14], ["C2", "中級", 570, 20, 11], ["H1", "中級", 1500, 25, 11], ["E1", "上級", 430, 25, 18],
    ["A4", "上級", 500, 29, 17], ["A3", "上級", 1770, 30, 15],
  ]],
  ["北の峰 ZONE", [
    ["G1", "初級", 1080, 28, 12], ["F1", "初級", 1900, 17, 10], ["F4", "初級", 890, 18, 7], ["F5", "初級", 1020, 18, 10],
    ["F6", "初級", 1170, 19, 9], ["F7", "初級", 690, 18, 10], ["G2", "中級", 410, 25, 18], ["F2", "中級", 880, 23, 13],
    ["K1", "中級", 1320, 29, 12], ["G3", "中級", 660, 26, 18], ["K2", "上級", 280, 34, 27], ["K4", "上級", 360, 25, 13],
    ["K3", "上級", 340, 27, 23], ["プレミアムゾーン", "上級", 830, 34, 23],
  ]],
];
const colors = { 初級: "#1f9d55", 中級: "#1d5fc4", 上級: "#14181d" };

export default function FuranoCourseTable({ tables = zones, levelColors = colors }) {
  return (
    <div className="furano-course-table">
      {tables.map(([zone, runs]) => (
        <table key={zone}>
          <caption>{zone}</caption>
          <thead><tr><th>雪道</th><th>難度</th><th>最大</th><th>平均</th><th>距離</th></tr></thead>
          <tbody>
            {runs.map(([name, level, length, maximum, average]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td><span style={{ background: levelColors[level] }}>{level}</span></td>
                <td>{maximum}°</td>
                <td>{average}°</td>
                <td>{length.toLocaleString()} m</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}
