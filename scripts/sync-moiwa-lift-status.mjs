import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const officialUrl = "https://sapporo-moiwa.jp/skiareainformation/#course-guide";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/moiwaLiftStatus.js");
const decodeHtml = (value) => value
  .replace(/<[^>]+>/g, " ")
  .replace(/&times;|&#215;|&#xd7;/gi, "×")
  .replace(/&cir;|&#9675;|&#x25cb;/gi, "○")
  .replace(/&nbsp;|&#160;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/\s+/g, " ")
  .trim();

const field = (item, className) => decodeHtml(item.match(new RegExp(`<p class="${className}">([\\s\\S]*?)</p>`))?.[1] ?? "");
const toStatus = (value, openLabel, closedLabel) => {
  const mark = value.match(/[○△×]/)?.[0] ?? "";
  const status = mark === "○" ? openLabel : mark === "△" ? "部分開放" : mark === "×" ? closedLabel : value;
  return { mark, status, officialStatus: value.replace(/^[○△×]\s*/, "") };
};

// 官網「運行状況/運行時間」與コース「status-table」兩個清單（2026-27 季改版後的結構）。
function extractStatus(rawHtml) {
  const html = rawHtml.replace(/<!--[\s\S]*?-->/g, "");
  const updated = html.match(/update-date">\s*(20\d{2})\.(\d{1,2})\.(\d{1,2})\.?\s*<\/span>[\s\S]*?update-time">\s*(\d{1,2}):(\d{2})/);
  if (!updated) throw new Error("找不到札幌藻岩山官網更新時間");

  const liftList = html.match(/運行状況\/運行時間<\/h3>\s*<ul>([\s\S]*?)<\/ul>/)?.[1] ?? "";
  const lifts = [...liftList.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, item]) => {
    const hours = field(item, "time");
    const note = field(item, "text-area");
    return {
      officialName: field(item, "left"),
      ...toStatus(field(item, "right"), "運行中", "停止運行"),
      hours: hours === "-" ? "" : hours,
      note: note === "-" ? "" : note,
    };
  });

  const courseList = html.match(/<div class="status-table">\s*<ul>([\s\S]*?)<\/ul>/)?.[1] ?? "";
  const courses = [...courseList.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, item]) => ({
    officialName: field(item, "left").replace(/^(\d+)\s+/, "$1"),
    ...toStatus(field(item, "right"), "開放", "關閉"),
  }));

  // 官網 course-guide 的動態地圖：底圖 + 每條雪道（open/close PNG）與纜車（運行中為 GIF 動畫）的同尺寸圖層。
  const layers = (device) => {
    const block = html.match(new RegExp(`<div class="course-status-item ${device}-only">([\\s\\S]*?)</div>`))?.[1] ?? "";
    return [...block.matchAll(/<img[^>]*src="(https:\/\/sapporo-moiwa\.jp\/[^"]+)"/g)].map(([, src]) => src);
  };
  const background = (device) => html.match(new RegExp(`<span class="${device}-only"><img[^>]*src="(https://sapporo-moiwa\\.jp/[^"]+)"`))?.[1] ?? "";
  const map = {
    pc: { background: background("pc"), layers: layers("pc") },
    sp: { background: background("sp"), layers: layers("sp") },
  };
  if (!map.pc.background || !map.sp.background || map.pc.layers.length < 1) throw new Error("找不到官網動態地圖圖層");

  if (lifts.length < 1) throw new Error("官網纜車資料為空");
  if (courses.length < 1) throw new Error("官網雪道資料為空");
  return {
    updatedAt: `${updated[1]}/${updated[2].padStart(2, "0")}/${updated[3].padStart(2, "0")} ${updated[4].padStart(2, "0")}:${updated[5]}`,
    sourceUrl: officialUrl,
    lifts,
    courses,
    map,
  };
}

async function hasCachedData() {
  try { await access(outputPath); return true; } catch { return false; }
}

try {
  const response = await fetch(officialUrl, {
    headers: { "user-agent": "TravelMap-MoiwaStatusSync/1.0" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  const status = extractStatus(await response.text());
  const source = `// 此檔案由 scripts/sync-moiwa-lift-status.mjs 自動產生，請勿手動修改。\nexport const moiwaLiftStatus = ${JSON.stringify(status, null, 2)};\n`;
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, source, "utf8");
  console.log(`已同步札幌藻岩山 ${status.lifts.length} 座纜車與 ${status.courses.length} 項雪道資料（${status.updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) console.warn(`札幌藻岩山纜車狀態同步失敗，沿用上次資料：${error.message}`);
  else throw error;
}
