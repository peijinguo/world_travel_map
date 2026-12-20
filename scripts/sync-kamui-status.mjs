import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// カムイスキーリンクス「本日のゲレンデ」：リフト運行状況與コース開放状況。
const officialUrl = "https://www.kamui-skilinks.com/today/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/kamuiStatus.js");

const liftNames = {
  カムイゴンドラ: "Kamui 纜車 Gondola",
  第1リフト: "第 1 吊椅",
  第2リフト: "第 2 吊椅",
  第3リフト: "第 3 吊椅",
  第4リフト: "第 4 吊椅",
  第5リフト: "第 5 吊椅",
};
const liftStatusNames = { 運行中: "運行中", 一時見合わせ: "暫停運行", 運休: "停止運行", 運行予定: "運行予定" };
const courseStatusNames = { OPEN: "開放", 一部OPEN: "部分開放", CLOSED: "關閉" };
const levelNames = { beginner: "初級", intermediate: "中級", advanced: "高級" };

const noteNames = [
  [/^雪不足$/, "積雪不足"],
  [/整備は行っておりますが雪が少ない箇所もございます/, "已整備，但部分區段雪量較少"],
  [/^一部研修会使用$/, "部分區段供研習使用"],
  [/上り運行時刻は(\d{1,2}:\d{2})まで/, "上行末班 $1"],
];
const translateNote = (note) => noteNames.reduce((text, [pattern, zh]) => text.replace(pattern, zh), note);

const decodeHtml = (value) => value
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
  .replace(/\s+/g, " ")
  .trim();

const field = (html, className) => decodeHtml(html.match(new RegExp(`class="${className}"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? "");

function extractStatus(html) {
  const lifts = [...html.matchAll(/<li class="today-page__lift-item">([\s\S]*?)<\/li>/g)].map(([, item]) => {
    const officialName = field(item, "today-page__lift-name");
    const statusHtml = item.match(/today-page__lift-status[^"]*"[^>]*>([\s\S]*)$/)?.[1] ?? "";
    const officialStatus = decodeHtml(statusHtml.split(/<span class="today-page__lift-(?:hours|note-text)"/)[0]);
    return {
      officialName,
      name: liftNames[officialName] ?? officialName,
      hours: field(item, "today-page__lift-hours").replace(/^運行時間：\s*/, ""),
      officialStatus,
      status: liftStatusNames[officialStatus] ?? officialStatus,
      note: translateNote(field(item, "today-page__lift-note-text")),
    };
  });

  const courses = [...html.matchAll(/<li class="today-page__course-item">([\s\S]*?)<\/li>/g)].map(([, item]) => {
    const statusHtml = item.match(/today-page__course-status[^"]*"[^>]*>([\s\S]*)$/)?.[1] ?? "";
    const officialStatus = decodeHtml(statusHtml.split('<span class="today-page__course-extras"')[0]);
    const level = item.match(/today-page__course-number--(\w+)/)?.[1];
    return {
      id: Number(field(item, `today-page__course-number today-page__course-number--${level}`)) || "",
      officialName: field(item, "today-page__course-name"),
      level: [levelNames[level] ?? "", field(item, "today-page__course-name-en")].filter(Boolean).join(" · "),
      officialStatus,
      status: courseStatusNames[officialStatus] ?? officialStatus,
      note: translateNote(field(item, "today-page__course-note")),
    };
  });

  if (lifts.length < 1) throw new Error("官網纜車資料為空");
  if (courses.length < 1) throw new Error("官網雪道資料為空");
  const updated = html.match(/today-page__mountain-stamp[^>]*>\s*(\d{4}\.\d{2}\.\d{2}\s+\d{1,2}:\d{2})/)?.[1];
  if (!updated) throw new Error("找不到官網更新時間");
  return { sourceUrl: officialUrl, updatedAt: updated, lifts, courses };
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
    headers: { "user-agent": "TravelMap-KamuiStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  const status = extractStatus(await response.text());
  const source = `// 此檔案由 scripts/sync-kamui-status.mjs 自動產生，請勿手動修改。\nexport const kamuiStatus = ${JSON.stringify(status, null, 2)};\n`;
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從カムイスキーリンクス官網同步 ${status.lifts.length} 條纜車、${status.courses.length} 條雪道（${status.updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`カムイスキーリンクス官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
