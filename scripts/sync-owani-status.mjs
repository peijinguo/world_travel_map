import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 大鰐温泉スキー場官網沒有逐條纜車／雪道的即時狀態，只有每天早上 7:30 的
// 「お知らせ」（天候、氣溫、積雪與當天是否營業）。這裡取最新一則，推算全場
// 是營業還是休止，套用到官方雪道圖上的 3 條纜車與 9 條雪道。
const officialUrl = "https://www.owani-ski.com/news2_list";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/owaniStatus.js");

const lifts = [
  { id: 1, officialName: "国際ファミリーリフト", name: "國際 Family 吊椅", note: "864 m" },
  { id: 2, officialName: "第3ペアリフト", name: "第 3 雙人吊椅", note: "506 m" },
  { id: 3, officialName: "雨池ペアリフト", name: "雨池雙人吊椅", note: "557 m" },
];
const courses = [
  { id: 1, officialName: "ラビットコース", level: "初中級" },
  { id: 2, officialName: "雨池国際コース", level: "中高級" },
  { id: 3, officialName: "滝の沢ゲレンデ", level: "高級" },
  { id: 4, officialName: "神沢バーン", level: "超高級" },
  { id: 5, officialName: "前平バーン", level: "超高級" },
  { id: 6, officialName: "大谷バーン", level: "初級" },
  { id: 7, officialName: "ファミリーゲレンデ", level: "初級" },
  { id: 8, officialName: "パラダイスゲレンデ", level: "初級" },
  { id: 9, officialName: "雨池パノラマコース", level: "初級" },
];

const toHalfWidth = (text) => text
  .replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
  .replace(/　/g, " ")
  .replace(/[－−]/g, "-");

const decodeHtml = (value) => value
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
  .replace(/\s+/g, " ")
  .trim();

const weatherNames = [[/大雪/, "大雪"], [/小雪/, "小雪"], [/雪/, "下雪"], [/みぞれ/, "雨夾雪"], [/雨/, "下雨"], [/曇/, "陰天"], [/晴/, "晴天"]];
// 「…終了させて戴きます」 is an end-of-season reminder on open days; only the
// past tense (戴きました) means the season is over.
const closedPattern = /休止|延期|終了させて(?:戴|いただ)きました|開業準備|営業準備|完全貸切|休業/;

function extractStatus(html) {
  // Newest first: the first daily report (令和…現在) in the お知らせ list.
  const items = [...html.matchAll(/<span class="post-title">([\s\S]*?)<\/span>/g)]
    .map(([, text]) => decodeHtml(text));
  const report = items.find((text) => /令和/.test(text) && /天候|積雪/.test(toHalfWidth(text)));
  if (!report) throw new Error("找不到官網每日報告");
  const plain = toHalfWidth(report);
  const date = plain.match(/令和\s*(\d+)年\s*(\d{1,2})月\s*(\d{1,2})日/);
  if (!date) throw new Error("官網報告沒有日期");
  const year = 2018 + Number(date[1]);
  const time = plain.match(/AM\s*(\d{1,2}):(\d{2})/i);
  const weatherText = plain.match(/天候:\s*([^\s]+)/)?.[1] ?? "";
  const temperature = plain.match(/気温:?\s*(-?\d+)\s*℃/)?.[1];
  const snow = plain.match(/積雪:?\s*(\d+)\s*cm/i)?.[1];
  const open = !closedPattern.test(plain);
  const status = open ? "全場營業" : "全場休止";
  const reason = open ? "" : [
    [/雪不足/, "積雪不足，暫停營業"],
    [/延期/, "延後開幕"],
    [/終了/, "本季營業已結束"],
    [/開業準備|営業準備/, "開幕準備中"],
    [/貸切/, "比賽包場，不開放一般滑雪"],
  ].find(([pattern]) => pattern.test(plain))?.[1] ?? "今日休止";
  const weather = weatherNames.find(([pattern]) => pattern.test(weatherText))?.[1] ?? weatherText;
  const updatedAt = `${year}.${date[2].padStart(2, "0")}.${date[3].padStart(2, "0")}${time ? ` ${time[1]}:${time[2]}` : ""}`;
  const summary = [weather, temperature !== undefined && `${temperature}°C`, snow !== undefined && `積雪 ${snow} cm`].filter(Boolean).join(" · ");
  return {
    sourceUrl: "https://www.owani-ski.com/",
    updatedAt,
    open,
    reason,
    summary,
    report: report.replace(/^令和[^現]*現在\s*/, ""),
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
  const response = await fetch(officialUrl, {
    headers: { "user-agent": "TravelMap-OwaniStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  const status = extractStatus(await response.text());
  const source = `// 此檔案由 scripts/sync-owani-status.mjs 自動產生，請勿手動修改。\nexport const owaniStatus = ${JSON.stringify(status, null, 2)};\n`;
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從大鰐温泉スキー場官網同步每日報告（${status.updatedAt}，${status.open ? "營業" : "休止"}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`大鰐温泉スキー場官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
