// Builds the data behind the Japan map's zoomed view (SkiZoomMap.jsx):
// every downhill run and lift in Japan from OpenStreetMap (ODbL), plus one
// point per resort on our map and per other ski area. Run by hand: node scripts/build-ski-map-data.mjs
// (pass a saved Overpass JSON to skip the download).
import { mkdir, readFile, writeFile } from "node:fs/promises";

const QUERY = `[out:json][timeout:300];
area["ISO3166-1"="JP"][admin_level=2]->.jp;
(
 way["piste:type"="downhill"](area.jp);
 relation["piste:type"="downhill"](area.jp);
 way["aerialway"~"cable_car|gondola|mixed_lift|chair_lift|drag_lift|t-bar|j-bar|platter|rope_tow|magic_carpet"](area.jp);
 nwr["landuse"="winter_sports"](area.jp);
);
out tags geom;`;
// overpass-api.de often refuses; this mirror answers.
const OVERPASS = "https://maps.mail.ru/osm/tools/overpass/api/interpreter";

// Resort name (as in src/data/snowTowns.js) -> its OSM ski area name, or a
// [longitude, latitude] where OSM has no area of its own.
const RESORTS = {
  "Hakodate Nanae Snow Park": "函館七飯スノーパーク",
  "グリーンピア大沼スキー場": "グリーンピア大沼",
  "臼尻滑雪場": [140.9365, 41.93],
  "Niseko Tokyu Grand HIRAFU": [140.699, 42.862],
  "Niseko Village": [140.666, 42.852],
  "Niseko Annupuri": [140.649, 42.858],
  "Niseko Hanazono": [140.706, 42.877],
  "Niseko Moiwa": "ニセコモイワスキー場",
  "小樽天狗山滑雪場": "小樽天狗山スキー場",
  "朝里川溫泉滑雪場": "朝里川温泉スキー場",
  "Snow Cruise Onze": "スノークルーズオーンズ",
  "かもい岳国際スキー場": "かもい岳国際スキー場",
  "札幌手稻滑雪場": "サッポロテイネ",
  "札幌國際滑雪場": "札幌国際スキー場",
  "札幌盤溪滑雪場": "さっぽろばんけいスキー場",
  "札幌藻岩山滑雪場": "札幌藻岩山スキー場",
  "Fu's Snow Area": "フッズスノーエリア",
  "Takino Snow World Family Ski Resort": "滝野スノーワールド",
  "暑寒別岳滑雪場": "暑寒別岳スキー場",
  "幌立滑雪場": "ほろたちスキー場",
  "Kamui Ski Links": "カムイスキーリンクス",
  "Santa Present Park": "サンタプレゼントパーク",
  "伊ノ沢市民スキー場": "伊ノ沢市民スキー場",
  "比布滑雪場": "ぴっぷスキー場",
  "當麻山滑雪場": "当麻スキー場",
  "Canmore Ski Village": "キャンモア・スキービレッジ",
  "旭岳 Ropeway 滑雪路線": "旭岳",
  "大雪山層雲峽黑岳滑雪場": "大雪山層雲峡黒岳スキー場",
  "町營中山滑雪場": "上川町営中山スキー場",
  "富良野滑雪場": "富良野スキー場",
  "八甲田滑雪場": "八甲田ロープウェー",
  "Moya Hills": "モヤヒルズ",
  "青森 Spring 滑雪度假村": "青森スプリング・スキーリゾート",
  "岩木山百澤滑雪場": "岩木山百沢スキー場",
  "大鰐溫泉滑雪場": "大鰐温泉スキー場 国際エリア",
  "藏王溫泉滑雪場": "蔵王温泉スキー場",
  "藏王猿倉滑雪場": "蔵王猿倉スキー場",
  "苗場滑雪場": "苗場スキー場",
  "神樂滑雪場": "かぐらエリア",
  "白馬八方尾根": "白馬八方尾根",
  "ABLE 白馬五龍": "白馬五竜",
  "Hakuba 47": "白馬47",
  "白馬岩岳 Snow Field": "白馬白馬岩岳",
  "白馬 Sanosaka 滑雪場": "白馬さのさか",
  "志賀高原－奧志賀高原": "奥志賀高原スキー場",
  "志賀高原－燒額山": "志賀高原 焼額山スキー場",
  "志賀高原－一之瀨": "志賀高原 一の瀬ファミリースキー場",
  "志賀高原－高天原": "志賀高原 高天ヶ原マンモススキー場",
  "志賀高原－寺小屋": "志賀高原 寺小屋スキー場",
  "志賀高原－東館山／發哺溫泉": "志賀高原 東館山スキー場",
  "志賀高原－橫手山・澀峠": "志賀高原 横手山スキー場",
  "志賀高原－熊之湯": "志賀高原 熊の湯スキー場",
  "志賀高原－Sun Valley／丸池／蓮池": "志賀高原 丸池スキー場",
};

const raw = process.argv[2]
  ? await readFile(process.argv[2], "utf8")
  : await (await fetch(OVERPASS, { method: "POST", body: new URLSearchParams({ data: QUERY }) })).text();
const { elements } = JSON.parse(raw);

const round = (n) => Math.round(n * 1e5) / 1e5;
const line = (geometry) => geometry.map((point) => [round(point.lon), round(point.lat)]);
const centre = (e) => {
  const b = e.bounds ?? { minlat: e.lat, maxlat: e.lat, minlon: e.lon, maxlon: e.lon };
  return [round((b.minlon + b.maxlon) / 2), round((b.minlat + b.maxlat) / 2)];
};

const resorts = {};
for (const [name, source] of Object.entries(RESORTS)) {
  if (Array.isArray(source)) { resorts[name] = source; continue; }
  const area = elements.find((e) => e.tags?.landuse === "winter_sports" && e.tags.name === source);
  if (!area) throw new Error(`OSM ski area not found: ${source} (${name})`);
  resorts[name] = centre(area);
}

// Ski areas that have shut for good, which OpenStreetMap still draws: no dot,
// and none of the runs or lifts inside their outline. Only the user's picks.
const CLOSED = new Set(["ニヤマ高原スキー場", "みやぎ蔵王セントメリースキー場", "アサヒテングストン", "赤沢スキー場", "あららぎスキー場"]);
const shut = elements.filter((e) => e.tags?.landuse === "winter_sports" && CLOSED.has(e.tags.name));
const isShut = (coordinates) => shut.some(({ bounds: b }) => coordinates.every(([lon, lat]) =>
  lon >= b.minlon - 0.001 && lon <= b.maxlon + 0.001 && lat >= b.minlat - 0.001 && lat <= b.maxlat + 0.001));

const features = [];
const seen = new Set();
const add = (id, tags, coordinates) => {
  if (seen.has(id) || coordinates.length < 2 || isShut(coordinates)) return;
  seen.add(id);
  const lift = Boolean(tags.aerialway);
  const closed = coordinates[0].join() === coordinates.at(-1).join() && tags.area === "yes";
  features.push({
    type: "Feature",
    properties: {
      kind: lift ? "lift" : "run",
      type: lift ? tags.aerialway : tags["piste:difficulty"] ?? "unknown",
      name: tags["piste:name"] ?? tags.name ?? "",
    },
    geometry: closed ? { type: "Polygon", coordinates: [coordinates] } : { type: "LineString", coordinates },
  });
};
// Ways first, then the members of run relations that carry the difficulty.
for (const e of elements) {
  if (e.type === "way" && (e.tags?.aerialway || e.tags?.["piste:type"] === "downhill")) add(e.id, e.tags, line(e.geometry));
}
for (const e of elements) {
  if (e.type !== "relation" || e.tags?.["piste:type"] !== "downhill") continue;
  for (const member of e.members ?? []) {
    if (member.type === "way" && member.geometry) add(member.ref, e.tags, line(member.geometry));
  }
}

// Every other ski area in Japan, drawn as a plain ring: named, with a run or
// lift on it (that leaves out ski jumps and the like), and not one of ours.
const km = ([x1, y1], [x2, y2]) => Math.hypot((x1 - x2) * 85, (y1 - y2) * 111);
const points = features.flatMap((f) => (f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : f.geometry.coordinates));
const oursByName = new Set(Object.values(RESORTS).filter((source) => typeof source === "string"));
// Parts of (or umbrella names for) resorts of ours, so no second marker.
const PART_OF_OURS = new Set(["みつまたエリア", "田代エリア", "志賀高原 渋峠スキー場", "Hakuba Valley", "ニセコユナイテッド"]);
const areas = [];
for (const e of elements) {
  const name = e.tags?.name;
  if (e.tags?.landuse !== "winter_sports" || !name || oursByName.has(name) || PART_OF_OURS.has(name) || CLOSED.has(name)) continue;
  const at = centre(e);
  if (Object.values(resorts).some((ours) => km(ours, at) < 1.2)) continue;
  if (areas.some((other) => km(other.geometry.coordinates, at) < 0.8)) continue;
  if (!points.some((point) => km(point, at) < 1.5)) continue;
  areas.push({ type: "Feature", properties: { key: `osm-${e.id}`, name }, geometry: { type: "Point", coordinates: at } });
}

await mkdir("public/ski-map", { recursive: true });
await writeFile("public/ski-map/japan-areas.geojson", JSON.stringify({ type: "FeatureCollection", features: areas }));
await writeFile("public/ski-map/japan-ski.geojson", JSON.stringify({ type: "FeatureCollection", features }));
await writeFile("src/data/resortLocations.json", `${JSON.stringify(resorts, null, 1)}\n`);
console.log(`${features.length} runs and lifts, ${Object.keys(resorts).length} resorts, ${areas.length} other areas`);
