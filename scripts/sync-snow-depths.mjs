// 各雪場官網公布的積雪量（使用者 2026-12-20 要求「各雪場按照各自官網積雪量顯示」）。
// Writes src/data/snowDepths.js, keyed by "townId/resortIndex" like the map.
// A source that fails keeps its previous numbers; a resort whose site gives
// none is simply absent (the page then falls back to Snow-Forecast).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(root, "src/data/snowDepths.js");

const plain = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&thinsp;/g, " ")
    .replace(/\s+/g, " ");

const fetchText = async (url) => {
  const response = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (TravelMap-SnowDepthSync/1.0)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return plain(await response.text());
};

const num = (value) => (value == null ? null : Number(value));

// Each source: one official page, read into { key: { top, bottom, updatedAt } }.
const sources = [
  {
    name: "Sapporo Teine",
    url: "https://www.sapporo-teine.com/snow/",
    read: (text) => {
      const match = text.match(/(\d+)\s*cm 山頂積雪 Peak-depth (\d+)\s*cm 山麓積雪/);
      if (!match) return {};
      return { "sapporo/0": { top: num(match[1]), bottom: num(match[2]) } };
    },
  },
  {
    name: "Sapporo Kokusai",
    url: "https://www.sapporo-kokusai.jp/",
    read: (text) => {
      const match = text.match(/(\d+)\s*cm SNOW ACCUMULATION 積雪深/) ?? text.match(/(\d+)\s*cm SNOW ACCUMULATION 山頂積雪/);
      return match ? { "sapporo/1": { top: num(match[1]) } } : {};
    },
  },
  {
    name: "Sapporo Bankei",
    url: "https://bankei.co.jp/",
    read: (text) => {
      const match = text.match(/積雪\s*(\d+)\s*cm/);
      return match ? { "sapporo/2": { top: num(match[1]) } } : {};
    },
  },
  {
    name: "青森スプリング",
    url: "https://aomorispring.com/ja/ski/lift-course-status",
    read: (text) => {
      const match = text.match(/温度\s*-?\d+\s*°C\s*積雪\s*(\d+)\s*cm/);
      return match ? { "ajigasawa/0": { top: num(match[1]) } } : {};
    },
  },
  {
    name: "Greenpia Onuma",
    url: "https://www.gp-onuma.com/ski/",
    read: (text) => {
      const match = text.match(/現在のスキー場 積雪\s*(\d+)\s*cm/);
      return match ? { "mori/0": { top: num(match[1]) } } : {};
    },
  },
  {
    name: "Niseko Grand Hirafu",
    url: "https://www.grand-hirafu.jp/winter/",
    read: (text) => {
      const match = text.match(/積雪合計 山頂\s*(\d+)\s*cm 山麓\s*(\d+)\s*cm/);
      if (!match) return {};
      const time = text.match(/積雪状況 (\d{4})\.(\d{1,2})\.(\d{1,2}) (\d{1,2}:\d{2})\s*([AP]M)/);
      let updatedAt = null;
      if (time) {
        const [hour, minute] = time[4].split(":").map(Number);
        const hour24 = (hour % 12) + (time[5] === "PM" ? 12 : 0);
        updatedAt = `${Number(time[2])}/${Number(time[3])} ${hour24}:${String(minute).padStart(2, "0")}`;
      }
      return { "niseko/0": { top: num(match[1]), bottom: num(match[2]), updatedAt } };
    },
  },
  {
    name: "Sapporo Moiwayama",
    url: "https://sapporo-moiwa.jp/",
    read: (text) => {
      const match = text.match(/(\d{4})\.(\d{2})\.(\d{2})\.(\d{2}:\d{2}) 更新[\s\S]{0,200}?積雪\s*(\d+)\s*cm/);
      return match ? { "sapporo/3": { top: num(match[5]), updatedAt: `${Number(match[2])}/${Number(match[3])} ${match[4]}` } } : {};
    },
  },
  {
    name: "Takino Snow World",
    url: "https://www.takinopark.com/",
    read: (text) => {
      const match = text.match(/積雪量\s*(\d+)\s*cm/);
      return match ? { "sapporo/5": { top: num(match[1]) } } : {};
    },
  },
  {
    name: "Kamui Ski Links",
    url: "https://www.kamui-skilinks.com/today/",
    read: (text) => {
      const match = text.match(/(\d{4})\.(\d{2})\.(\d{2}) (\d{1,2}:\d{2}) 更新[\s\S]{0,120}?積雪\s*(\d+)\s*cm/);
      return match ? { "asahikawa/0": { top: num(match[5]), updatedAt: `${Number(match[2])}/${Number(match[3])} ${match[4]}` } } : {};
    },
  },
  {
    // Measured at the ropeway's Sugatami station (1,600 m).
    name: "Asahidake Ropeway",
    url: "https://www.asahidake.hokkaido.jp/en/",
    read: (text) => {
      const match = text.match(/Snow Depth\s*(\d+)\s*cm/);
      return match ? { "higashikawa/1": { top: num(match[1]) } } : {};
    },
  },
  {
    name: "Moya Hills",
    url: "https://www.moyahills.jp/",
    read: (text) => {
      const match = text.match(/(\d{1,2})月(\d{1,2})日\([^)]\) (\d{1,2}:\d{2}) 天候[\s\S]{0,40}?積雪\s*(\d+)\s*(?:㎝|cm)/);
      return match ? { "aomori/1": { top: num(match[4]), updatedAt: `${match[1]}/${match[2]} ${match[3]}` } } : {};
    },
  },
  {
    // The Hakuba Valley association's site lists every Hakuba resort's report.
    name: "Hakuba Valley",
    url: "https://www.hakubavalley.com/",
    read: (text) => {
      const resorts = {
        "hakuba/0": "白馬八方尾根スキー場",
        "hakuba/1": "エイブル白馬五竜",
        "hakuba/2": "Hakuba47 マウンテンリゾート",
        "hakuba/3": "白馬岩岳スノーフィールド",
        "hakuba/4": "White Resort 白馬さのさか",
      };
      const found = {};
      Object.entries(resorts).forEach(([key, name]) => {
        // 「名前 [ 状況 ] [ 天気 ] 50 [ 積雪量 ] 2026/12/20 17:25 現在」; the name also
        // appears in menus, so match the whole report.
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = text.match(new RegExp(`${escaped} \\[[^\\]]*\\] \\[[^\\]]*\\] (\\d+) \\[ 積雪量 \\] (\\d{4})/(\\d{2})/(\\d{2}) (\\d{2}:\\d{2}) 現在`));
        if (match) found[key] = { top: num(match[1]), updatedAt: `${Number(match[3])}/${Number(match[4])} ${match[5]}` };
      });
      return found;
    },
  },
  {
    name: "Zao Onsen",
    url: "https://zaomountainresort.com/ski/",
    read: (text) => {
      const match = text.match(/積雪：\s*(\d+)\s*cm[\s\S]{0,40}?最終更新日時／\s*\d{4}-(\d{2})-(\d{2}) (\d{1,2}:\d{2})/);
      return match
        ? { "zao/0": { top: num(match[1]), updatedAt: `${Number(match[2])}/${Number(match[3])} ${match[4]}` } }
        : {};
    },
  },
  ...[
    ["Naeba", "https://www.princehotels.co.jp/ski/naeba/winter/", "yuzawa/0"],
    ["Kagura", "https://www.princehotels.co.jp/ski/kagura/winter/", "yuzawa/1"],
  ].map(([name, url, key]) => ({
    name,
    url,
    read: (text) => {
      const match = text.match(/\d{4}年(\d{1,2})月(\d{1,2})日\([^)]\) ([\d:]+)(?:A\.M\.|P\.M\.)? 現在[\s\S]{0,120}?積雪量 山頂\s*(\d+)\s*cm 山麓\s*(\d+)\s*cm/);
      return match
        ? { [key]: { top: num(match[4]), bottom: num(match[5]), updatedAt: `${match[1]}/${match[2]} ${match[3]}` } }
        : {};
    },
  })),
  {
    // Shiga Kogen publishes one morning reading (at 蓮池) for the whole area.
    name: "志賀高原（蓮池觀測）",
    url: "https://www.shigakogen.gr.jp/",
    read: (text) => {
      const match = text.match(/今朝の志賀高原 \d{4}\.(\d{2})\.(\d{2})[\s\S]{0,60}?積雪[:：]\s*(\d+)\s*cm/);
      if (!match) return {};
      const reading = { top: num(match[3]), updatedAt: `${Number(match[1])}/${Number(match[2])}` };
      return Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`yamanouchi/${index}`, { ...reading }]));
    },
  },
];

const readPrevious = async () => {
  try {
    const text = await readFile(outputPath, "utf8");
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
};

const previous = await readPrevious();
const depths = { ...(previous?.depths ?? {}) };
let updated = 0;
for (const source of sources) {
  try {
    const found = source.read(await fetchText(source.url));
    if (!Object.keys(found).length) throw new Error("找不到積雪量");
    Object.entries(found).forEach(([key, value]) => {
      depths[key] = { top: value.top ?? null, bottom: value.bottom ?? null, updatedAt: value.updatedAt ?? null, source: source.name, url: source.url };
      updated += 1;
    });
  } catch (error) {
    console.warn(`${source.name} 積雪量同步失敗，沿用上次資料：${error.message}`);
  }
}

// Rewrite only when a number changed, so an unchanged sync doesn't publish.
if (previous && JSON.stringify(previous.depths) === JSON.stringify(depths)) {
  console.log("官網積雪量沒有變化。");
  process.exit(0);
}
const data = { fetchedAt: new Date().toISOString(), depths };
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(
  outputPath,
  `// 此檔案由 scripts/sync-snow-depths.mjs 自動產生，請勿手動修改。\nexport const snowDepths = ${JSON.stringify(data, null, 2)};\n`,
  "utf8",
);
console.log(`已從官網同步 ${updated} 座雪場的積雪量。`);
