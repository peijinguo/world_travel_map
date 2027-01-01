import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 函館市臼尻スキー場（指定管理者 株式会社セントラル）沒有逐條ロープ塔的即時狀態；
// 官網只在「臼尻スキーからのお知らせ」貼一則開放、延期、休止、本季結束的公告，
// 當天能不能滑要問 LINE 官方帳號或打電話。這裡取那則公告推算全場狀態，套用到
// 2 條ロープ塔。
const pageUrl = "https://minamikayabe-sks.com/usujiriskiarea";
const pageApiUrl = "https://minamikayabe-sks.com/wp-json/wp/v2/pages/99?_fields=modified";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/usujiriStatus.js");

const lifts = [
  { id: 1, officialName: "第1リフト（ロープ塔）", name: "第 1 拖繩（Rope tow）", note: "170 m · 單板只能用這條" },
  { id: 2, officialName: "第2リフト（ロープ塔）", name: "第 2 拖繩（Rope tow）", note: "206 m · 僅限雙板" },
];

const toHalfWidth = (text) => text.replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));
const decodeHtml = (value) => value
  .replace(/<br\s*\/?>/gi, "\n")
  .replace(/<\/p>/gi, "\n")
  .replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/[ \t\u3000\ufeff]+/g, " ")
  .split("\n").map((line) => line.trim()).filter(Boolean).join("\n");

const jstNow = () => new Date(Date.now() + 9 * 3600000);

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "TravelMap-UsujiriStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  return response.text();
}

// A date written in the notice (e.g. 3月9日) counts as this season's only when
// it is not later than today in the same Jan–Mar stretch; otherwise the notice
// is left over from last season.
const isThisSeason = (month, day, now) => {
  const todayMonth = now.getUTCMonth() + 1;
  const todayDay = now.getUTCDate();
  if (todayMonth > 4 && todayMonth < 12) return false;
  if (month >= 12) return todayMonth === 12 ? day <= todayDay : true;
  if (todayMonth === 12) return false;
  return month < todayMonth || (month === todayMonth && day <= todayDay);
};

function extractStatus(html) {
  const block = html.match(/<div id='place_info'>\s*<div id='place_info_title'>[^<]*<\/div>([\s\S]*?)<\/div>/)?.[1];
  if (!block) throw new Error("找不到「臼尻スキーからのお知らせ」");
  const text = toHalfWidth(decodeHtml(block))
    .split("\n")
    .filter((line) => !/ご愛顧いただき|誠にありがとう|努めて参ります/.test(line))
    .join("\n");
  const now = jstNow();
  const firstDate = text.match(/(\d{1,2})月(\d{1,2})日/);
  const dated = firstDate && isThisSeason(Number(firstDate[1]), Number(firstDate[2]), now);
  let status = "請洽官方";
  let reason = "官網公告沒有寫今天是否開放，請洽官方";
  if (/供用終了|営業終了|終了となりました|シーズン.{0,4}終了/.test(text)) {
    if (dated) {
      status = "全場休止";
      reason = "本季營業已結束";
    } else {
      status = "營業前";
      reason = "例年 1 月中旬以後開幕；官網仍是上一季的結束公告";
    }
  } else if (/延期|未定|雪不足|積雪不足/.test(text) && !/オープンしました|開放しています/.test(text)) {
    status = "全場休止";
    reason = "延後開幕或積雪不足暫停開放";
  } else if (/中止|休止|休業|閉鎖/.test(text)) {
    status = "全場休止";
    reason = "官網公告暫停開放";
  } else if (/オープン|開放|開場|営業/.test(text)) {
    if (firstDate && !dated && /予定|から|より/.test(text)) {
      status = "營業前";
      reason = `預定 ${Number(firstDate[1])}/${Number(firstDate[2])} 開幕`;
    } else {
      status = "全場營業";
      reason = "官網公告已開放（當天開放與否仍依雪況）";
    }
  }
  return {
    sourceUrl: pageUrl,
    checkedAt: now.toISOString().slice(0, 16).replace("T", " "),
    status,
    reason,
    notice: text,
    lifts: lifts.map((lift) => ({ ...lift, status })),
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
  const status = extractStatus(await fetchText(pageUrl));
  // When the official page itself was last edited, so an old notice shows as old.
  status.pageModifiedAt = await fetchText(pageApiUrl)
    .then((json) => JSON.parse(json).modified.slice(0, 10).replaceAll("-", "/"))
    .catch(() => null);
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  // Nothing but the check time changed: still rewrite once an hour so the
  // page's 「最後檢查」 does not look stuck, without a commit every 15 minutes.
  const withoutTime = (source) => source.replace(/"checkedAt": "[^"]*",?\n/, "");
  const source = `// 此檔案由 scripts/sync-usujiri-status.mjs 自動產生，請勿手動修改。\nexport const usujiriStatus = ${JSON.stringify(status, null, 2)};\n`;
  const checked = previous.match(/"checkedAt": "([\d-]+) ([\d:]+)"/);
  const recentlyChecked = checked
    && Date.now() - Date.parse(`${checked[1]}T${checked[2]}:00+09:00`) < 55 * 60 * 1000;
  if (withoutTime(previous) !== withoutTime(source) || !recentlyChecked) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從官網同步臼尻スキー場狀態（${status.status}：${status.reason}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`臼尻スキー場官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
