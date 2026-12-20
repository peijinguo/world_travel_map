import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Snow Cruise Onze 官網首頁有「本日の営業情報／リフト運行状況／コース状況」，
// 每天早上更新（○ = 運行／開放、× = 停止／閉鎖）。這裡整理成纜車與雪道分頁資料。
const officialUrl = "https://onze.jp/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/onzeStatus.js");

// 編號與雪道資訊卡、官方雪道圖一致。
const courseIds = {
  ディアコース: 1, パノラマコース: 2, フォレストコース: 3, ファミリーコース: 4, ツインズコース: 5,
  サンシャインコース: 6, オウルコース: 7, ダウンヒルコース: 8, ダイビングコース: 9,
};
const liftNames = {
  "４人乗りクワッドリフト": { id: 1, name: "Panorama 四人座吊椅" },
  "２人乗りペアリフト": { id: 2, name: "Sunshine 雙人座吊椅" },
};
const levelNames = { 初級: "初級", 中級: "中級", 上級: "上級" };

const clean = (text) => text
  .replace(/<br\s*\/?>/gi, " ")
  .replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/\s+/g, " ")
  .trim();
const toHalfWidth = (text) => text.replace(/[０-９～：]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));

const symbolStatus = (symbol, kind) => {
  if (/○|〇|◯/.test(symbol)) return kind === "lift" ? "運行中" : "開放";
  if (/△/.test(symbol)) return kind === "lift" ? "部分運行" : "部分開放";
  if (/×|✕|✖|ｘ/.test(symbol)) return kind === "lift" ? "停止" : "關閉";
  if (/準備|予定/.test(symbol)) return "營業前";
  return symbol || "未公布";
};

const block = (html, heading) => {
  const start = html.search(new RegExp(`<h2>[^<]*${heading}</h2>`));
  if (start < 0) throw new Error(`找不到「${heading}」區塊`);
  const rest = html.slice(start);
  const next = rest.indexOf("<h2>", 5);
  return next > 0 ? rest.slice(0, next) : rest.slice(0, 8000);
};

const items = (section) => [...section.matchAll(/<li>\s*<p>([\s\S]*?)<\/p>\s*<div>([\s\S]*?)<\/div>\s*<span>([\s\S]*?)<\/span>\s*<\/li>/g)]
  .map(([, name, symbol, extra]) => ({ name: clean(name), symbol: clean(symbol), extra: clean(extra) }));

const extractStatus = (html) => {
  const info = block(html, "の営業情報");
  const date = clean(info.match(/<h2>([^<]*)の営業情報<\/h2>/)?.[1] ?? "");
  const time = toHalfWidth(clean(info.match(/<time>([\s\S]*?)<\/time>/)?.[1] ?? ""))
    .replace(/(\d+)時(\d+)分更新/, (_, h, m) => `${Number(h)}:${m}`);
  const fields = Object.fromEntries([...info.matchAll(/<li>\s*<div>([\s\S]*?)<\/div>\s*<span>([\s\S]*?)<\/span>/g)]
    .map(([, key, value]) => [clean(key), clean(value)]));
  const icon = info.match(/<div>天気<\/div>\s*<span>[\s\S]*?src="[^"]*\/([a-z_]+)\.png"/)?.[1] ?? "";
  const weatherKind = /snow|yuki/.test(icon) ? "snow" : /rain|ame/.test(icon) ? "rain" : /sun|hare|fine/.test(icon) && /cloud|kumo/.test(icon) ? "mixed" : /sun|hare|fine/.test(icon) ? "sun" : /cloud|kumo/.test(icon) ? "cloud" : "";
  const weatherLabel = { snow: "雪", rain: "雨", mixed: "晴時多雲", sun: "晴", cloud: "陰" }[weatherKind] ?? "";
  const comment = clean(html.match(/<div class="sloped_state">([\s\S]*?)<\/div>/)?.[1] ?? "");

  const lifts = items(block(html, "のリフト運行状況")).map((lift, index) => ({
    id: liftNames[lift.name]?.id ?? index + 1,
    officialName: lift.name,
    name: liftNames[lift.name]?.name ?? lift.name,
    hours: toHalfWidth(lift.extra).replace(/(\d+)時(\d+)分/g, (_, h, m) => `${Number(h)}:${m}`).replace(/[～~]/g, "–"),
    status: symbolStatus(lift.symbol, "lift"),
  }));
  const courses = items(block(html, "のコース状況")).map((course) => {
    const id = courseIds[course.name] ?? (/初心者エリア/.test(course.name) ? 10 : undefined);
    return {
      id,
      officialName: course.name,
      level: levelNames[course.extra] ?? course.extra,
      status: symbolStatus(course.symbol, "course"),
    };
  }).sort((a, b) => (a.id ?? 99) - (b.id ?? 99));

  if (!lifts.length || !courses.length) throw new Error("纜車或雪道清單是空的，官網版面可能改了");
  const month = date.match(/(\d+)月(\d+)日/);
  return {
    sourceUrl: officialUrl,
    date,
    updatedAt: month ? `${month[1]}/${month[2]} ${time}` : time,
    open: /○|〇|◯/.test(fields["営業"] ?? ""),
    weather: { kind: weatherKind || "cloud", label: weatherLabel, temperature: fields["気温"] ?? "", wind: fields["風速"] ?? "", snowDepth: fields["積雪"] ?? "", snowQuality: fields["雪質"] ?? "" },
    summary: [fields["気温"] && `氣溫 ${fields["気温"]}`, fields["風速"] && `風速 ${fields["風速"]}`, fields["積雪"] && `積雪 ${fields["積雪"]}`, fields["雪質"] && `雪質 ${fields["雪質"]}`].filter(Boolean).join(" · "),
    comment,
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
    headers: { "user-agent": "TravelMap-OnzeStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  const status = extractStatus(await response.text());
  const source = `// 此檔案由 scripts/sync-onze-status.mjs 自動產生，請勿手動修改。\nexport const onzeStatus = ${JSON.stringify(status, null, 2)};\n`;
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  if (previous !== source) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
  }
  console.log(`已從 Snow Cruise Onze 官網同步 ${status.lifts.length} 條纜車、${status.courses.length} 條雪道（${status.updatedAt}）。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`Snow Cruise Onze 官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
