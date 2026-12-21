import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 大雪山層雲峡・黒岳ロープウェイ「本日の運行状況」：ロープウェイ與リフト。
const officialUrl = "https://www.rinyu.co.jp/kurodake/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/kurodakeStatus.js");

const liftNames = { ロープウェイ: "黑岳纜車 Ropeway", リフト: "黑岳吊椅 Lift" };
const officialLiftNames = { ロープウェイ: "黒岳ロープウェイ（山麓 ⇄ 5 合目）", リフト: "黒岳リフト（5 合目 ⇄ 7 合目）" };

const decode = (value) => value
  .replace(/<br\s*\/?>/gi, "\n")
  .replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);

function liftStatus(lines) {
  const text = lines.join(" ");
  if (/運休|CLOSED|停止|中止/.test(text)) return "停止運行";
  if (/見合わせ|一時/.test(text)) return "暫停運行";
  if (/予定|準備/.test(text)) return "運行予定";
  if (/運行|OPEN|営業中/.test(text)) return "運行中"; // 官網リフト只寫「運行」
  return lines[0] ?? "";
}

const translateNote = (text) => text
  .replace(/強風のため/, "強風，")
  .replace(/運休$/, "停駛")
  .replace(/悪天候のため/, "天候不佳，")
  .replace(/整備のため/, "設備維修，")
  .replace(/点検のため/, "設備檢查，");

function extractStatus(html) {
  const lifts = [...html.matchAll(/<div class="op-box">([\s\S]*?)<\/div><!-- \/\.op-box -->/g)].map(([, box]) => {
    const name = decode(box.match(/<div class="name">([\s\S]*?)<\/div>/)?.[1] ?? "")[0] ?? "";
    const statusLines = decode(box.match(/<div class="status">([\s\S]*?)<\/div>/)?.[1] ?? "");
    const hours = decode(box.match(/<div class="time">([\s\S]*?)<\/div>/)?.[1] ?? "").join(" ");
    const reason = statusLines.filter((line) => !/^(OPEN|CLOSED)$/i.test(line)).join(" ");
    return {
      officialName: officialLiftNames[name] ?? name,
      name: liftNames[name] ?? name,
      hours,
      officialStatus: statusLines.join(" "),
      status: liftStatus(statusLines),
      note: reason && !/^(運行中?|運休)$/.test(reason) ? translateNote(reason) : "",
    };
  });
  if (lifts.length < 1) throw new Error("官網運行狀況為空");

  const day = html.match(/<div class="day">\s*(\d{4})年(\d{1,2})月(\d{1,2})日/);
  const time = html.match(/<div class="time">\s*(\d{1,2}:\d{2})更新/);
  if (!day || !time) throw new Error("找不到官網更新時間");
  const season = decode(html.match(/<div class="seasonal_info[\s\S]*?<p class="txt">([\s\S]*?)<\/p>/)?.[1] ?? "");
  const snow = season.slice(1).join(" · ")
    .replace("積雪：", "積雪 ").replace("雪質：", "雪質 ").replace("昨日からの降雪：", "昨日起降雪 ")
    .replace(/㎝/g, " cm").replace("パウダー", "粉雪")
    .split(" · ").filter((part) => !/^昨日起降雪\s*(cm)?$/.test(part.trim())).join(" · "); // 官網沒填數字時整段拿掉
  return {
    sourceUrl: officialUrl,
    updatedAt: `${day[1]}.${day[2].padStart(2, "0")}.${day[3].padStart(2, "0")} ${time[1]}`,
    snow,
    lifts,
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
    headers: { "user-agent": "TravelMap-KurodakeStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  const status = extractStatus(await response.text());
  const source = `// 此檔案由 scripts/sync-kurodake-status.mjs 自動產生，請勿手動修改。\nexport const kurodakeStatus = ${JSON.stringify(status, null, 2)};\n`;
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從黒岳ロープウェイ官網同步 ${status.lifts.length} 項運行狀況（${status.updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`黒岳官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
