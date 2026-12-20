import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 増毛町営 暑寒別岳スキー場沒有逐條纜車／雪道的即時狀態；官網說開幕、休止、
// 延期等消息都貼在增毛町官網首頁的「増毛町からのお知らせ」。這裡取最新一則
// 跟スキー場有關的公告，推算全場狀態，套用到 2 條吊椅與 6 條雪道。
const townUrl = "https://www.town.mashike.hokkaido.jp/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/mashikeStatus.js");

const lifts = [
  { id: 1, officialName: "第1リフト", name: "第 1 雙人吊椅", note: "857 m · 約 6 分" },
  { id: 2, officialName: "第2リフト", name: "第 2 雙人吊椅", note: "568 m · 約 4 分" },
];
const courses = [
  { id: 1, officialName: "シーガルコース", note: "1,000 m · 最大 24°" },
  { id: 2, officialName: "ジャイアントコース", note: "1,400 m · 最大 28°" },
  { id: 3, officialName: "ダイナミックコース", note: "1,200 m · 最大 30°" },
  { id: 4, officialName: "チャレンジコース", note: "1,100 m · 最大 30°" },
  { id: 5, officialName: "スノーボードコース", note: "480 m · 最大 20°" },
  { id: 6, officialName: "連絡コース", note: "700 m · 最大 25°" },
];

const toHalfWidth = (text) => text.replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));
const decodeHtml = (value) => value
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const jstToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "TravelMap-MashikeStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  return response.text();
}

async function extractStatus(html) {
  const notices = [...html.matchAll(/<span class="time-ago">(\d{4}-\d{2}-\d{2})<\/span>[\s\S]*?<a href="([^"]*newsroom[^"]*)">([^<]*)<\/a>/g)]
    .map(([, date, href, title]) => ({ date, url: new URL(href, townUrl).href, title: decodeHtml(title) }))
    .filter((notice) => /スキー場/.test(notice.title));
  const today = jstToday();
  const latest = notices[0];
  let status = "全場營業";
  let reason = "";
  if (!latest) {
    reason = "增毛町官網最近沒有滑雪場公告";
  } else if (/延期/.test(latest.title)) {
    status = "全場休止";
    reason = "延後開幕（積雪不足等），開幕日另行公告";
  } else if (/終了|クローズ/.test(latest.title)) {
    status = "全場休止";
    reason = "本季營業已結束";
  } else if (/中止|休業|休止/.test(latest.title)) {
    // A same-day cancellation (bad weather) only counts on that day.
    if (latest.date === today) {
      status = "全場休止";
      reason = "今日停止營業";
    }
  } else if (/オープン/.test(latest.title)) {
    const detail = toHalfWidth(await fetchText(latest.url));
    const opening = detail.match(/(\d{1,2})月(\d{1,2})日[^<]{0,6}?に?\s*(?:<[^>]+>\s*)*オープン/);
    if (opening) {
      const year = Number(latest.date.slice(0, 4)) + (Number(opening[1]) < Number(latest.date.slice(5, 7)) ? 1 : 0);
      const openDate = `${year}-${opening[1].padStart(2, "0")}-${opening[2].padStart(2, "0")}`;
      if (today < openDate) {
        status = "營業前";
        reason = `預定 ${Number(opening[1])}/${Number(opening[2])} 開幕`;
      }
    }
  }
  return {
    sourceUrl: "https://www.town.mashike.hokkaido.jp/tourism/place/ski/index.html",
    updatedAt: latest ? latest.date.replace(/-/g, ".") : today.replace(/-/g, "."),
    status,
    reason,
    notice: latest ?? null,
    lifts: lifts.map((lift) => ({ ...lift, status })),
    courses: courses.map((course) => ({ ...course, status })),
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
  const status = await extractStatus(await fetchText(townUrl));
  const source = `// 此檔案由 scripts/sync-mashike-status.mjs 自動產生，請勿手動修改。\nexport const mashikeStatus = ${JSON.stringify(status, null, 2)};\n`;
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從增毛町官網同步暑寒別岳スキー場狀態（${status.status}${status.reason ? `：${status.reason}` : ""}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`增毛町官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
