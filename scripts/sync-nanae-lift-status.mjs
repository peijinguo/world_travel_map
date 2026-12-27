import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const officialUrl = "https://hakodate-nanae.jp/gelande/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/nanaeLiftStatus.js");

const liftNames = {
  ゴンドラ: "纜車 Gondola",
  "第１ペアリフト": "第 1 雙人吊椅",
  "第１ペアリフト(ナイター)": "第 1 雙人吊椅（夜滑）",
  "第１高速リフト": "第 1 高速吊椅",
};
const levelNames = { 初級: "初級", 中級: "中級", 上級: "高級" };
const statusNames = {
  lift: { "○": "運行中", "△": "部分運行", "×": "停止運行" },
  course: { "○": "開放", "△": "部分開放", "×": "關閉" },
};

const decodeHtml = (value) => value
  .replace(/<br\s*\/?>/gi, " ")
  .replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
  .replace(/\s+/g, " ")
  .trim();

function rowsBetween(html, startTitle, endTitle) {
  const start = html.indexOf(`>${startTitle}</th>`);
  if (start < 0) throw new Error(`找不到官網「${startTitle}」區塊`);
  const endIndex = endTitle ? html.indexOf(`>${endTitle}</th>`, start) : html.indexOf("</table>", start);
  const section = html.slice(start, endIndex < 0 ? undefined : endIndex);
  return [...section.matchAll(/<tr>\s*(<td[\s\S]*?)<\/tr>/g)].map((row) => (
    [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => decodeHtml(cell[1]))
  ));
}

function extractStatus(html) {
  const courses = rowsBetween(html, "コースオープン状況").map(([title, level, mark, note]) => {
    const [, id = "", name = title] = title.match(/^([A-Z])\s*(.+)$/) ?? [];
    return {
      id,
      officialName: name,
      level: levelNames[level] ?? level,
      officialStatus: mark,
      status: statusNames.course[mark] ?? mark,
      note,
    };
  });
  // E しらかば、G チャレンジ、H とどまつ 從纜車山頂站出發。
  const summitOpen = courses.some((course) => ["E", "G", "H"].includes(course.id) && course.officialStatus !== "×");
  const lifts = rowsBetween(html, "リフト運行状況", "コースオープン状況").map(([name, hours, mark, note]) => {
    // 備考提到「観光」不一定代表不能滑：雪季中的「観光ゴンドラ最終14:30」只是
    // 觀光客的末班時間。山頂下來的雪道都沒開（或官網寫明僅限觀光）才算只供觀光。
    const sightseeingOnly = mark === "○" && /観光/.test(note) && (!summitOpen || /のみ|限定|専用/.test(note));
    const lastSightseeing = note.match(/^観光ゴンドラ最終\s*(\d{1,2}:\d{2})$/);
    return {
      officialName: name,
      name: liftNames[name] ?? name,
      hours,
      officialStatus: mark,
      status: sightseeingOnly ? "觀光運行" : statusNames.lift[mark] ?? mark,
      note: sightseeingOnly ? "僅限觀光搭乘，不可攜帶雪具" : lastSightseeing ? `觀光搭乘末班 ${lastSightseeing[1]}` : note,
    };
  });
  if (lifts.length < 1) throw new Error("官網纜車資料為空");
  if (courses.length < 1) throw new Error("官網雪道資料為空");

  const update = html.match(/UPDATE:\s*(\d{4})\/(\d{2})\/(\d{2})\s*(\d{1,2}:\d{2})/);
  if (!update) throw new Error("找不到官網更新時間");
  // 「本日の営業」那張當天早上拍的實景照；拍攝時間取自檔名（YYYYMMDD_HHMMSS）。
  const photoUrl = html.match(/class="row2 photo"\s+style="background-image:url\(([^)'"]+)\)/)?.[1] ?? "";
  const shot = photoUrl.match(/\/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})\d{2}[^/]*$/);
  // 當天稍後換上的照片，檔名可能只是毫秒時間戳。
  const epoch = photoUrl.match(/\/(1\d{12})\.\w+$/);
  const jst = epoch ? new Date(Number(epoch[1]) + 9 * 60 * 60 * 1000).toISOString() : "";
  const takenAt = shot
    ? `${Number(shot[2])}/${Number(shot[3])} ${shot[4]}:${shot[5]}`
    : jst && `${Number(jst.slice(5, 7))}/${Number(jst.slice(8, 10))} ${jst.slice(11, 16)}`;
  return {
    sourceUrl: officialUrl,
    photo: photoUrl
      ? { url: photoUrl, takenAt }
      : null,
    updatedAt: `${update[1]}.${update[2]}.${update[3]} ${update[4]}`,
    lifts,
    courses,
  };
}

async function hasCachedData() {
  try {
    await access(outputPath);
    return true;
  } catch {
    return false;
  }
}

try {
  const response = await fetch(officialUrl, {
    headers: { "user-agent": "TravelMap-NanaeStatusSync/1.0" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);

  const status = extractStatus(await response.text());
  const source = `// 此檔案由 scripts/sync-nanae-lift-status.mjs 自動產生，請勿手動修改。\nexport const nanaeLiftStatus = ${JSON.stringify(status, null, 2)};\n`;
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, source, "utf8");
  console.log(`已從函館七飯官網同步 ${status.lifts.length} 條纜車、${status.courses.length} 條雪道（${status.updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`函館七飯官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
