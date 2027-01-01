import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ぴっぷスキー場官網首頁：コース運営状況與リフト運行状況。
const officialUrl = "https://pippu.ski/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/pippuStatus.js");

const headers = { "user-agent": "TravelMap-PippuStatusSync/1.0" };
const liftNames = {
  第2リフトA: "第 2 吊椅 A",
  第2リフトB: "第 2 吊椅 B",
  ロープリフト: "拉繩吊椅",
  第6リフト: "第 6 吊椅",
};
const liftStatusNames = { 運行中: "運行中", 運休中: "停止運行", 一時運休: "暫停運行", 運行予定: "運行予定" };
const courseStatusNames = { オープン: "開放", 一部オープン: "部分開放", クローズ: "關閉" };
const levelNames = { 初級: "初級", 中級: "中級", 上級: "高級" };

const noteNames = [
  [/積雪不足により閉鎖中/, "積雪不足關閉"],
  [/^(\d{1,2})\/(\d{1,2})オープン$/, "$1/$2 開放"],
  [/^(\d{1,2})\/(\d{1,2})のみ運行$/, "僅 $1/$2 運行"],
  [/(\d{1,2})時(\d{2})分まで/, "運行至 $1:$2"],
  [/(\d{1,2})時まで/, "運行至 $1:00"],
  [/ナイター/, "夜滑"],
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

const field = (html, className) => decodeHtml(html.match(new RegExp(`class="${className}[^"]*"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? "");
const listItems = (html, listClass) => {
  const list = html.match(new RegExp(`<ul class="operationList ${listClass}"[^>]*>([\\s\\S]*?)</ul>`))?.[1] ?? "";
  return [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(([, item]) => item);
};

function extractStatus(html) {
  const courses = listItems(html, "courseList").map((item) => {
    const info = item.match(/<span class="info">([\s\S]*?)<\/span>\s*<span class="status/)?.[1] ?? "";
    const nameHtml = info.split('<span class="note"')[0];
    const level = decodeHtml(nameHtml.match(/<span class="speech">([\s\S]*?)<\/span>/)?.[1] ?? "").replace(/[()（）]/g, "");
    const officialStatus = field(item, "status");
    return {
      id: Number(field(item, "no")) || "",
      officialName: decodeHtml(nameHtml.replace(/<span class="speech">[\s\S]*?<\/span>/, "")),
      level: levelNames[level] ?? level,
      officialStatus,
      status: courseStatusNames[officialStatus] ?? officialStatus,
      note: translateNote(field(item, "note")),
    };
  });

  const lifts = listItems(html, "liftList").map((item) => {
    const officialName = field(item, "name");
    const officialStatus = field(item, "status");
    return {
      id: field(item, "no"),
      officialName,
      name: liftNames[officialName] ?? officialName,
      officialStatus,
      status: liftStatusNames[officialStatus] ?? officialStatus,
      note: translateNote(field(item, "note")),
    };
  });

  if (lifts.length < 1) throw new Error("官網纜車資料為空");
  if (courses.length < 1) throw new Error("官網雪道資料為空");
  const updated = html.match(/class="course-updated"[\s\S]*?>(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}:\d{2})</);
  if (!updated) throw new Error("找不到官網更新時間");
  const [, year, month, day, time] = updated;
  return { sourceUrl: officialUrl, updatedAt: `${year}.${month.padStart(2, "0")}.${day.padStart(2, "0")} ${time}`, lifts, courses };
}

// 首頁 Information 的營業相關公告（年末年始、夜滑優惠券、休止等）。官網撤下或過期就不再列出。
const noticeWanted = /営業|ナイター|クーポン|年末年始|運休|休止|料金|割引|無料/;
const noticeSkipped = /募集|登録|カメラ/;

// 公告提到的最後一天（如「1/1～3」「1月2日」）；沒寫日期就保留 14 天。
function lastDay(words, published) {
  const [year, month] = published.split("-").map(Number);
  const days = [];
  const add = (m, d) => days.push(new Date(Date.UTC(m < month - 6 ? year + 1 : year, m - 1, d)).toISOString().slice(0, 10));
  for (const [, m, d] of words.matchAll(/(\d{1,2})月(\d{1,2})日/g)) add(Number(m), Number(d));
  for (const [, m, d, endMonth, endDay] of words.matchAll(/(\d{1,2})\/(\d{1,2})(?:\s*[～〜~－-]\s*(?:(\d{1,2})\/)?(\d{1,2}))?/g)) {
    add(Number(m), Number(d));
    if (endDay) add(Number(endMonth ?? m), Number(endDay));
  }
  return days.sort().at(-1) ?? new Date(Date.parse(published) + 14 * 86400000).toISOString().slice(0, 10);
}

async function extractAnnouncements(html) {
  const list = html.match(/<ul class="entrys">([\s\S]*?)<\/ul>/)?.[1];
  if (!list) throw new Error("找不到官網公告列表");
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const found = [];
  for (const [, url, published, title] of list.matchAll(/<a href="([^"]+)"[\s\S]*?<time datetime="(\d{4}-\d\d-\d\d)[^"]*">[\s\S]*?<p class="title">([\s\S]*?)<\/p>/g)) {
    const name = decodeHtml(title);
    if (!noticeWanted.test(name) || noticeSkipped.test(name)) continue;
    if (Date.parse(today) - Date.parse(published) > 60 * 86400000) continue;
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`公告回應 HTTP ${response.status}`);
    const article = (await response.text()).match(/<div class="entryContent[^"]*">([\s\S]*?)<footer/)?.[1];
    if (article === undefined) throw new Error("找不到公告內文");
    const lines = article.split(/<\/p>|<br\s*\/?>|<\/li>|<\/h\d>|<\/tr>/).map(decodeHtml).filter(Boolean);
    const until = lastDay(`${name} ${lines.join(" ")}`, published);
    if (until < today) continue;
    found.push({ date: published.replace(/-/g, "."), title: name, url, until, lines: lines.slice(0, 8) });
  }
  return found;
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
  const response = await fetch(officialUrl, { headers, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  const html = await response.text();
  const status = extractStatus(html);
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  try {
    status.announcements = await extractAnnouncements(html);
  } catch (error) {
    // 公告讀不到時沿用上次的，不影響雪道與纜車。
    console.warn(`ぴっぷ公告讀取失敗：${error.message}`);
    status.announcements = JSON.parse(previous.match(/= (\{[\s\S]*\});/)?.[1] ?? "{}").announcements ?? [];
  }
  const source = `// 此檔案由 scripts/sync-pippu-status.mjs 自動產生，請勿手動修改。\nexport const pippuStatus = ${JSON.stringify(status, null, 2)};\n`;
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從ぴっぷスキー場官網同步 ${status.lifts.length} 條纜車、${status.courses.length} 條雪道（${status.updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`ぴっぷスキー場官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
