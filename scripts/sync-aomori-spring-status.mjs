import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 青森スプリング・スキーリゾート（鰺澤）官網的「オープンリフト・オープンコース」
// 表格：○ = 運行／開放、△ = 部分、X = 停止／關閉。
const officialUrl = "https://aomorispring.com/ja/ski/lift-course-status";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/aomoriSpringStatus.js");

const liftInfo = {
  "ゴンドラ": { name: "纜車 Gondola", note: "2,967 m" },
  "クワッド1": { name: "第 1 四人座吊椅", note: "1,700 m" },
  "クワッド2": { name: "第 2 四人座吊椅", note: "1,449 m" },
  "ダイアモンド・ペアリフト": { name: "Diamond 雙人座吊椅", note: "1,139 m" },
};
// 雪道難易度依官方ゲレンデマップ。
const levels = {
  "アスペンコース": "中級", "アスペンコネクター": "中級", "パラダイス": "中級",
  "アッパーウェーブ": "中級", "ロウワーウェーブ": "中級", "ツイスター・コース": "上級",
  "ダイヤモンドコース": "上級", "コルクスクリュー": "上級", "ドリームウォーカー": "中級",
};

const clean = (text) => text
  .replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/\s+/g, " ")
  .trim();

const symbolStatus = (symbol, kind, comment = "") => {
  if (/^[○〇◯oOＯ]$/.test(symbol)) return kind === "lift" ? "運行中" : "開放";
  if (/△/.test(symbol)) return kind === "lift" ? "部分運行" : "部分開放";
  if (/オープン前|営業前|準備/.test(comment)) return "營業前";
  if (/^[×✕✖xXＸ]$/.test(symbol)) return kind === "lift" ? "停止" : "關閉";
  return symbol || "未公布";
};

const extractStatus = (html) => {
  const updatedAt = clean(html.match(/アップデート:<\/strong>([^<]*)</)?.[1] ?? "");
  const lifts = [];
  const courses = [];
  for (const table of html.match(/<table[\s\S]*?<\/table>/g) ?? []) {
    const headers = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(([, cell]) => clean(cell));
    const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
      .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell]) => clean(cell)))
      .filter((cells) => cells.length >= 2);
    if (headers[0] === "リフト") {
      for (const [officialName, symbol, hours = "", comment = ""] of rows) {
        const info = liftInfo[officialName] ?? { name: officialName };
        const isTime = /\d/.test(hours);
        lifts.push({
          id: lifts.length + 1,
          officialName,
          name: info.name,
          hours: isTime ? hours.replace(/[～~]/g, "–") : "",
          note: [info.note, comment].filter(Boolean).join(" · "),
          status: symbolStatus(symbol, "lift", `${hours} ${comment}`),
        });
      }
    } else if (headers[0] === "コース") {
      for (const [officialName, symbol] of rows) {
        courses.push({
          id: courses.length + 1,
          officialName,
          level: levels[officialName] ?? "初級",
          status: symbolStatus(symbol, "course"),
        });
      }
    }
  }
  if (!lifts.length || !courses.length) throw new Error("纜車或雪道清單是空的，官網版面可能改了");
  const weather = Object.fromEntries(["温度", "積雪"].map((key) => [key,
    clean(html.match(new RegExp(`${key}[\\s\\S]{0,300}?(-?\\d+)\\s*(?:<[^>]+>\\s*)*(?:°C|℃|cm)`))?.[1] ?? "")]));
  return {
    sourceUrl: officialUrl,
    updatedAt: updatedAt.replace(/^\d{4}-(\d{2})-(\d{2}),\s*0?(\d+:\d{2})$/, (_, m, d, t) => `${Number(m)}/${Number(d)} ${t}`),
    temperature: weather["温度"],
    snowDepth: weather["積雪"],
    lifts,
    courses,
  };
};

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
    headers: { "user-agent": "TravelMap-AomoriSpringStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  const status = extractStatus(await response.text());
  const source = `// 此檔案由 scripts/sync-aomori-spring-status.mjs 自動產生，請勿手動修改。\nexport const aomoriSpringStatus = ${JSON.stringify(status, null, 2)};\n`;
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從青森スプリング官網同步 ${status.lifts.length} 條纜車、${status.courses.length} 條雪道（${status.updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`青森スプリング官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
