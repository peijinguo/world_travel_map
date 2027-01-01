// 其他雪場的官網營運狀態，一支腳本抓完，寫到 src/data/resortStatus.js。
// 每個雪場各自成敗：某個官網讀不到就沿用它上次的資料，checkedAt 停住。
// 用法：node scripts/sync-resort-status.mjs [雪場代號…]
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const outputPath = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/resortStatus.js");

// ---- 共用工具 ----
const cache = new Map();
function fetchText(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url, { headers: { "user-agent": "TravelMap-ResortStatusSync/1.0" }, signal: AbortSignal.timeout(20000) })
      .then((response) => {
        if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}（${url}）`);
        return response.text();
      }));
  }
  return cache.get(url);
}
const fetchJson = async (url) => JSON.parse(await fetchText(url));
const text = (html = "") => html
  .replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")
  .replace(/<br\s*\/?>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
  .replace(/\s+/g, " ")
  .trim();
const pad = (value) => String(value).padStart(2, "0");
const stamp = (year, month, day, time) => `${year}.${pad(month)}.${pad(day)}${time ? ` ${time}` : ""}`;
const japan = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 16).replace("T", " ");
const need = (list, what) => {
  if (!list?.length) throw new Error(`官網${what}資料為空`);
  return list;
};
// 官網常見的 ○×△ 與用語。
const word = (value) => ({
  "○": "開放", "〇": "開放", "◯": "開放", "△": "部分開放", "×": "關閉",
  営業時間外: "非營運時間", 運休: "停止運行", 運休中: "停止運行", 運行中: "運行中", 準備中: "準備中",
  運行: "運行中", 滑走不可: "關閉", 滑走可: "開放", クローズ: "關閉", オープン: "開放", 一部滑走可: "部分開放",
})[value] ?? value;
const liftWord = (value) => ({ "○": "運行中", "〇": "運行中", "◯": "運行中", "×": "停止運行", "△": "準備中" })[value] ?? word(value);
const lift = (officialName, status, extra = {}) => ({ officialName, name: officialName, officialStatus: status, status, ...extra });
const course = (officialName, status, extra = {}) => ({ officialName, status, officialStatus: status, ...extra });

// ---- 二世古聯合（官網使用的 yukiyama API）----
const nisekoLift = {
  OPERATING: "運行中", OPERATION_SLOWED: "減速運行", STANDBY: "準備中",
  OPERATION_TEMPORARILY_SUSPENDED: "暫停運行", TODAY_CLOSED: "已收班", SUSPENDED: "停止運行",
};
const niseko = (...areas) => async () => {
  const rows = [];
  for (const area of areas) {
    const data = await fetchJson(`https://web-api.yukiyama.biz/web-api/latest-facility/backward?facilityType=lift&lang=ja&skiareaId=${area}`);
    rows.push(...data.results);
  }
  need(rows, "纜車");
  const latest = Math.max(...rows.map((row) => Date.parse(row.updateDate) || 0));
  const updated = latest ? japan(latest).replace(/-/g, ".") : "";
  return {
    sourceUrl: "https://www.niseko.ne.jp/ja/niseko-lift-status/",
    updatedAt: updated,
    lifts: rows.map((row) => lift(row.name, nisekoLift[row.status] ?? row.status, {
      hours: row.start_time && row.end_time ? `${row.start_time}～${row.end_time}` : "",
      note: row.comment ?? "",
    })),
  };
};

// ---- 二世古 Moiwa（狀態寫在首頁纜車圖的屬性上，營運時間在旁邊的清單）----
const moiwa = async () => {
  const html = await fetchText("https://niseko-moiwa.jp/");
  const states = ["停止運行", "暫停運行", "準備中", "暫停運行", "減速運行", "運行中"];
  const lifts = [["ql", "クワッドリフト", "四人吊椅"], ["p1", "第1ペアリフト", "第 1 雙人吊椅"], ["p2", "第2ペアリフト", "第 2 雙人吊椅"]]
    .map(([key, officialName, name]) => {
      const value = html.match(new RegExp(`data-custom-field-${key}\\s*=\\s*"(\\d)"`))?.[1];
      if (value === undefined || !states[value]) throw new Error("找不到官網纜車狀態");
      const kind = { ql: "quad-lift", p1: "pair-lift-1", p2: "pair-lift-2" }[key];
      const hours = text(html.match(new RegExp(`<li class="lift-status__item ${kind}">([\\s\\S]*?)</li>`))?.[1]).match(/\d{1,2}:\d\d\s*-\s*\d{1,2}:\d\d/)?.[0] ?? "";
      return { ...lift(officialName, states[value], { hours }), name };
    });
  return { sourceUrl: "https://niseko-moiwa.jp/", updatedAt: "", lifts };
};

// ---- 志賀高原（官方「リフト運行状況」頁的 API，含雪道）----
const shigaLift = { 1: "運行中", 2: "停止運行", 3: "準備中", 4: "停止運行", 5: "暫停運行" };
const shigaCourse = { 1: "開放", 2: "部分開放", 3: "天候回復待", 4: "關閉", 5: "準備中", 6: "關閉" };
const shigaLevel = { 1: "初級", 2: "中級", 3: "高級" };
const shiga = (...ids) => async () => {
  const data = await fetchJson("https://system.shigakogen.gr.jp/api/lift");
  const areas = ids.map((id) => data.find((area) => Number(area.id) === id)).filter(Boolean);
  if (areas.length !== ids.length) throw new Error("官網雪場資料不完整");
  const short = (area) => area.name.ja.replace(/スキー場$/, "");
  return {
    sourceUrl: "https://www.shigakogen.gr.jp/lift_information/",
    updatedAt: "",
    lifts: need(areas.flatMap((area) => area.lift.filter((item) => item.is_show !== false).map((item) => lift(item.name.ja, shigaLift[item.status] ?? "請洽官方", {
      hours: item.biztime?.open ? `${item.biztime.open}～${item.biztime.close}` : "",
      note: short(area),
    }))), "纜車"),
    courses: areas.flatMap((area) => area.course.map((item) => course(item.name.ja, shigaCourse[item.status] ?? "請洽官方", {
      level: shigaLevel[item.lv] ?? "",
      note: short(area),
    }))),
  };
};

// ---- 白馬（Hakuba Valley 官網的氣象・纜車頁）----
const hakuba = (title) => async () => {
  const html = await fetchText("https://www.hakubavalley.com/weather/");
  const block = [...html.matchAll(/<h3>([^<]+)<\/h3>\s*<div class="status-field slope_status row">([\s\S]*?)<table>([\s\S]*?)<\/table>/g)]
    .find(([, name]) => name.includes(title));
  if (!block) throw new Error(`找不到 ${title}`);
  const lifts = [...block[3].matchAll(/<tr class="status_\w+"><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td>/g)]
    .map(([, name, status]) => lift(text(name), word(text(status))));
  const area = text(block[2]);
  // 上半部天氣區塊裡各雪場的「yyyy/mm/dd hh:mm 現在」。
  const plain = text(html);
  const updated = plain.slice(plain.indexOf(title, plain.indexOf("WEATHER & SNOW REPORT"))).match(/(\d{4})\/(\d\d)\/(\d\d) (\d\d:\d\d)\s*現在/);
  return {
    sourceUrl: "https://www.hakubavalley.com/weather/#lift",
    updatedAt: updated ? stamp(updated[1], updated[2], updated[3], updated[4]) : "",
    note: area ? `雪場整體：${area.replace(/可能$/, "可滑")}` : "",
    lifts: need(lifts, "纜車"),
  };
};
// 岩岳官網自己的頁面另外有各雪道開放狀況。
const iwatake = async () => {
  const base = await hakuba("白馬岩岳")();
  const html = await fetchText("https://iwatake-mountain-resort.com/course_lift");
  const courses = [...html.matchAll(/<td class="course_name">\s*<a[^>]*>([\s\S]*?)<\/a>\s*<\/td>\s*<td class="course_state[^"]*">\s*([◯○〇△×])/g)]
    .map(([, name, mark]) => course(text(name), word(mark)));
  return { ...base, courses: need(courses, "雪道") };
};

// ---- 小樽天狗山（首頁「本日の営業状況」）----
const tenguyama = async () => {
  const html = await fetchText("https://tenguyama.ckk.chuo-bus.co.jp/");
  const day = text(html.match(/todays-status__heading[^>]*>([\s\S]*?)<\/h2>/)?.[1]).match(/(\d+)月(\d+)日/);
  const items = html.split(/<li class="p-page-top-info-todays-status-list__item">/).slice(1).map((item) => ({
    name: text(item.match(/status-list__name">([\s\S]*?)<\/p>/)?.[1]),
    status: text(item.match(/status__label">([\s\S]*?)<\/span>/)?.[1]),
    hours: text(item.match(/status__hours">([\s\S]*?)<\/span>/)?.[1]),
  }));
  const names = { ロープウエイ: "觀光纜車", ペアリフト: "雙人吊椅" };
  const state = (value) => (/^営業中|^運行中/.test(value) ? "運行中" : /準備中/.test(value) ? "準備中" : /終了/.test(value) ? "已收班" : /休|中止|停止/.test(value) ? "停止運行" : value);
  const lifts = items.filter((item) => names[item.name]).map((item) => ({ ...lift(item.name, state(item.status), { hours: item.hours }), name: names[item.name] }));
  const now = japan(Date.now());
  return {
    sourceUrl: "https://tenguyama.ckk.chuo-bus.co.jp/",
    updatedAt: day ? stamp(now.slice(0, 4), day[1], day[2]) : "",
    lifts: need(lifts, "纜車"),
  };
};

// ---- 旭岳ロープウェイ ----
const asahidake = async () => {
  const html = await fetchText("https://asahidake.hokkaido.jp/ja/");
  const status = text(html.match(/ロープウェイ運行状況<\/p>\s*<p class="statusTxt">([\s\S]*?)<\/p>/)?.[1]);
  if (!status) throw new Error("找不到運行狀況");
  const state = /終了/.test(status) ? "已收班" : /運休|中止|見合|停止/.test(status) ? "停止運行" : /運行して|通常|運行中|平常/.test(status) ? "運行中" : "請洽官方";
  const seen = text(html).match(/(\d{4})\/(\d{1,2})\/(\d{1,2}) \d{1,2}:\d\d [ap]m\s*天候/);
  return {
    sourceUrl: "https://asahidake.hokkaido.jp/ja/",
    updatedAt: seen ? stamp(seen[1], seen[2], seen[3]) : "",
    lifts: [{ ...lift("大雪山旭岳ロープウェイ", state, { note: `官網：${status}` }), name: "旭岳空中纜車" }],
  };
};

// ---- 滝野（首頁「営業状況」只公布滑雪場是否開放）----
const takino = async () => {
  const html = await fetchText("https://takinopark.com/");
  const mark = html.match(/スキーゲレンデ<\/span>\s*<span class="mark"[^>]*>([^<]+)<\/span>/)?.[1]?.trim();
  if (!mark) throw new Error("找不到ゲレンデ狀況");
  return {
    sourceUrl: "https://takinopark.com/",
    updatedAt: "",
    note: "官網只公布滑雪場是否開放，沒有另外公布雙人吊椅的狀態。",
    lifts: [{ ...lift("スキーゲレンデ", word(mark)), name: "滑雪場" }],
  };
};

// ---- Moya Hills（首頁表格）----
const moya = async () => {
  const html = await fetchText("https://www.moyahills.jp/");
  const updated = text(html).match(/(\d{4})年(\d{1,2})月(\d{1,2})日\([^)]\)\s*(\d{1,2}:\d\d)/);
  const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/g)].map(([table]) =>
    [...table.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(([row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell]) => text(cell))));
  const rows = (head) => tables.find((table) => table[0]?.[0] === head)?.slice(1) ?? [];
  return {
    sourceUrl: "https://www.moyahills.jp/",
    updatedAt: updated ? stamp(updated[1], updated[2], updated[3], updated[4]) : "",
    lifts: need(rows("リフト名").filter((row) => row[0]).map(([name, mark, hours, note]) =>
      lift(name.replace(/^[①-⑳\s　]+/, ""), liftWord(mark), { hours: (hours ?? "").replace(/：/g, ":"), note: note ?? "" })), "纜車"),
    courses: rows("コース名").filter((row) => row[0]).map(([name, mark, note]) => course(name, word(mark), { note: note ?? "" })),
  };
};

// ---- Fu's（首頁上方即時欄）----
const fus = async () => {
  const html = await fetchText("https://www.fujino-yagai-sports.jp/");
  const list = (title) => [...(html.match(new RegExp(`<h3>${title}</h3>\\s*<ul class="udt">([\\s\\S]*?)</ul>`))?.[1] ?? "")
    .matchAll(/<li>([\s\S]*?)<span>([\s\S]*?)<\/span>\s*<\/li>/g)].map(([, name, mark]) => [text(name), text(mark)]);
  const updated = text(html).match(/(\d{4})\s*\/(\d\d)\/(\d\d) (\d\d:\d\d)\s*現在\s*(\S+)?/);
  return {
    sourceUrl: "https://www.fujino-yagai-sports.jp/",
    updatedAt: updated ? stamp(updated[1], updated[2], updated[3], updated[4]) : "",
    note: updated?.[5] ? `官網目前標示：${updated[5]}` : "",
    lifts: need(list("リフト運行状況").map(([name, mark]) => lift(name, liftWord(mark))), "纜車"),
    courses: list("コース情報").map(([name, mark]) => course(name, word(mark))),
  };
};

// ---- 岩木山百沢（首頁「ゲレンデ情報」只公布全場）----
const hyakuzawa = async () => {
  const html = await fetchText("https://www.hyakuzawa-ski.com/");
  const cell = (head) => text(html.match(new RegExp(`<th[^>]*>${head}</th>\\s*<td>([\\s\\S]*?)</td>`))?.[1]);
  const status = cell("ゲレンデ状況");
  if (!status) throw new Error("找不到ゲレンデ状況");
  const updated = text(html).match(/(\d{4})\.(\d\d)\.(\d\d) 更新/);
  const comment = cell("コメント");
  return {
    sourceUrl: "https://www.hyakuzawa-ski.com/",
    updatedAt: updated ? stamp(updated[1], updated[2], updated[3]) : "",
    note: [comment, "官網只公布全場狀況，沒有逐條纜車的狀態。"].filter(Boolean).join(" "),
    lifts: [{ ...lift("ゲレンデ状況", word(status)), name: "全滑雪場" }],
  };
};

// ---- 八甲田ロープウェー ----
const hakkoda = async () => {
  const plain = text(await fetchText("https://hakkoda-ropeway.jp/"));
  const head = plain.match(/(\d{4})\.(\d{1,2})\.(\d{1,2})\s*[（(][^)）]*[)）]\s*(\d{1,2}:\d\d)/);
  if (!head) throw new Error("找不到運行状況日期");
  const after = plain.slice(head.index + head[0].length, head.index + head[0].length + 200).replace(/^.*?Ropeway Operation\s*/, "");
  const sentence = after.match(/[^。]*(?:運休|運行)[^。]*。?/)?.[0].trim();
  if (!sentence) throw new Error("找不到運行状況");
  const state = /運休|中止|見合|停止/.test(sentence) ? "停止運行" : /通常|平常|運行中|運行して/.test(sentence) ? "運行中" : "請洽官方";
  return {
    sourceUrl: "https://hakkoda-ropeway.jp/",
    updatedAt: stamp(head[1], head[2], head[3], head[4]),
    lifts: [{ ...lift("八甲田ロープウェー", state, { note: `官網：${sentence}` }), name: "八甲田空中纜車" }],
  };
};

// ---- Santa Present Park（官網只在纜車狀況改變時貼公告）----
const santa = async () => {
  const plain = text(await fetchText("https://www.asahikawasantapresentpark.com/"));
  const notice = plain.match(/(\d{4})\.(\d\d)\.(\d\d)\s*リフト運行状況について\s*(.{0,60}?)(?=Lift Operating|\d{4}\.\d\d\.\d\d|$)/);
  if (!notice) throw new Error("找不到纜車公告");
  const body = notice[4].trim();
  const state = /全てのリフト運行中|全リフト運行/.test(body) ? "運行中" : "請洽官方";
  return {
    sourceUrl: "https://www.asahikawasantapresentpark.com/",
    updatedAt: stamp(notice[1], notice[2], notice[3]),
    keeps: true,
    note: `官網公告：${body.replace(/[。\s]*$/, "")}。官網只在狀況改變時貼公告。`,
    lifts: [{ ...lift("全リフト", state), name: "全部吊椅" }],
  };
};

// ---- 蔵王猿倉（官網首頁的最新お知らせ，沒有當天的逐條狀態）----
const sarukura = async () => {
  const bytes = await fetch("http://www.zao-sarukura.co.jp/", { signal: AbortSignal.timeout(20000) });
  if (!bytes.ok) throw new Error(`官網回應 HTTP ${bytes.status}`);
  const buffer = await bytes.arrayBuffer();
  const head = new TextDecoder().decode(buffer.slice(0, 2000));
  const html = new TextDecoder(/shift[_-]jis/i.test(head) ? "shift_jis" : "utf-8").decode(buffer);
  const notice = text(html).match(/スキー場からのお知らせ\s*(\d{4})年(\d{1,2})月(\d{1,2})日\s*「?\s*([\s\S]{10,400}?)」/);
  if (!notice) throw new Error("找不到お知らせ");
  return {
    sourceUrl: "http://www.zao-sarukura.co.jp/",
    updatedAt: stamp(notice[1], notice[2], notice[3]),
    keeps: true,
    note: `官網公告：${notice[4].trim()}`,
    lifts: [{ ...lift("リフト", "請洽官方"), name: "吊椅" }],
  };
};

// 雪場代號 → [網站上的雪場名稱, 抓法]
const resorts = {
  hirafu: ["Niseko Tokyu Grand HIRAFU", niseko(390)],
  village: ["Niseko Village", niseko(394, 534)],
  annupuri: ["Niseko Annupuri", niseko(393)],
  hanazono: ["Niseko Hanazono", niseko(379)],
  moiwa: ["Niseko Moiwa", moiwa],
  okushiga: ["志賀高原－奧志賀高原", shiga(15)],
  yakebitai: ["志賀高原－燒額山", shiga(14)],
  ichinose: ["志賀高原－一之瀨", shiga(11, 12, 13, 10)],
  takamagahara: ["志賀高原－高天原", shiga(9)],
  terakoya: ["志賀高原－寺小屋", shiga(8)],
  higashidate: ["志賀高原－東館山／發哺溫泉", shiga(7, 5, 6)],
  yokote: ["志賀高原－橫手山・澀峠", shiga(17, 18)],
  kumanoyu: ["志賀高原－熊之湯", shiga(16)],
  sunvalley: ["志賀高原－Sun Valley／丸池／蓮池", shiga(1, 2, 3, 4)],
  happo: ["白馬八方尾根", hakuba("八方尾根")],
  goryu: ["ABLE 白馬五龍", hakuba("白馬五竜")],
  hakuba47: ["Hakuba 47", hakuba("Hakuba47")],
  iwatake: ["白馬岩岳 Snow Field", iwatake],
  sanosaka: ["白馬 Sanosaka 滑雪場", hakuba("さのさか")],
  tenguyama: ["小樽天狗山滑雪場", tenguyama],
  asahidake: ["旭岳 Ropeway 滑雪路線", asahidake],
  takino: ["Takino Snow World Family Ski Resort", takino],
  fus: ["Fu's Snow Area", fus],
  santa: ["Santa Present Park", santa],
  hakkoda: ["八甲田滑雪場", hakkoda],
  moya: ["Moya Hills", moya],
  hyakuzawa: ["岩木山百澤滑雪場", hyakuzawa],
  sarukura: ["藏王猿倉滑雪場", sarukura],
};

const source = await readFile(outputPath, "utf8").catch(() => "");
const data = JSON.parse(source.match(/= (\{[\s\S]*\});/)?.[1] ?? "{}");
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(resorts);
let changed = false;
for (const key of wanted) {
  const [name, read] = resorts[key];
  try {
    const status = { resort: name, ...(await read()) };
    const { checkedAt, ...previous } = data[key] ?? {};
    // 只有內容變了，或距上次記錄快一小時，才改寫（避免每 15 分鐘就重新發布）。
    if (JSON.stringify(previous) !== JSON.stringify(status) || !checkedAt || checkedAt < japan(Date.now() - 55 * 60000)) {
      data[key] = { ...status, checkedAt: japan(Date.now()) };
      changed = true;
    }
    console.log(`${name}：纜車 ${status.lifts.length}、雪道 ${status.courses?.length ?? 0}（${status.updatedAt || "官網未標時間"}）`);
  } catch (error) {
    console.warn(`${name} 同步失敗，沿用上次資料：${error.message}${error.cause ? `（${error.cause.code ?? error.cause.message}）` : ""}`);
  }
}
if (changed) {
  await writeFile(outputPath, `// 此檔案由 scripts/sync-resort-status.mjs 自動產生，請勿手動修改。\nexport const resortStatus = ${JSON.stringify(data, null, 1)};\n`, "utf8");
}
