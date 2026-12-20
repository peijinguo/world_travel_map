import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// キャンモアスキービレッジ：
// - 雪道狀況取自官網首頁「Conditions コース状況」（人工更新，附「YYYY.MM.DD HH:mm更新」）。
// - 官網沒有逐條纜車的運行狀態，纜車資訊改用 WordPress API 的「リフト情報」「営業情報」公告。
const officialUrl = "https://www.canmore-ski.jp/";
const apiUrl = "https://www.canmore-ski.jp/wp-json/wp/v2/posts?categories=20,3&per_page=10&_fields=date,title,link,excerpt";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/canmoreStatus.js");

// 雪道難度與長度取自官網ゲレンデガイド（https://www.canmore-ski.jp/guide/）。
const courseInfo = {
  ラビットコース: [1, "初級 · 700 m"],
  メイプルコース: [2, "中級 · 1,280 m"],
  ロッキーコース: [3, "中級 · 1,570 m"],
  カリブーコース: [4, "中級 · 280 m · 未壓雪"],
  マーモットコース: [5, "中級 · 1,200 m"],
  バッファローコース: [6, "中級 · 310 m · 未壓雪"],
  キャニオンコース: [7, "上級 · 240 m · 未壓雪"],
  デスバレーコース: [8, "超上級 · 103 m · 未壓雪"],
};
const conditionNames = { 滑走可: "開放", 整備中: "整備中", 滑走不可: "關閉", クローズ: "關閉" };

const decodeHtml = (value) => value
  .replace(/<br\s*\/?>/gi, " ")
  .replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&#8230;/g, "…")
  .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
  .replace(/\s+/g, " ")
  .trim();

const headers = { "user-agent": "TravelMap-CanmoreStatusSync/1.0" };
async function fetchText(url) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}（${url}）`);
  return response.text();
}

function extractCourses(html) {
  const start = html.indexOf("Conditions<br");
  if (start < 0) throw new Error("找不到官網 Conditions 區塊");
  const end = html.slice(start).search(/\d{4}\.\d{1,2}\.\d{1,2}\s*\d{1,2}:\d{2}\s*(?:更新|&#26356;&#26032;)/);
  if (end < 0) throw new Error("找不到官網更新時間");
  const section = html.slice(start, start + end + 400);
  const texts = [...section.matchAll(/elementor-widget-text-editor[^>]*>([\s\S]*?)<\/div>/g)].map((match) => decodeHtml(match[1]));

  const courses = texts
    .map((text) => text.match(/^(.+?コース)\s*[:：]\s*([◯○〇✕×△])?\s*(.*)$/))
    .filter(Boolean)
    .map(([, name, mark = "", label]) => {
      const [id, level] = courseInfo[name] ?? ["", ""];
      const status = /[◯○〇]/.test(mark) ? "開放" : /△/.test(mark) ? "部分開放" : conditionNames[label] ?? (label || "關閉");
      return { id, officialName: name, level, officialStatus: `${mark}${label}`, status, note: "" };
    });
  if (courses.length < 1) throw new Error("官網雪道資料為空");

  const updated = texts.join(" ").match(/(\d{4})\.(\d{1,2})\.(\d{1,2})\s*(\d{1,2}:\d{2})\s*更新/);
  if (!updated) throw new Error("找不到官網更新時間");
  const notes = texts.filter((text) => !/コース\s*[:：]|更新$|^Conditions/.test(text) && text.length < 80);
  return {
    updatedAt: `${updated[1]}.${updated[2].padStart(2, "0")}.${updated[3].padStart(2, "0")} ${updated[4]}`,
    notes,
    courses,
  };
}

async function fetchNotices() {
  const posts = JSON.parse(await fetchText(apiUrl));
  // 只留最近 60 天的公告，避免顯示上一季的舊消息。
  const since = Date.now() - 60 * 24 * 60 * 60 * 1000;
  return posts.filter((post) => Date.parse(`${post.date}+09:00`) >= since).slice(0, 5).map((post) => ({
    date: post.date.slice(0, 10).replace(/-/g, "."),
    title: decodeHtml(post.title.rendered),
    summary: decodeHtml(post.excerpt.rendered).slice(0, 90),
    url: post.link,
  }));
}

// 官網沒有逐條纜車的運行狀態，改由開放雪道推算（依官方雪道圖：ラビットコース沿 2 人乗りリフト，
// 其他雪道都從 4 人乗りリフト山頂出發），再以今天的纜車公告（運行中止／停止）覆蓋。
const lifts = [
  { officialName: "4人乗りリフト（クワッド）", name: "4 人座吊椅", keyword: /クワッド|4人乗り|４人乗り/, courses: ["メイプルコース", "ロッキーコース", "カリブーコース", "マーモットコース", "バッファローコース", "キャニオンコース", "デスバレーコース"] },
  { officialName: "2人乗りリフト（ペア）", name: "2 人座吊椅", keyword: /ペア|2人乗り|２人乗り/, courses: ["ラビットコース"] },
];

function inferLifts(courses, notices) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date()).replace(/-/g, ".");
  return lifts.map((lift) => {
    const openCourses = courses.filter((course) => lift.courses.includes(course.officialName) && course.status === "開放");
    const stopNotice = notices.find((notice) => notice.date === today && lift.keyword.test(notice.title) && /中止|停止|運休/.test(notice.title));
    const status = stopNotice ? "停止運行" : openCourses.length > 0 ? "運行中" : "停止運行";
    const note = stopNotice
      ? `官方公告：${stopNotice.title}`
      : openCourses.length > 0
        ? `依開放雪道推算（${openCourses.map((course) => course.officialName).join("、")}）`
        : "依開放雪道推算（相關雪道未開放）";
    return { officialName: lift.officialName, name: lift.name, hours: "", officialStatus: "", status, note };
  });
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
  const { updatedAt, notes, courses } = extractCourses(await fetchText(officialUrl));
  const notices = await fetchNotices();
  const status = { sourceUrl: officialUrl, updatedAt, notes, lifts: inferLifts(courses, notices), courses, notices };
  const source = `// 此檔案由 scripts/sync-canmore-status.mjs 自動產生，請勿手動修改。\nexport const canmoreStatus = ${JSON.stringify(status, null, 2)};\n`;
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從キャンモア官網同步 ${courses.length} 條雪道、${notices.length} 則公告（${updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`キャンモア官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
