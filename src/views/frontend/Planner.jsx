import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import PlannerDatePicker, { toDateInputValue } from "../../component/PlannerDatePicker";
import { useSearchParams } from "react-router-dom";
import { snowTowns } from "../../data/snowTowns";
import DayExpenses, {
  ExpensePanel,
  StopExpenseButton,
} from "../../component/DayExpenses";
import { holdPlace } from "../../component/holdPlace";
import { expenseKeyOf } from "../../component/expenseKeys";
import HandDrawnMotif from "../../component/HandDrawnMotif";
import RouteMap from "../../component/RouteMap";
import { countryCurrency, useTwdRate } from "../../component/LodgingPrice";
import walkingStepsIcon from "../../assets/walking-steps-icon.webp?inline";
import { useAuth } from "../../context/AuthContext";
import {
  listBackupsCloud,
  loadPlannerCloud,
  replaceMenusCloud,
  reportUnlocatedPlace,
  subscribeUnlocatedPlaces,
  saveDailyBackupCloud,
  saveMenuCloud,
  savePlannerCloud,
  subscribeMenusCloud,
  subscribePlannerCloud,
} from "../../services/firebase";
import {
  findCoordinatesInText,
  getSearchCountry,
  isLodgingName,
  requestRoute,
  requestTransitTime,
  searchJapanPlace,
  setSearchCountry,
} from "../../services/freeMaps";
import { countryById } from "../../data/countries";
import "../../assets/pages/_planner.scss";

const STORAGE_KEY = "yuki-tabi-planner-days-v2";
const LEGACY_STORAGE_KEY = "yuki-tabi-planner-items";
const GEOCODE_CACHE_KEY = "yuki-tabi-google-geocode-cache-v4";
const PENDING_LOOKUPS_KEY = "travel-map-pending-lookups";
const withoutKey = (object, key) => {
  if (!(key in object)) return object;
  const copy = { ...object };
  delete copy[key];
  return copy;
};
const LODGING_STORAGE_KEY = "yuki-tabi-lodgings-v1";
const ACTIVE_DAY_STORAGE_KEY = "yuki-tabi-planner-active-day-v1";
const DRAFT_STORAGE_KEY = "yuki-tabi-planner-drafts-v1";
// 記住本機行程屬於哪個同步空間；在其他頁面切換同步碼後，行程頁才知道要換資料。
const PLANNER_SPACE_STORAGE_KEY = "yuki-tabi-planner-space-v1";
const pendingGeocodes = new Map();

function loadItemDrafts() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY)) ?? {};
    return new Map(Object.entries(saved));
  } catch {
    return new Map();
  }
}

function persistItemDrafts(drafts) {
  localStorage.setItem(
    DRAFT_STORAGE_KEY,
    JSON.stringify(Object.fromEntries(drafts)),
  );
}
const LODGING_PLACE_TYPES = new Set([
  "lodging",
  "hotel",
  "motel",
  "hostel",
  "guest_house",
  "resort",
  "campground",
  "rv_park",
]);
const FOOD_PLACE_TYPES = new Set([
  "restaurant",
  "cafe",
  "food",
  "bakery",
  "bar",
  "meal_takeaway",
  "meal_delivery",
]);

const NON_LODGING_LOCATION_PATTERN = /滑雪場|滑雪场|スキー場|ski\s*(?:area|resort)/iu;
const CHECKOUT_PATTERN = /退房|退宿|チェック[\s-]*アウト|check[\s-]*out/iu;
const JARTIC_URL = "https://www.jartic.or.jp/";

// Stops located before untyped hotel-named places were marked as lodging
// (see getPlaceTypes in freeMaps) are recognized by their name too.
const isLodgingLocation = (location) =>
  Boolean(
    (location?.types?.some((type) => LODGING_PLACE_TYPES.has(type)) ||
      (location && !location.types?.length && isLodgingName(location.name))) &&
      !NON_LODGING_LOCATION_PATTERN.test(location.name ?? ""),
  );

const isLodgingStay = (location, itineraryText = "") =>
  isLodgingLocation(location) && !CHECKOUT_PATTERN.test(itineraryText);

const isFoodLocation = (location) =>
  !isLodgingLocation(location) &&
  Boolean(location?.types?.some((type) => FOOD_PLACE_TYPES.has(type)));

const SKI_AREA_PATTERN = /滑雪場|滑雪场|スキー場|スノーパーク|ski\s*(?:area|resort)|snow\s*(?:resort|park)/iu;

const fullTextOf = (noteText, placeName) => `${noteText} ${placeName}`;
const headlineOf = (noteText, placeName) => `${noteText.split("\n")[0]} ${placeName}`;

const getItineraryMotif = (location, itineraryText = "") => {
  const noteText = String(itineraryText);
  const placeName = String(location?.name ?? "");
  // A ski area run by a resort hotel (e.g. グリーンピア大沼) is tagged as
  // lodging by Google, so check the stop's own name before the lodging test.
  // Ski areas served by a T-bar or rope tow, such as 臼尻スキー場, get the towed skier.
  if (/臼尻|usujiri/iu.test(headlineOf(noteText, placeName)) ||
    (SKI_AREA_PATTERN.test(fullTextOf(noteText, placeName)) && /t[\s-]*bar|Tバー|ロープトウ|rope\s*tow|拖牽|拖拉/iu.test(noteText))) return "skiTow";
  if (SKI_AREA_PATTERN.test(`${noteText.split(/\r?\n/)[0]} ${placeName}`)) return "chairlift";
  // Car rentals, including ones named after the airport they serve.
  if (/レンタカー|rent[\s-]*a?[\s-]*car|car\s*rental|租車/iu.test(headlineOf(noteText, placeName))) return "rental";
  if (isLodgingLocation(location)) return "hotel";
  // Only the stop's own name, so a note like 「之後去機場」 does not count.
  if (location?.types?.some((type) => type === "airport" || type === "aerodrome") ||
    (/機場|机场|空港|airport/iu.test(headlineOf(noteText, placeName)) &&
      // Gas stations, car rentals and shops named after the airport are not the airport.
      !/(?:^|[^a-z])SS(?:[^a-z]|$)|ENEOS|ガソリン|gas\s*station|加油站|レンタカー|rent[\s-]*a?[\s-]*car|car\s*rental|租車|営業所|營業所|ホテル|hotel/iu.test(
        headlineOf(noteText, placeName),
      ))) return "airport";
  if (/ENEOS|加油|ガソリン|gas\s*station|(?:^|[^a-z])SS(?:[^a-z]|$)|出光|apollostation|コスモ石油|cosmo\s*oil|エッソ|\besso\b|shell/iu.test(headlineOf(noteText, placeName))) return "fuel";
  const placeCuisine = String(location?.cuisine ?? "");
  const placeText = `${noteText} ${placeName}`;
  if (/family\s*mart|ファミリーマート|ファミマ/iu.test(placeText)) return "familymart";
  if (/7\s*[-‐‑–—]?\s*eleven|seven\s*eleven|セブン[\s-]*イレブン|セブンイレブン/iu.test(placeText)) return "seveneleven";
  if (SKI_AREA_PATTERN.test(`${noteText} ${placeName}`)) return "chairlift";
  const headline = `${noteText.split(/\r?\n/)[0]} ${placeName}`;
  // Store-specific signature dishes that the generic keywords cannot infer.
  // Match only the stop's own name (first line), so a note mentioning another
  // restaurant, e.g. a sushi fallback, does not override the store's icon.
  if (/沼の家|numa\s*no\s*ya/iu.test(placeName)) return "numanoyaDango";
  if (/サク男ともち子|saku\s*o\s*to\s*mochiko/iu.test(headline)) return "crepe";
  // Gather食聚咖啡 (員山) is known for its sweet pies and mille crêpes.
  if (/gather|食聚/iu.test(headline)) return "pie";
  // 礁溪香腸伯 and 玉田炭烤香腸: sausage stalls, drawn with the yakitori skewer.
  if (/香腸伯|玉田[炭碳]?烤香腸|玉田香腸/u.test(headline)) return "sausage";
  // Iceland's hot dog stands (Pylsuvagninn and the like).
  if (/pylsuvagn|pylsa|pylsu|hot\s*dog|熱狗|热狗/iu.test(headline)) return "hotdog";
  if (/吉田商店|yoshida\s*shoten|湯咖哩|湯咖喱|汤咖喱|スープカレー|soup\s*curry/iu.test(headline)) return "curry";
  // Roadside stations (道の駅), before parking so 「道の駅 … 駐車場」 keeps this icon.
  if (/道の駅|道之驛|道之驿|公路休息站|michi[\s-]*no[\s-]*eki|road(?:side)?\s*station/iu.test(headline)) return "michiNoEki";
  // After the shop rules, so 「駐車場(…吉田商店)」 keeps its shop's icon.
  if (/駐車場|停車場|パーキング|parking/iu.test(headline)) return "parking";
  // Birch avenues (白樺並木), after parking so a birch-road car park keeps its sign.
  if (/白樺並木|しらかば並木|シラカバ並木/u.test(headline)) return "shirakaba";
  // Parks, after parking so 「大沼公園 南駐車場」 stays a car park; shops named
  // after a park (「五稜郭公園前店」, 「大沼公園インター店」) keep their own icon.
  if (/公園|公园|(?:^|[^a-z])park(?:[^a-z]|$)/iu.test(headline) &&
    !/公園前|公園インター|公園駅|公園站|公園通|interchange|店/iu.test(headline)) return "park";
  if (/ハセガワストア|hasegawa\s*store|長谷川商店|长谷川商店|やきとり弁当|燒鳥便當|烤雞肉串便當|烤肉串便當|yakitori\s*bento/iu.test(headline)) return "yakitoriBento";
  // Japanese stores commonly write sushi as 「寿し」; recognize it even when
  // the Google place category has not been returned yet.
  if (/壽司|寿司|寿し|すし|鮨|鮓|sushi|海鮮丼/iu.test(`${noteText} ${placeName}`)) return "sushi";
  if (/天婦羅|天ぷら|天丼|tempura/iu.test(`${noteText} ${placeName}`)) return "tempura";
  const foodPlace = isFoodLocation(location);
  // An onsen stop that the map only knows as the 温泉 area, not as a hotel.
  if (!foodPlace && location && /温泉|溫泉|onsen/iu.test(`${noteText.split(/\r?\n/)[0]} ${placeName}`)) return "onsen";
  if (!foodPlace) return null;
  // Read the complete note first, then the primary place name. Do not use the
  // formatted Google address because nearby category words can cause false matches.
  const classifyFood = (text) => {
    if (/居酒屋|酒場|ビール|生ビール|beer|izakaya/iu.test(text)) return "beer";
    if (/烤羊|羊肉|羊排|成吉思汗|ジンギスカン|ラム(?:肉|焼|ステーキ)?|lamb|mutton/iu.test(text)) return "lamb";
    if (/牛排|牛肉|和牛|燒肉|烧肉|焼肉|ステーキ|steak|beef|wagyu|yakiniku|hamburg/iu.test(text)) return "steak";
    if (/壽司|寿司|寿し|すし|鮨|鮓|sushi|海鮮丼/iu.test(text)) return "sushi";
    if (/天婦羅|天ぷら|天丼|tempura/iu.test(text)) return "tempura";
    if (/咖哩|咖喱|カレー|curry/iu.test(text)) return "curry";
    if (/糰子|团子|団子|dango|和菓子|麻糬|mochi|もち/iu.test(text)) return "dango";
    if (/聖代|圣代|芭菲|parfait|パフェ|冰淇淋|霜淇淋|アイスクリーム|ソフトクリーム|soft\s*cream/iu.test(text)) return "parfait";
    if (/可麗餅|可丽饼|クレープ|cr[eê]pe/iu.test(text)) return "crepe";
    if (/拉麵|拉面|ラーメン|ramen/iu.test(text)) return "ramen";
    if (/烏龍|乌冬|うどん|蕎麥|荞麦|そば|麵|面|noodle/iu.test(text)) return "ramen";
    return null;
  };
  const noteMotif = classifyFood(noteText);
  if (noteMotif) return noteMotif;
  const nameMotif = classifyFood(`${placeName} ${placeCuisine}`);
  if (nameMotif) return nameMotif;
  // Food that fits none of the icons gets plain cutlery.
  return "cutlery";
};

const FOOD_MOTIFS = new Set([
  "numanoyaDango",
  "crepe",
  "yakitoriBento",
  "sushi",
  "tempura",
  "beer",
  "lamb",
  "steak",
  "curry",
  "pie",
  "sausage",
  "hotdog",
  "cutlery",
  "dango",
  "parfait",
  "ramen",
]);

const getItineraryMotifLabel = (motif) =>
  ({
    onsen: "泡湯",
    hotel: "住宿",
    rental: "租車",
    airport: "機場",
    fuel: "加油站",
    parking: "停車場",
    michiNoEki: "道の駅",
    curry: "咖哩",
    pie: "甜派",
    sausage: "烤香腸",
    hotdog: "熱狗",
    cutlery: "餐廳",
    familymart: "FamilyMart",
    seveneleven: "7-Eleven",
    lamb: "烤羊肉",
    beer: "居酒屋",
    crepe: "可麗餅",
    ramen: "拉麵",
    dango: "糰子",
    numanoyaDango: "沼の家糰子",
    yakitoriBento: "烤雞肉串便當",
    chairlift: "滑雪場",
    park: "公園",
    shirakaba: "白樺",
    skiTow: "滑雪場",
  })[motif] ?? "吃的";

function saveLodging(location, day, stayItemId = "") {
  try {
    const lodgings = JSON.parse(localStorage.getItem(LODGING_STORAGE_KEY)) ?? [];
    const nextLodging = {
      id: location.id,
      name: location.name,
      displayName: location.displayName,
      website: location.website ?? "",
      stayDate: day?.date ?? "",
      stayDayLabel: day?.label ?? "",
      stayDayId: day?.id ?? "",
      stayItemId,
      updatedAt: Date.now(),
    };
    const nextLodgings = [
      nextLodging,
      ...lodgings.filter(
        (lodging) =>
          lodging.id !== location.id ||
          lodging.stayDayId !== nextLodging.stayDayId ||
          lodging.stayItemId !== nextLodging.stayItemId,
      ),
    ];
    localStorage.setItem(LODGING_STORAGE_KEY, JSON.stringify(nextLodgings));
    window.dispatchEvent(new CustomEvent("lodgings-changed"));
  } catch {
    // 無法使用 localStorage 時仍可完成定位。
  }
}

function updateLodgingStayDate(dayId, stayDate) {
  try {
    const lodgings = JSON.parse(localStorage.getItem(LODGING_STORAGE_KEY)) ?? [];
    const nextLodgings = lodgings.map((lodging) =>
      lodging.stayDayId === dayId ? { ...lodging, stayDate } : lodging,
    );
    localStorage.setItem(LODGING_STORAGE_KEY, JSON.stringify(nextLodgings));
    window.dispatchEvent(new CustomEvent("lodgings-changed"));
  } catch {
    // 無法使用 localStorage 時仍可完成行程日期更新。
  }
}

function removeLodging(locationId, dayId, stayItemId = "") {
  if (!locationId && !stayItemId) return;
  try {
    const lodgings = JSON.parse(localStorage.getItem(LODGING_STORAGE_KEY)) ?? [];
    const nextLodgings = lodgings.filter((lodging) => {
      const belongsToDeletedItem =
        Boolean(stayItemId) && lodging.stayItemId === stayItemId;
      const isLegacyLodgingForDay =
        Boolean(locationId) &&
        lodging.id === locationId &&
        lodging.stayDayId === dayId;
      return !belongsToDeletedItem && !isLegacyLodgingForDay;
    });
    localStorage.setItem(LODGING_STORAGE_KEY, JSON.stringify(nextLodgings));
    window.dispatchEvent(new CustomEvent("lodgings-changed"));
  } catch {
    // 無法使用 localStorage 時仍可完成行程項目刪除。
  }
}

function removeLodgingsForDay(dayId) {
  try {
    const lodgings = JSON.parse(localStorage.getItem(LODGING_STORAGE_KEY)) ?? [];
    const nextLodgings = lodgings.filter(
      (lodging) => lodging.stayDayId !== dayId,
    );
    localStorage.setItem(LODGING_STORAGE_KEY, JSON.stringify(nextLodgings));
    window.dispatchEvent(new CustomEvent("lodgings-changed"));
  } catch {
    // 無法使用 localStorage 時仍可完成行程天數刪除。
  }
}

const townAliases = {
  hakodate: ["臼尻", "usujiri", "南茅部"],
  niseko: [
    "二世古",
    "二世谷",
    "新雪谷",
    "比羅夫",
    "希拉夫",
    "安努普利",
    "花園雪場",
    "藻岩雪場",
    "niseko",
    "hirafu",
    "annupuri",
    "hanazono",
    "moiwa",
  ],
  otaru: ["小樽", "天狗山", "朝里川", "歐恩茲", "昂澤", "otaru", "onze"],
  sapporo: [
    "札幌",
    "手稻",
    "手稲",
    "札幌國際",
    "札幌国際",
    "盤溪",
    "盤渓",
    "藻岩山",
    "富士雪場",
    "sapporo",
    "fu's",
  ],
  mashike: [
    "增毛",
    "増毛",
    "暑寒別岳",
    "暑函別岳",
    "暑寒別岳滑雪場",
    "暑函別岳滑雪場",
    "暑寒別岳スキー場",
    "shokanbetsudake",
    "mashike",
  ],
  asahikawa: [
    "旭川",
    "神居",
    "神威",
    "卡姆伊",
    "聖誕老人公園",
    "asahikawa",
    "kamui",
    "santa present",
  ],
  toma: ["當麻", "tohma", "toma"],
  higashikawa: ["東川", "卡摩爾", "higashikawa", "canmore", "旭岳"],
  kamikawa: ["上川", "kamikawa", "黑岳", "黒岳", "層雲峽"],
  furano: [
    "富良野",
    "furano",
    "ペンション ラベンダー",
    "ペンションラベンダー",
    "pension lavender",
    "lavender pension",
    "薰衣草旅館",
    "薰衣草民宿",
  ],
  ajigasawa: ["鰺澤", "鰺ヶ沢", "青森 spring", "青森スプリング", "aomori spring", "ajigasawa"],
  hirosaki: ["弘前", "岩木山", "百澤", "百沢", "hirosaki", "iwaki"],
  aomori: ["青森市", "八甲田", "moya", "モヤ", "hakkoda", "aomori"],
  owani: ["大鰐", "owani"],
  zao: ["藏王", "蔵王", "藏王溫泉", "藏王猿倉", "山形", "zao"],
  yuzawa: [
    "湯澤",
    "湯沢",
    "gala",
    "神樂",
    "神楽",
    "苗場",
    "岩原",
    "神立",
    "中里",
    "石打丸山",
    "yuzawa",
  ],
  hakuba: ["白馬", "八方尾根", "五龍", "五竜", "岩岳", "佐野坂", "hakuba"],
  yamanouchi: [
    "山之內",
    "山ノ内",
    "志賀高原",
    "奧志賀",
    "奥志賀",
    "燒額山",
    "焼額山",
    "一之瀨",
    "一の瀬",
    "高天原",
    "寺小屋",
    "東館山",
    "發哺溫泉",
    "横手山",
    "澀峠",
    "渋峠",
    "熊之湯",
    "丸池",
    "蓮池",
    "yamanouchi",
    "shiga kogen",
  ],
};

const namedPlaces = [
  {
    id: "taiwan-taoyuan-international-airport",
    name: "桃園國際機場",
    latitude: 25.0796514,
    longitude: 121.234217,
    displayName: "桃園市大園區航站南路9號 桃園國際機場",
    types: ["airport"],
    aliases: [
      "桃園國際機場",
      "台灣桃園國際機場",
      "臺灣桃園國際機場",
      "桃園機場",
      "Taoyuan International Airport",
      "Taiwan Taoyuan International Airport",
      "TPE Airport",
      "TPE",
    ],
  },
  {
    id: "tohma-mountain-ski-area",
    name: "當麻山滑雪場",
    latitude: 43.835491,
    longitude: 142.534556,
    displayName: "北海道上川郡當麻町市街6區 當麻山滑雪場（旭川近郊）",
    aliases: [
      "當麻山滑雪場",
      "當麻滑雪場",
      "当麻山スキー場",
      "とうま山スキー場",
      "Tomachoei Ski Area",
      "Tomachoei Ski Resort",
      "tohma mountain ski area",
      "toma mountain ski area",
    ],
  },
  {
    id: "furano-ski-resort",
    name: "富良野滑雪場",
    latitude: 43.33,
    longitude: 142.350278,
    displayName: "北海道富良野市中御料 富良野滑雪場",
    aliases: [
      "富良野滑雪場",
      "富良野スキー場",
      "furano ski resort",
      "furano ski area",
    ],
  },
  {
    id: "sapporo-moiwa-ski-area",
    name: "札幌藻岩山スキー場",
    latitude: 43.011551,
    longitude: 141.333075,
    displayName: "北海道札幌市南区藻岩下1991 札幌藻岩山スキー場",
    aliases: [
      "藻岩山滑雪場",
      "札幌藻岩山滑雪場",
      "札幌藻岩山スキー場",
      "藻岩山スキー場",
      "sapporo moiwa ski area",
    ],
  },
  {
    id: "pension-lavender",
    name: "ペンション ラベンダー",
    latitude: 43.34388,
    longitude: 142.36402,
    displayName: "北海道富良野市北の峰町16-21",
    types: ["lodging"],
    aliases: [
      "ペンション ラベンダー",
      "ペンションラベンダー",
      "pension lavender",
      "lavender pension",
      "薰衣草旅館",
      "薰衣草民宿",
    ],
  },
  {
    id: "lumber-house-onuma",
    name: "Lumber House ランバーハウス",
    // 函館近郊的大沼地區（行政區為七飯町）。固定使用此地點，避免
    // 同名店家被 Google 的文字搜尋誤判到其他城市。
    latitude: 42.009,
    longitude: 140.67,
    displayName: "北海道亀田郡七飯町字軍川19-32（函館・大沼）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "大沼牛 ステーキ steak",
    aliases: [
      "Lumber House",
      "Lumber House ランバーハウス",
      "ランバーハウス",
      "ランバー ハウス",
      "ランバーハウス 函館",
      "ランバーハウス 大沼",
    ],
  },
  {
    id: "livemax-resort-hakodate-shikabe",
    name: "リブマックスリゾート函館 鹿部温泉",
    // 免費搜尋找不到這家飯店，又會因名稱中的「函館」退回函館市中心。
    // 座標取自 OSM 上同地址的舊名「鹿部ロイヤルホテル」。
    latitude: 42.07222,
    longitude: 140.77195,
    displayName: "北海道茅部郡鹿部町字本別530-127",
    types: ["lodging"],
    aliases: [
      "リブマックスリゾート函館 鹿部温泉",
      "リブマックス 鹿部温泉",
      "リブマックス鹿部",
      "鹿部ロイヤルホテル",
      "Livemax Resort Hakodate",
      "Livemax Resort Hakodate Shikabe",
    ],
  },
  {
    id: "livemax-resort-hakodate-greenpia-onuma",
    name: "リブマックスリゾート函館 グリーンピア大沼",
    // 免費搜尋時而找到園區、時而找到園內露營場，失敗時還會退回函館市中心；
    // 固定使用 OSM 上的飯店主建築。
    latitude: 42.0009,
    longitude: 140.60208,
    displayName: "北海道茅部郡森町赤井川229（大沼）",
    types: ["lodging"],
    aliases: [
      "リブマックスリゾート函館 グリーンピア大沼",
      "Greenpia Onuma リブマックスリゾート函館 グリーンピア大沼",
      "リブマックス グリーンピア大沼",
      "グリーンピア大沼",
      "Greenpia Onuma",
      "Greenpia大沼",
      "Livemax Resort Hakodate Greenpia Onuma",
    ],
  },
  {
    id: "greenpia-onuma-ski-area",
    name: "グリーンピア大沼スキー場",
    // 與同名飯店相鄰；只有寫明滑雪場的行程會用到這裡（見 findNamedPlaceForText）。
    // 座標取自滑雪場的 Mapcode 490 282 893*64。
    latitude: 42.002323,
    longitude: 140.602963,
    displayName: "北海道茅部郡森町赤井川229（グリーンピア大沼スキー場）",
    types: [],
    aliases: [
      "グリーンピア大沼スキー場",
      "Greenpia Onuma Ski Area",
      "Greenpia Onuma Ski Resort",
    ],
  },
  {
    id: "yunokawa-onsen-emi-hakodateya",
    name: "湯の川温泉 笑 函館屋",
    // OSM 沒有收錄這家旅館，搜尋只會落在「湯の川温泉」整區；座標取自
    // 國土地理院的地址搜尋（函館市湯川町三丁目10番3号）。
    latitude: 41.77599,
    longitude: 140.790527,
    displayName: "北海道函館市湯川町三丁目10番3号",
    types: ["lodging"],
    aliases: [
      "湯の川温泉 笑 函館屋",
      "湯の川温泉笑函館屋",
      "笑 函館屋",
      "Yunokawa Onsen EMI HAKODATEYA",
      "Yunokawa Onsen EMI HAKODATEYA 湯の川温泉 笑 函館屋",
      "EMI HAKODATEYA",
    ],
  },
  {
    id: "horumon-ichiba-ai-hakodate",
    name: "函館炭火焼肉・ホルモン市場 愛",
    // OpenStreetMap 沒有收錄這家店，座標取自國土地理院的地址搜尋。
    latitude: 41.786606,
    longitude: 140.787796,
    displayName: "北海道函館市花園町1-13",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "焼肉 ホルモン yakiniku",
    aliases: [
      "函館炭火焼肉・ホルモン市場 愛",
      "函館焼肉ホルモン市場愛",
      "焼肉ホルモン市場愛",
      "ホルモン市場愛",
      "ホルモン市場 愛 函館",
      "Hakodate Yakiniku Horumon Ichiba Ai",
      "Ai Hakodate Yakiniku",
    ],
  },
  {
    id: "angelique-voyage-hakodate",
    name: "Angelique Voyage（アンジェリック ヴォヤージュ）",
    // 地址取自 MAPPLE、NAVITIME 等店家介紹；座標取自國土地理院地址搜尋（弥生町3番11号，門牌精度）。
    latitude: 41.767956,
    longitude: 140.709198,
    displayName: "北海道函館市弥生町3-11（市電末廣町站附近，元町一帶）",
    types: ["cafe", "food", "point_of_interest", "establishment"],
    cuisine: "クレープ スイーツ crepe",
    aliases: [
      "Angelique Voyage",
      "Angelique Voyage 函館",
      "AngeliqueVoyage",
      "アンジェリック ヴォヤージュ",
      "アンジェリックヴォヤージュ",
      "アンジェリック・ヴォヤージュ",
      "アンジェリーク ヴォヤージュ",
    ],
  },
  {
    id: "kiraku-onuma",
    name: "喜らく",
    // Mapcode 86 816 518*35；座標取自 Mapion 的店家頁面。
    latitude: 41.982397,
    longitude: 140.673773,
    displayName: "北海道亀田郡七飯町大沼町204-11（大沼公園）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "食堂 じゅんさいそば 定食",
    aliases: [
      "喜らく",
      "喜らく 大沼",
      "喜らく 七飯",
      "喜楽 大沼",
      "喜楽",
      "大沼 喜らく",
      "Kiraku Onuma",
    ],
  },
  {
    id: "yamakawa-milk-plant-onuma",
    name: "山川牧場ミルクプラント",
    // 地址取自山川牧場官網（七飯町大沼町628番地）；座標取自 JAPAN 47 GO 的店家頁面。
    latitude: 41.971603,
    longitude: 140.678476,
    displayName: "北海道亀田郡七飯町大沼町628（大沼公園附近）",
    types: ["cafe", "food", "point_of_interest", "establishment"],
    cuisine: "ソフトクリーム 牛乳 ヨーグルト",
    aliases: [
      "山川牧場 Milk Plant 山川牧場ミルクプラント",
      "山川牧場ミルクプラント",
      "山川牧場 ミルクプラント",
      "山川牧場 Milk Plant",
      "山川牧場Milk Plant",
      "山川牧場",
      "山川牧場 大沼",
      "Yamakawa Milk Plant",
      "Yamakawa Bokujo Milk Plant",
    ],
  },
  {
    id: "yoshida-shoten-hakodate",
    name: "スープカリー喰堂 吉田商店",
    // 地址取自 Mapple 的店家頁面；座標取自國土地理院地址搜尋（新川町24番1号）。
    latitude: 41.776093,
    longitude: 140.738251,
    displayName: "北海道函館市新川町24-1（市電千歳町站旁）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "スープカレー カレー",
    aliases: [
      "スープカリー喰堂 吉田商店",
      "スープカリー喰堂吉田商店",
      "吉田商店",
      "吉田商店 函館",
      "函館 吉田商店",
      "スープカリー 吉田商店",
      "駐車場 スープカリー喰堂 吉田商店",
      "駐車場(スープカリー喰堂 吉田商店)",
      "吉田商店 駐車場",
    ],
  },
  {
    id: "begirama-hakodate",
    name: "SOUPCURRY BEGIRAMA（スープカレー ベギラマ）",
    // 地址、電話取自店家官網 begirama.com；座標取自國土地理院地址搜尋（松風町10番2号）。
    latitude: 41.771561,
    longitude: 140.731873,
    displayName: "北海道函館市松風町10-2 A-GATE HOTEL 1F（市電松風町站步行約 2 分）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "スープカレー カレー",
    aliases: [
      "SOUPCURRY BEGIRAMA",
      "SOUPCURRY BEGIRAMA 函館",
      "函館 SOUPCURRY BEGIRAMA",
      "函館 ベギラマ",
      "SOUP CURRY BEGIRAMA",
      "スープカレー ベギラマ",
      "スープカレーベギラマ",
      "ベギラマ",
      "ベギラマ 函館",
      "BEGIRAMA",
      "BEGIRAMA 函館",
    ],
  },
  {
    id: "eneos-hakodate-airport-ss",
    name: "ENEOS 函館エアポートSS",
    // 地址取自 ENEOS 加油站搜尋（高松町130-92）；座標取自 OpenStreetMap 上該處的 ENEOS 加油站。
    latitude: 41.778178,
    longitude: 140.807413,
    displayName: "北海道函館市高松町130-92（函館機場附近）",
    types: ["gas_station", "point_of_interest", "establishment"],
    aliases: [
      "ENEOS 函館エアポートSS",
      "函館エアポートSS",
      "ENEOS 函館エアポート",
      "エネオス 函館エアポートSS",
      "函館エアポートSS 北海道エネルギー",
      "Hakodate Airport SS",
      "Hakodate Airport SS Hokkaido Energy (Ltd.) Hakodate Sales Branch ENEOS 函館エアポートSS",
    ],
  },
  {
    id: "worldnet-rentacar-hakodate-airport",
    name: "ワールドネットレンタカー 函館空港営業所",
    // 地址取自 skyticket 的營業所頁面；座標取自 Google Maps 上這家店的圖釘（使用者確認的位置）。
    latitude: 41.772889,
    longitude: 140.79937,
    displayName: "北海道函館市高松町220-1（函館機場有免費接駁車，約10分鐘）",
    types: ["car_rental", "point_of_interest", "establishment"],
    aliases: [
      "ワールドネットレンタカー 函館空港営業所",
      "ワールドネットレンタカー函館空港営業所",
      "ワールドネットレンタカー 函館空港",
      "ワールドネットレンタカー",
      "Worldnet Car Rental",
      "Worldnet Car Rental 函館",
      "Worldnet Car Rental ワールドネットレンタカー 函館空港営業所",
      "Worldnet Car Rental 函館空港営業所",
      "Worldnet 函館空港営業所",
      "Worldnet Rent a Car Hakodate Airport",
    ],
  },
  {
    id: "yakumo-panorama-road-birch",
    name: "パノラマロード（白樺並木）",
    // 八雲PA 東側、南北向的パノラマロード上的白樺並木。位置依使用者提供的
    // Google Maps 截圖，對照 OpenStreetMap：在北側兩座停車場（P）與
    // パノラマ館之間的道路上，パノラマ館北北東方約 120 公尺。
    latitude: 42.2283,
    longitude: 140.31472,
    displayName: "北海道二海郡八雲町（噴火湾パノラマパーク北側）",
    types: ["tourist_attraction", "point_of_interest", "establishment"],
    aliases: [
      "パノラマロード（白樺並木）",
      "パノラマロード(白樺並木)",
      "パノラマロード 白樺並木",
      "パノラマロード白樺並木",
      "パノラマロード",
      "白樺並木",
      "八雲 パノラマロード",
      "八雲 白樺並木",
      "噴火湾パノラマパーク 白樺並木",
      "Panorama Road",
    ],
  },
  {
    id: "yakumo-panorama-park-parking",
    name: "パノラマパーク駐車場",
    // 噴火湾パノラマパーク（八雲町）北側的一般道停車場，兩座 P 中較靠南、較大的那座
    // （OpenStreetMap way 429028413）；パノラマ館北方約 230 公尺，
    // パノラマロード（白樺並木）西側。座標取自 OSM 停車場中心點。
    latitude: 42.229248,
    longitude: 140.313791,
    displayName: "北海道二海郡八雲町（噴火湾パノラマパーク 駐車場）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "パノラマパーク駐車場",
      "パノラマパーク 駐車場",
      "Panorama Park Parking Lot",
      "Panorama Park Parking Lot パノラマパーク駐車場",
      "Panorama Park Parking",
      "噴火湾パノラマパーク駐車場",
      "噴火湾パノラマパーク 駐車場",
      "八雲 パノラマパーク駐車場",
      "パノラマパーク停車場",
    ],
  },
  {
    id: "yakumo-pa",
    name: "八雲PA",
    // 道央自動車道 八雲パーキングエリア（上下線共用，和噴火湾パノラマパーク相連）；
    // 座標取自 OpenStreetMap 的休息區設施位置。
    latitude: 42.226488,
    longitude: 140.311711,
    displayName: "北海道二海郡八雲町（道央自動車道 八雲PA）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "八雲休息區",
      "八雲 休息區",
      "八雲休息站",
      "八雲PA",
      "八雲 PA",
      "八雲パーキングエリア",
      "八雲 パーキングエリア",
      "道央自動車道 八雲PA",
      "道央道 八雲PA",
      "Yakumo PA",
      "Yakumo Parking Area",
    ],
  },
  {
    id: "shizukari-pa-down",
    name: "静狩PA（下り）",
    // 道央自動車道 静狩パーキングエリア 下り線（長万部町静狩，往函館方向）；
    // 座標取自 OpenStreetMap「静狩PA (下り)」休息區設施中心，上り線在其南側約 80 公尺。
    latitude: 42.563634,
    longitude: 140.394016,
    displayName: "北海道山越郡長万部町静狩（道央自動車道 静狩PA 下り）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "静狩休息站（下行）",
      "静狩休息站(下行)",
      "静狩休息站 下行",
      "静狩休息站下行",
      "静狩休息區（下行）",
      "静狩休息區 下行",
      "靜狩休息站（下行）",
      "靜狩休息站 下行",
      "静狩パーキングエリア（下り）",
      "静狩パーキングエリア(下り)",
      "静狩パーキングエリア 下り",
      "静狩パーキングエリア下り",
      "静狩休息站（下行） 静狩パーキングエリア（下り）",
      "静狩PA（下り）",
      "静狩PA(下り)",
      "静狩PA 下り",
      "静狩PA（下行）",
      "静狩PA(下行)",
      "静狩PA 下行",
      "静狩PA下行",
      "静狩PA下り",
      "道央自動車道 静狩PA 下り",
      "Shizukari PA",
      "Shizukari Parking Area",
    ],
  },
  {
    id: "shizukari-pa-up",
    name: "静狩PA（上り）",
    // 道央自動車道 静狩パーキングエリア 上り線（長万部町静狩，往札幌方向）；
    // 座標取自 OpenStreetMap「静狩PA (上り)」休息區設施中心，下り線在其北側約 80 公尺。
    latitude: 42.562891,
    longitude: 140.393968,
    displayName: "北海道山越郡長万部町静狩（道央自動車道 静狩PA 上り）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "静狩休息站（上行）",
      "静狩休息站(上行)",
      "静狩休息站 上行",
      "静狩休息站上行",
      "静狩休息區（上行）",
      "静狩休息區 上行",
      "靜狩休息站（上行）",
      "靜狩休息站 上行",
      "静狩パーキングエリア（上り）",
      "静狩パーキングエリア(上り)",
      "静狩パーキングエリア 上り",
      "静狩パーキングエリア上り",
      "静狩休息站（上行） 静狩パーキングエリア（上り）",
      "静狩PA（上り）",
      "静狩PA(上り)",
      "静狩PA 上り",
      "静狩PA（上行）",
      "静狩PA(上行)",
      "静狩PA 上行",
      "静狩PA上行",
      "静狩PA上り",
      "道央自動車道 静狩PA 上り",
    ],
  },
  {
    id: "makkari-yotei-nature-park",
    name: "羊蹄山自然公園",
    // 真狩村側山腳的羊蹄山自然公園（不是羊蹄山山頂）；座標取自 OpenStreetMap
    // 「羊蹄自然公園入口」（node 13591297541），緊鄰入口停車場（way 429221850），
    // 羊蹄の湧き水南方約 150 公尺。
    latitude: 42.781859,
    longitude: 140.778653,
    displayName: "北海道虻田郡真狩村社（羊蹄山自然公園 入口）",
    types: ["park", "tourist_attraction", "point_of_interest", "establishment"],
    aliases: [
      "羊蹄山自然公園",
      "羊蹄自然公園",
      "羊蹄山自然公園入口",
      "羊蹄自然公園入口",
      "真狩 羊蹄山自然公園",
      "羊蹄山自然公園（真狩）",
      "Mount Yotei Nature Park",
      "Mt. Yotei Nature Park",
      "Mt Yotei Nature Park",
      "Yotei Nature Park",
    ],
  },
  {
    id: "makkari-campground-parking",
    name: "真狩キャンプ場 駐車場",
    // 羊蹄山自然公園真狩キャンプ場（真狩村社）的停車場，營地南側；
    // 座標取自 OpenStreetMap 停車場（way 1022480686）中心。
    latitude: 42.794214,
    longitude: 140.786192,
    displayName: "北海道虻田郡真狩村社（羊蹄山自然公園真狩キャンプ場 駐車場）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "真狩キャンプ場 駐車場",
      "真狩キャンプ場駐車場",
      "真狩キャンプ場",
      "羊蹄山自然公園真狩キャンプ場",
      "羊蹄山自然公園 真狩キャンプ場",
      "羊蹄山自然公園真狩キャンプ場 駐車場",
      "真狩露營場停車場",
      "真狩露營場 停車場",
      "真狩露營場",
      "Makkari Campground Parking",
    ],
  },
  {
    id: "makkari-yotei-climbers-parking",
    name: "登山者用駐車場（羊蹄山 真狩コース）",
    // 羊蹄山真狩コース登山口旁、真狩キャンプ場內的登山者專用停車場（免費）；
    // 座標取自 OpenStreetMap 緊鄰「羊蹄山真狩コース登山口」的停車場（way 429221871）中心，
    // 在キャンプ場駐車場西北方約 100 公尺。
    latitude: 42.794679,
    longitude: 140.785176,
    displayName: "北海道虻田郡真狩村社（羊蹄山 真狩コース登山口 登山者用駐車場）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "真狩キャンプ場 駐車場、登山者用駐車場",
      "登山者用駐車場",
      "登山者用 駐車場",
      "登山者専用駐車場",
      "真狩 登山者用駐車場",
      "真狩キャンプ場 登山者用駐車場",
      "羊蹄山 登山者用駐車場",
      "羊蹄山真狩コース登山口",
      "羊蹄山 真狩コース 登山口",
      "真狩コース登山口",
      "真狩登山口",
      "真狩登山口駐車場",
      "真狩登山口 駐車場",
      "羊蹄山真狩登山口",
      "羊蹄山 真狩登山口",
      "羊蹄山真狩登山口停車場",
      "真狩登山口停車場",
      "登山者停車場",
    ],
  },
  {
    id: "makkari-river-park-parking",
    name: "真狩川河川公園駐車場",
    // 公園（OpenStreetMap「真狩河川敷公園」，真狩村真狩）東側緊鄰的停車場；
    // 座標取自 OpenStreetMap 的停車場位置，道の駅 真狩フラワーセンター往北約 300 公尺。
    latitude: 42.765551,
    longitude: 140.803034,
    displayName: "北海道虻田郡真狩村真狩（真狩川河川公園 駐車場）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "真狩川河川公園駐車場",
      "真狩川河川公園 駐車場",
      "真狩川河川公園",
      "真狩河川公園",
      "真狩河川公園駐車場",
      "真狩河川敷公園",
      "真狩河川敷公園駐車場",
      "真狩川 河川公園",
      "Makkari River Park",
      "Makkari River Park Parking",
    ],
  },
  {
    id: "onuma-park-south-parking",
    name: "大沼公園 南駐車場",
    // Mapcode 86 815 504*56（使用者提供）。
    latitude: 41.981988,
    longitude: 140.669779,
    displayName: "北海道亀田郡七飯町大沼町（大沼公園 南駐車場）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "大沼公園 南駐車場",
      "大沼公園南駐車場",
      "大沼 南駐車場",
      "大沼南駐車場",
      "大沼公園 駐車場",
      "大沼公園駐車場",
      "駐車場 大沼公園",
      "Lake Ōnuma South parking lot",
      "Lake Onuma South parking lot",
      "Lake Ōnuma South parking lot 大沼公園 南駐車場",
      "Lake Onuma South parking lot 大沼公園 南駐車場",
      "Lake Ōnuma South parking lot. 大沼公園 南駐車場",
      "Lake Onuma South parking lot. 大沼公園 南駐車場",
      "Onuma Park South Parking",
    ],
  },
  {
    id: "goryokaku-park-hakodate",
    name: "五稜郭公園",
    // 免費地圖搜「五稜郭公園」也會回長野縣佐久市的同名公園；座標取自 OpenStreetMap 的函館五稜郭公園（五稜郭町44）。
    latitude: 41.7969,
    longitude: 140.757156,
    displayName: "北海道函館市五稜郭町44（特別史跡 五稜郭跡）",
    types: ["park", "tourist_attraction", "point_of_interest", "establishment"],
    aliases: [
      "五稜郭公園",
      "五稜郭",
      "五稜郭 函館",
      "函館 五稜郭",
      "函館五稜郭",
      "五稜郭公園 函館",
      "函館 五稜郭公園",
      "函館五稜郭公園",
      "五稜郭跡",
      "特別史跡五稜郭跡",
      "Goryokaku",
      "Goryokaku Park",
      "Fort Goryokaku",
    ],
  },
  {
    id: "hakodate-onuma-prince-hotel",
    name: "函館大沼プリンスホテル",
    // Mapcode 86 842 884*05，取自 japanmapcode.com 的搜尋結果。
    latitude: 41.994023,
    longitude: 140.642065,
    displayName: "北海道亀田郡七飯町西大沼温泉（函館大沼王子大飯店）",
    types: ["lodging", "point_of_interest", "establishment"],
    aliases: [
      "函館大沼プリンスホテル",
      "大沼プリンスホテル",
      "函館大沼王子大飯店",
      "函館大沼王子飯店",
      "大沼王子大飯店",
      "大沼王子飯店",
      "函館大沼王子酒店",
      "大沼王子酒店",
      "Hakodate Onuma Prince Hotel",
      "Onuma Prince Hotel",
    ],
  },
  {
    id: "sakuo-to-mochiko-goryokaku",
    name: "サク男ともち子",
    // 地址取自店家在 X 的開店公告（五稜郭町30-16 2F，ラッキーピエロ隣）；座標取自國土地理院地址搜尋。
    latitude: 41.794109,
    longitude: 140.753098,
    displayName: "北海道函館市五稜郭町30-16 2F（五稜郭塔附近，ラッキーピエロ隔壁）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "クレープ スイーツ",
    aliases: [
      "サク男ともち子",
      "サク男 と もち子",
      "サク男ともち子 函館",
      "サク男ともち子 五稜郭",
      "函館 サク男ともち子",
      "五稜郭 サク男ともち子",
      "サク男ともち子 可麗餅",
    ],
  },
  {
    id: "goryokaku-tourist-parking-hakodate",
    name: "函館市五稜郭観光駐車場",
    // 地址取自 odekake7.net 的停車場介紹（五稜郭町27-7）；座標取自國土地理院地址搜尋。
    latitude: 41.796986,
    longitude: 140.753189,
    displayName: "北海道函館市五稜郭町27-7（五稜郭塔走路約2分鐘）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "函館市五稜郭観光駐車場",
      "五稜郭観光駐車場",
      "函館 五稜郭観光駐車場",
      "五稜郭 観光駐車場",
      "五稜郭觀光停車場",
      "五稜郭停車場",
      "五稜郭 駐車場",
      "五稜郭駐車場",
    ],
  },
  {
    id: "hakodate-nanae-snow-park",
    name: "函館七飯スノーパーク",
    // 地址取自 rurubu／Mapple（七飯町東大沼666）；座標是山腳纜車站旁的雪場餐廳大樓
    // （OpenStreetMap node 11804975770），使用者在地圖上指定的位置。
    latitude: 41.987272,
    longitude: 140.747872,
    displayName: "北海道亀田郡七飯町東大沼666（函館七飯滑雪場 山腳大樓）",
    types: ["point_of_interest", "establishment"],
    aliases: [
      "函館七飯スノーパーク",
      "七飯スノーパーク",
      "函館七飯滑雪場",
      "七飯滑雪場",
      "函館七飯雪場",
      "Hakodate Nanae Snow Park",
      "Nanae Snow Park",
    ],
  },
  {
    id: "kobe-sumibi-yakiniku-buzz-hakodate",
    name: "神戸炭火焼肉 BUZZ 函館本店",
    // 地址取自 Tabelog／楽天ぐるなび（湯川町3丁目28-19 1F，湯の川站走路2分鐘）；座標取自國土地理院地址搜尋，與 Mapion 一致。
    latitude: 41.781132,
    longitude: 140.792023,
    displayName: "北海道函館市湯川町3丁目28-19 1F（市電湯の川站附近）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "焼肉 神戸牛",
    aliases: [
      "神戸炭火焼肉 BUZZ 函館本店",
      "神戸炭火焼肉 BUZZ",
      "神戸炭火焼肉BUZZ",
      "BUZZ 函館本店",
      "Kobe Sumibi Yakiniku BUZZ",
      "Kobe Sumibi Yakiniku BUZZ 函館本店",
      "Kobe Sumibi Yakiniku BUZZ Buzz 函館本店",
      "Kobe Sumibi Yakiniku Buzz Hakodate",
    ],
  },
  {
    id: "ajisenma-hakodate",
    name: "炭火焼肉 味千磨",
    // 地址取自楽天ぐるなび（梁川町8-9）；座標取自國土地理院地址搜尋。週二公休。
    latitude: 41.788158,
    longitude: 140.743958,
    displayName: "北海道函館市梁川町8-9",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "焼肉 黒毛和牛 yakiniku",
    aliases: [
      "炭火焼肉 味千磨",
      "炭火焼肉味千磨",
      "黒毛和牛と炭火焼肉 味千磨",
      "味千磨",
      "味千磨 函館",
      "Sumibi Yakiniku Ajisenma",
      "Ajisenma",
    ],
  },
  {
    id: "mega-donki-hakodate",
    name: "MEGAドン・キホーテ 函館店",
    // 地址取自 KIRIN 合作店家清單與店內商家頁面（美原1-7-1）；座標取自
    // OpenStreetMap 的店家位置，和 Fashion Press 的地圖一致。
    latitude: 41.813309,
    longitude: 140.756333,
    displayName: "北海道函館市美原1-7-1（MEGA唐吉訶德 函館店）",
    types: ["store", "point_of_interest", "establishment"],
    aliases: [
      "MEGA唐吉訶德 函館店MEGAドン・キホーテ 函館店",
      "MEGA唐吉訶德 函館店 MEGAドン・キホーテ 函館店",
      "MEGAドン・キホーテ 函館店",
      "MEGAドン・キホーテ函館店",
      "MEGA ドン・キホーテ 函館店",
      "MEGAドンキ 函館",
      "MEGAドンキ函館店",
      "ドン・キホーテ 函館店",
      "ドン・キホーテ函館店",
      "ドンキ 函館",
      "MEGA唐吉訶德 函館店",
      "MEGA唐吉訶德函館店",
      "MEGA唐吉訶德",
      "唐吉訶德 函館店",
      "唐吉訶德 函館",
      "MEGA唐吉訶德 函館",
      "MEGA唐吉軻德 函館",
      "MEGA唐吉軻德 函館店",
      "MEGA唐吉軻德",
      "唐吉軻德 函館",
      "唐吉軻德 函館店",
      "MEGAドン・キホーテ 函館",
      "ドン・キホーテ 函館",
      "MEGAドンキ",
      "Don Quijote 函館",
      "Mega Don Quijote Hakodate",
      "MEGA Don Quijote Hakodate",
      "Don Quijote Hakodate",
    ],
  },
  {
    id: "lucky-pierrot-goryokaku-koenmae",
    name: "ラッキーピエロ 五稜郭公園前店",
    // 地址取自 icotto／LIVE JAPAN（五稜郭町30-14，五稜郭塔斜對面）；座標取自國土地理院地址搜尋。
    latitude: 41.794331,
    longitude: 140.753265,
    displayName: "北海道函館市五稜郭町30-14（五稜郭塔斜對面）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "ハンバーガー",
    aliases: [
      "ラッキーピエロ 五稜郭公園前店",
      "ラッキーピエロ五稜郭公園前店",
      "ラッキーピエロ 五稜郭",
      "幸運小丑 五稜郭",
      "幸運小丑漢堡 五稜郭",
      "Lucky Pierrot Goryokaku",
      "Lucky Pierrot Goryokaku Koen Mae",
    ],
  },
  {
    id: "gather-cafe-yuanshan",
    name: "Gather食聚咖啡",
    // 地址與座標取自 Google 地圖（員山鄉尚深路60巷29號）。
    latitude: 24.7159928,
    longitude: 121.7278666,
    displayName: "宜蘭縣員山鄉七賢村尚深路60巷29號 Gather食聚咖啡",
    types: ["cafe", "food", "point_of_interest", "establishment"],
    cuisine: "咖啡・甜點",
    aliases: [
      "Gather食聚咖啡",
      "Gather 食聚咖啡",
      "Gather食聚",
      "食聚咖啡",
      "Gather Cafe",
      "Gather咖啡",
    ],
  },
  {
    id: "paoma-historic-trail-park-parking-jiaoxi",
    name: "跑馬古道公園停車場",
    // 地址與座標取自 Google 地圖（德陽路174-1號），評論稱免費停車。
    latitude: 24.827839,
    longitude: 121.765548,
    displayName: "宜蘭縣礁溪鄉德陽村德陽路174-1號 跑馬古道公園停車場（免費）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "跑馬古道公園免費停車場",
      "跑馬古道公園停車場",
      "跑馬古道公園 停車場",
      "跑馬古道免費停車場",
    ],
  },
  {
    id: "yutian-grilled-sausage-jiaoxi",
    name: "玉田炭烤香腸",
    // 地址取自 bunnyann.tw（玉民路一段229-1號，全家旁）；座標取自 Google 地圖。
    latitude: 24.7980541,
    longitude: 121.7871967,
    displayName: "宜蘭縣礁溪鄉玉民路一段229-1號 玉田炭烤香腸（全家礁溪玉田店旁）",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "炭烤香腸",
    aliases: [
      "玉田炭烤香腸",
      "玉田碳烤香腸",
      "玉田烤香腸",
      "礁溪玉田炭烤香腸",
      "玉田香腸",
    ],
  },
  {
    id: "jiaoxi-sausage-uncle",
    name: "礁溪香腸伯",
    // 食尚玩家：五峰路跑馬古道口的路邊攤；座標取自 Google 地圖。
    latitude: 24.8273793,
    longitude: 121.7628529,
    displayName: "宜蘭縣礁溪鄉大忠村五峰路（跑馬古道口）礁溪香腸伯",
    types: ["restaurant", "food", "point_of_interest", "establishment"],
    cuisine: "烤香腸",
    aliases: [
      "礁溪香腸伯",
      "香腸伯",
      "跑馬古道香腸伯",
      "五峰路香腸伯",
    ],
  },
  {
    id: "denggao-forest-road-parking-yuanshan",
    name: "燈篙林道停車場",
    // Google 地圖「燈篙林道停車場（有洗手間）」，標示免費停車場；林道在員山鄉湖西村。
    latitude: 24.7630974,
    longitude: 121.6739504,
    displayName: "宜蘭縣員山鄉湖西村 燈篙林道停車場（免費，有洗手間）",
    types: ["parking", "point_of_interest", "establishment"],
    aliases: [
      "燈篙林道停車場",
      "燈篙林道停車場（有洗手間）",
      "燈篙林道停車場(有洗手間)",
      "燈篙林道 停車場",
      "燈篙林道免費停車場",
    ],
  },
];

const initialItems = [
  { id: "sample-1", text: "札幌市｜抵達後領取雪具，入住市區飯店", done: false },
  {
    id: "sample-2",
    text: "小樽市｜上午前往天狗山滑雪，傍晚逛運河",
    done: false,
  },
  { id: "sample-3", text: "二世古町｜安排一整天滑雪與溫泉", done: false },
];

const chineseVariantMap = {
  国: "國",
  场: "場",
  温: "溫",
  泽: "澤",
  沢: "澤",
  观: "觀",
  観: "觀",
  乐: "樂",
  楽: "樂",
  龙: "龍",
  竜: "龍",
  马: "馬",
  关: "關",
  関: "關",
  烧: "燒",
  焼: "燒",
  额: "額",
  額: "額",
  发: "發",
  發: "發",
  横: "橫",
  峡: "峽",
  増: "增",
  稲: "稻",
  嵐: "嵐",
};

const normalizeText = (text) =>
  // A dash standing alone between words (「Worldnet Car Rental ー 函館空港営業所」)
  // is a separator, not the katakana long vowel.
  // NFKC folds full-width letters and digits (「静狩ＰＡ上り」) into ASCII.
  [...text.normalize("NFKC").toLocaleLowerCase().replace(/(^|\s)[ー—–―-](?=\s|$)/gu, "$1")]
    .map((character) => chineseVariantMap[character] ?? character)
    .join("")
    .replace(
      /滑雪度假村|滑雪渡假村|滑雪場|滑雪场|スキー場|スキーリゾート|ski resort|ski area|snow resort|snow park/g,
      "",
    )
    .replace(/[\s・·｜|,，。/／()（）_\-－]/g, "");

const toJapaneseSearchText = (text) =>
  text.replace(
    /[國溫澤觀樂關燒發橫增稻]/g,
    (character) =>
      ({
        國: "国",
        溫: "温",
        澤: "沢",
        觀: "観",
        樂: "楽",
        關: "関",
        燒: "焼",
        發: "発",
        橫: "横",
        增: "増",
        稻: "稲",
      })[character],
  );

// 行程常寫成「中文名 日文名」，整串查不到時改查名稱的前後段。
const getNameFragments = (query) => {
  const words = query.split(/\s+/).filter(Boolean);
  const fragments = [];
  for (let length = words.length - 1; length >= 1; length -= 1) {
    fragments.push(words.slice(-length).join(" "), words.slice(0, length).join(" "));
  }
  return fragments.filter((fragment) => fragment.length >= 4);
};

// Names copied from Google Maps often run English and Japanese together
// (「FamilyMart; Onuma Park Interchange ファミリーマート 大沼公園インター店」);
// the map knows the place by its Japanese words alone.
const JAPANESE_WORD_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const getJapanesePart = (query) => {
  const words = query.split(/\s+/).filter(Boolean);
  const japaneseWords = words.filter(
    (word) => JAPANESE_WORD_PATTERN.test(word) && !/^[ー—–―]+$/u.test(word),
  );
  if (!japaneseWords.length || japaneseWords.length === words.length) return "";
  return japaneseWords.join(" ").replace(/[|｜;；,，]+$/u, "").trim();
};

const getGeocodeQueries = (text) => {
  const original = getLocationQuery(text).replace(/長谷川商店|长谷川商店/gu, "ハセガワストア");
  const japanesePart = getJapanesePart(original);
  const withoutType = original
    .replace(
      /(?:滑雪度假村|滑雪渡假村|滑雪場|滑雪场|雪場|雪场|飯店|酒店|旅館|民宿)$/u,
      "",
    )
    .trim();
  // Japanese airports are 「…空港」, so 「函館機場」 is searched as 「函館空港」.
  const airport = /(?:國際|国際)?(?:機場|机场)$/u.test(original)
    ? toJapaneseSearchText(original.replace(/(?:國際|国際)?(?:機場|机场)$/u, "空港"))
    : "";
  return [
    ...new Set(
      [
        original,
        japanesePart,
        airport,
        toJapaneseSearchText(original),
        withoutType,
        toJapaneseSearchText(withoutType),
        ...getNameFragments(original),
      ].filter(Boolean),
    ),
  ].slice(0, 8);
};

function findTownForText(text) {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  return (
    snowTowns.find((town) => {
      const candidates = [
        town.name,
        town.kana,
        ...(town.resorts ?? []),
        ...(townAliases[town.id] ?? []),
      ];
      return candidates.some((candidate) =>
        normalized.includes(normalizeText(candidate)),
      );
    }) ?? null
  );
}

function findKnownLocationForText(text) {
  return findNamedPlaceForText(text) ?? findTownForText(text);
}

// normalizeText drops words like スキー場, so 「グリーンピア大沼スキー場」 would
// equal the hotel 「グリーンピア大沼」. A stop that names a ski area must never
// take a lodging's fixed pin.
// Stops are often written 「喜らく餐廳」 or 「晚餐 喜らく」; the meal words are
// dropped so the name alone still finds its fixed pin instead of a same-named
// shop elsewhere in Japan.
const MEAL_WORDS_PATTERN =
  /餐廳|餐厅|餐館|餐馆|レストラン|早餐|午餐|晚餐|宵夜|用餐|吃飯|吃饭|ランチ|ディナー|restaurant|breakfast|lunch|dinner|[:：]/giu;

function findNamedPlaceForQuery(query) {
  const normalized = normalizeText(query);
  if (!normalized) return null;
  const withoutMealWords = normalized.replace(MEAL_WORDS_PATTERN, "");
  const namesSkiArea = SKI_AREA_PATTERN.test(query);
  return (
    namedPlaces.find(
      (place) =>
        !(namesSkiArea && place.types?.includes("lodging")) &&
        place.aliases.some((alias) => {
          const name = normalizeText(alias);
          return normalized === name || withoutMealWords === name;
        }),
    ) ?? null
  );
}

// A stop may list two names for one spot (「真狩キャンプ場 駐車場、登山者用駐車場」);
// when the whole text is not a known name, the first part that is wins.
const NAME_LIST_SEPARATOR = /[、，,；;]/u;
function findNamedPlaceForText(text) {
  const query = getLocationQuery(text);
  const place = findNamedPlaceForQuery(query);
  if (place || !NAME_LIST_SEPARATOR.test(query)) return place;
  for (const part of query.split(NAME_LIST_SEPARATOR)) {
    const partPlace = findNamedPlaceForQuery(part.trim());
    if (partPlace) return partPlace;
  }
  return null;
}

const getLocationQuery = (text) => text.split(/[｜|\n]/)[0].trim();

// A saved location belongs to the text it was found for; once the text
// changes it may point at a different place, so drop it.
const withItemText = (item, text) =>
  item.text === text ? item : { ...item, text, location: undefined };

// Resolve where an itinerary item is, preferring an unsaved draft over the
// saved text so a stale location never outlives an edit.
function resolveItemLocation(item, draftText) {
  const text = draftText ?? item.text;
  const savedLocation = text === item.text ? item.location : null;
  return findNamedPlaceForText(text) ?? savedLocation ?? findKnownLocationForText(text);
}

const getGeocodingErrorMessage = (error) =>
  ({
    "map-service-rate-limited": "地點搜尋太頻繁，請稍等一下再試一次。",
  })[error?.message] ?? "定位服務暫時無法使用，請稍後再試。";

// Each free-map request has its own timeout, but a long stop name tries up to
// eight queries against several services in turn, which could leave the stop
// showing 「定位中…」 for minutes. Past this deadline the search gives up as
// "not found" so the stop is queued for lookup instead.
const GEOCODE_DEADLINE_MS = 30000;
const withSearchDeadline = (search) =>
  Promise.race([
    search,
    new Promise((resolve) => window.setTimeout(() => resolve(null), GEOCODE_DEADLINE_MS)),
  ]);

function geocodeJapanesePlace(text) {
  const query = getLocationQuery(text);
  if (!query) return Promise.resolve(null);
  // The same name can be a different place in another country's planner.
  const country = getSearchCountry();
  const cacheKey = `${country === "japan" ? "" : `${country}:`}${query.toLocaleLowerCase()}`;
  try {
    const cache = JSON.parse(localStorage.getItem(GEOCODE_CACHE_KEY)) ?? {};
    // 只重用成功的定位；先前暫時失敗留下的 null 必須允許重新查詢。
    if (cache[cacheKey]) return Promise.resolve(cache[cacheKey]);
  } catch {
    // 快取損壞時直接重新查詢。
  }
  if (pendingGeocodes.has(cacheKey)) return pendingGeocodes.get(cacheKey);
  const task = withSearchDeadline((async () => {
    let location = null;
    const coordinates = findCoordinatesInText(text);
    if (coordinates) {
      const name = getLocationQuery(text).replace(/https?:\/\/\S+|-?\d+\.\d+\s*,\s*-?\d+\.\d+/g, "").trim();
      location = {
        id: `pin-${coordinates.latitude.toFixed(5)},${coordinates.longitude.toFixed(5)}`,
        name: name || "指定地點",
        ...coordinates,
        displayName: `${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}`,
        query: name,
        types: [],
        website: "",
      };
    }
    const japanesePart = getJapanesePart(getLocationQuery(text));
    for (const candidate of location ? [] : getGeocodeQueries(text)) {
      // The Japanese part of a mixed name is a complete name on its own, so it
      // is matched as one rather than as a short fragment of the whole.
      const fullName = candidate === japanesePart ? japanesePart : getLocationQuery(text);
      location = await searchJapanPlace(candidate, fullName);
      // The Japanese part is often just a branch (「函館空港営業所」), which other
      // companies share; keep only a place whose whole name the stop spells out.
      if (
        location &&
        candidate === japanesePart &&
        !normalizeText(getLocationQuery(text)).includes(normalizeText(location.name))
      ) {
        location = null;
      }
      if (location) break;
    }
    try {
      const cache = JSON.parse(localStorage.getItem(GEOCODE_CACHE_KEY)) ?? {};
      localStorage.setItem(
        GEOCODE_CACHE_KEY,
        JSON.stringify({ ...cache, [cacheKey]: location }),
      );
    } catch {
      // 無法使用 localStorage 時仍可完成本次定位。
    }
    return location;
  })());
  pendingGeocodes.set(cacheKey, task);
  task.then(
    () => pendingGeocodes.delete(cacheKey),
    () => pendingGeocodes.delete(cacheKey),
  );
  return task;
}

function makeItem(text = "") {
  return {
    id:
      globalThis.crypto?.randomUUID?.() ??
      `plan-${Date.now()}-${Math.random()}`,
    text,
    done: false,
  };
}

const makeVersionId = () =>
  `version-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const syncActiveVersionItems = (day, nextItems) => {
  if (!Array.isArray(day.versions) || !day.activeVersionId) {
    return { ...day, items: nextItems };
  }
  return {
    ...day,
    items: nextItems,
    versions: day.versions.map((version) =>
      version.id === day.activeVersionId
        ? { ...version, items: nextItems }
        : version,
    ),
  };
};

const repairLocatedItemText = (items = []) =>
  items.map((item) =>
    !item.text?.trim() && item.location?.name
      ? { ...item, text: item.location.name }
      : item,
  );

// Versions are labelled A, B, C… by position.
const versionLabel = (index) => String.fromCharCode(65 + index);

const normalizePlannerDay = (day) => ({
  ...day,
  date: day.date ?? "",
  items: repairLocatedItemText(day.items),
  ...(Array.isArray(day.versions)
    ? {
        versions: day.versions.map((version, index) => ({
          ...version,
          label: versionLabel(index),
          items: repairLocatedItemText(version.items),
        })),
      }
    : {}),
});

function PlannerTextInput({ value, onDraftChange }) {
  const [draft, setDraft] = useState(value);
  const focusedRef = useRef(false);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (!focusedRef.current) setDraft(value);
  }, [value]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [draft]);

  return (
    <textarea
      ref={textareaRef}
      rows="2"
      value={draft}
      placeholder="輸入行程"
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(event) => {
        const nextDraft = event.target.value;
        setDraft(nextDraft);
        onDraftChange(nextDraft);
      }}
      onBlur={() => {
        focusedRef.current = false;
      }}
    />
  );
}

const hasPlannerContent = (plannerDays) =>
  Array.isArray(plannerDays) && plannerDays.some(
    (day) =>
      Boolean(day.date) ||
      Boolean(day.expenses?.length) ||
      day.items?.some((item) => Boolean(item.text?.trim())),
  );

function formatItineraryDate(dateString, weekdayOnly = false) {
  if (!dateString) return weekdayOnly ? "" : "尚未設定";
  const date = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(date.getTime())) return weekdayOnly ? "" : dateString;
  // Just the day's character: 「三」, not 「星期三」.
  const weekday = "日一二三四五六"[date.getDay()];
  if (weekdayOnly) return weekday;
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日（${weekday}）`;
}

// A new day starts with no stops (add them with 增加行程), not a blank one.
const makeDay = (index, items = []) => ({
  id: `day-${index}`,
  label: `第 ${index} 天`,
  date: "",
  items,
});

function getInitialDays() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (
      Array.isArray(saved) &&
      saved.length &&
      saved.every((day) => Array.isArray(day.items))
    )
      return saved.map(normalizePlannerDay);
    const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY));
    return [
      makeDay(
        1,
        Array.isArray(legacy) && legacy.length ? legacy : initialItems,
      ),
      makeDay(2),
      makeDay(3),
    ];
  } catch {
    return [makeDay(1, initialItems), makeDay(2), makeDay(3)];
  }
}

// When no timetable connects two stops, give a rough figure instead of only
// pointing at Google Maps: trains and buses average about 50 km/h on the road
// distance, plus some 10 minutes of waiting and walking.
function estimateTransitTime(from, to) {
  const toRadians = (value) => (value * Math.PI) / 180;
  const a =
    Math.sin(toRadians(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(toRadians(to.longitude - from.longitude) / 2) ** 2;
  const roadDistance = Math.max(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.28, 1);
  const minutes = Math.max(Math.round(((roadDistance / 50) * 60 + 10) / 5) * 5, 10);
  const hours = Math.floor(minutes / 60);
  return hours
    ? `${hours} 小時${minutes % 60 ? ` ${minutes % 60} 分鐘` : ""}`
    : `${minutes} 分鐘`;
}

function estimateRoadTrip(from, to) {
  const earthRadiusKm = 6371;
  const toRadians = (value) => (value * Math.PI) / 180;
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  const straightDistance =
    earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const roadDistance = Math.max(straightDistance * 1.28, 1);
  const minutes = Math.max(Math.round((roadDistance / 52) * 60 + 8), 5);
  return {
    distance: `約 ${Math.round(roadDistance)} 公里`,
    duration:
      minutes >= 60
        ? `約 ${Math.floor(minutes / 60)} 小時 ${minutes % 60 || ""} 分鐘`.replace("  分鐘", "")
        : `約 ${minutes} 分鐘`,
  };
}

function estimateFlightTime(from, to) {
  const earthRadiusKm = 6371;
  const toRadians = (value) => (value * Math.PI) / 180;
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  const distance = earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const hours = Math.max(Math.round((distance / 750 + 0.35) * 2) / 2, 0.5);
  return `約 ${Number.isInteger(hours) ? hours : hours.toFixed(1)} 小時`;
}

const FLIGHT_NOTE_PATTERN = /航班|班機|飛機|航空|搭機|flight|airline/iu;
const DRIVING_NOTE_PATTERN = /開車|自駕|自驾|駕車|驾车|開車前往|租車|租车|還車|还车|還租車|还租车|drive|driving|car\b/iu;
const TRANSIT_NOTE_PATTERN = /搭車|電車|火車|巴士|公車|客運|新幹線|地鐵|捷運|機捷|高鐵|台鐵|臺鐵|輕軌|列車|\b(?:JR|MRT|HSR|train|bus|transit)\b/iu;
const EXPLICIT_TRANSIT_NOTE_PATTERN = /搭車|電車|火車|巴士|公車|客運|新幹線|地鐵|捷運|機捷|高鐵|台鐵|臺鐵|輕軌|列車|\b(?:MRT|HSR|train|bus|transit)\b/iu;
const WALKING_NOTE_PATTERN = /走路|步行|徒步|散步|walk(?:ing)?/iu;

// A stop's note can name the road to the next stop (「走自動車道」,
// 「走97號公路」); the driving route is then sent through these points, in
// order. They are set for the trip north from 静狩PA: left alone, the route
// server U-turns at 長万部IC and follows the coast on 国道37號 instead of
// staying on 道央道 to 豊浦IC.
const DOO_EXPRESSWAY_TOYOURA = { latitude: 42.6414, longitude: 140.5213 };
const ROUTE_VIA_NOTES = [
  {
    pattern: /自動車道|自动车道|道央道/u,
    via: [DOO_EXPRESSWAY_TOYOURA],
  },
  {
    // 道道97號（豊浦京極線）, reached from 道央道 at 豊浦IC.
    pattern: /(?:道道|公路|國道|国道|縣道|县道|走|經|经|via)\s*97\s*(?:號|号|線|线)?|97\s*(?:號|号)|豊浦京極線|豐浦京極線/iu,
    via: [DOO_EXPRESSWAY_TOYOURA, { latitude: 42.6583, longitude: 140.7472 }],
  },
];
// Only for legs that start near those points (about 30 km), so the same
// words in another trip's note never pull its route to 豊浦.
const ROUTE_VIA_MAX_DEGREES = 0.3;
function getRouteVia(note = "", from) {
  const points = [
    ...new Set(ROUTE_VIA_NOTES.filter(({ pattern }) => pattern.test(note)).flatMap(({ via }) => via)),
  ];
  const [first] = points;
  if (!first || !from) return [];
  const near =
    Math.hypot(first.latitude - from.latitude, first.longitude - from.longitude) <= ROUTE_VIA_MAX_DEGREES;
  return near ? points : [];
}

function makeGoogleDirectionsUrl(from, to, travelMode) {
  const parameters = new URLSearchParams({
    api: "1",
    origin: `${from.latitude},${from.longitude}`,
    destination: `${to.latitude},${to.longitude}`,
    travelmode: travelMode,
  });
  return `https://www.google.com/maps/dir/?${parameters}`;
}

function DrivingCarIcon() {
  return (
    <svg className="planner-driving-car-icon" viewBox="0 0 48 48" aria-hidden="true">
      <path className="car-body" d="M4 27h5l7-13h18l9 13h1c2 0 3 2 3 4v7H2v-8c0-2 1-3 2-3z" />
      <path className="car-window" d="M18 17h6v10H12zM27 17h6l7 10H27z" />
      <path className="car-detail" d="M5 32h5M42 32h4M17 31h14" />
      <circle className="car-wheel" cx="13" cy="38" r="5" />
      <circle className="car-hub" cx="13" cy="38" r="2" />
      <circle className="car-wheel" cx="37" cy="38" r="5" />
      <circle className="car-hub" cx="37" cy="38" r="2" />
    </svg>
  );
}

function TransitTrainIcon() {
  return (
    <svg className="planner-transit-train-icon" viewBox="0 0 48 48" aria-hidden="true">
      <path className="train-body" d="M10 6c8-3 20-3 28 0l3 27c0 4-3 7-7 7H14c-4 0-7-3-7-7z" />
      <path className="train-window" d="M13 11h22l2 14H11z" />
      <path className="train-detail" d="M12 30h5m14 0h5M17 40l-6 6m20-6 6 6M16 46h16" />
      <circle className="train-light" cx="15" cy="32" r="2.5" />
      <circle className="train-light" cx="33" cy="32" r="2.5" />
    </svg>
  );
}

function FlightPlaneIcon() {
  return (
    <svg className="planner-flight-plane-icon" viewBox="0 0 48 48" aria-hidden="true">
      <path className="plane-body" d="M9 25 32 13l10 3 3 5-18 15-14 1-6-6z" />
      <path className="plane-body plane-wing" d="m24 25 22 7-2 4-22-4zM18 24 6 14l-4 2 11 14z" />
      <path className="plane-body" d="m37 17 5-12 3 2-2 14z" />
      <path className="plane-window" d="m23 19 7-4 8 3-12 7z" />
      <path className="plane-accent" d="m8 26 5-3 6 3 1 5-4 5-5 1-4-6z" />
      <path className="plane-detail" d="M6 18 4 40M1 16l9 26M28 35l-2 7" />
      <circle className="plane-wheel" cx="25" cy="43" r="4" />
      <circle className="plane-wheel-hub" cx="25" cy="43" r="1.5" />
    </svg>
  );
}

function WalkingIcon() {
  // A still picture of the footsteps (no animation).
  return (
    <span className="planner-walking-icon" aria-hidden="true">
      <img className="walking-steps" src={walkingStepsIcon} alt="" />
    </span>
  );
}

// How a stop's note says to reach the next stop: "flight", "walking",
// "transit" or "driving" (the default).
function getTravelMode(note = "") {
  if (FLIGHT_NOTE_PATTERN.test(note)) return "flight";
  if (WALKING_NOTE_PATTERN.test(note)) return "walking";
  // A clear 「搭車」 instruction overrides incidental place-name words such as
  // "Rent-a-Car". Conversely, an explicit 「開車」 remains self-driving even
  // when the hotel name contains "JR".
  if (EXPLICIT_TRANSIT_NOTE_PATTERN.test(note)) return "transit";
  if (DRIVING_NOTE_PATTERN.test(note)) return "driving";
  return TRANSIT_NOTE_PATTERN.test(note) ? "transit" : "driving";
}

// The road or rail shape of a leg for the route map. Without a timetable or
// footpath match the road route stands in; flights and legs with no route at
// all are drawn straight.
function getTravelPath(segment, mode) {
  if (mode === "flight") return null;
  const path = [segment?.[mode]?.path, segment?.driving?.path].find(
    (candidate) => candidate?.length > 1,
  );
  return path ?? null;
}

const makeMenuEntry = (name = "", price = "", original = "") => ({
  id: globalThis.crypto?.randomUUID?.() ?? `menu-${Date.now()}-${Math.random()}`,
  name,
  original,
  price,
});

// The device's own calendar date, 「YYYY-MM-DD」, names each day's backup.
const getLocalDateKey = (date = new Date()) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

const downloadBackupFile = (backup) => {
  const { savedAt, ...data } = backup;
  const blob = new Blob(
    [JSON.stringify({ ...data, savedAt: savedAt?.toISOString?.() ?? null }, null, 2)],
    { type: "application/json" },
  );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `世界旅圖行程備份-${backup.id}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
};

// Prices are shown in whole yen; a price typed to the sen, e.g. ¥619.92,
// is rounded to the nearest yen.
// The language a menu's original names are written in, per country
// (Switzerland and Canada have several; their most common one is used).
const MENU_ORIGINAL_LANG = {
  japan: "ja", taiwan: "zh-Hant", iceland: "is", norway: "no", finland: "fi",
  netherlands: "nl", france: "fr", switzerland: "de", newZealand: "en", canada: "en",
};

// Each country's menu shows prices in its own currency.
const menuCurrency = countryCurrency;
const formatMenuPrice = (price, country = "japan") => {
  const digits = String(price ?? "").replace(/[^\d.]/g, "");
  const value = Math.round(Number(digits));
  if (!digits || !Number.isFinite(value)) return "";
  const { prefix = "", suffix = "", locale } = menuCurrency(country);
  return `${prefix}${value.toLocaleString(locale)}${suffix}`;
};

// Menus read from photos of the shop's own menu board, shown for any stop at
// that shop until the traveller saves a menu of their own.
// A plain string in `rows` starts a category; the items after it carry it,
// and the menu shows a heading wherever the category changes.
const makePresetMenu = (prefix, rows) => {
  let category = "";
  const items = [];
  rows.forEach((row) => {
    if (typeof row === "string") {
      category = row;
      return;
    }
    const [rawName, original, price] = row;
    // A leading 👍 marks one of the shop's most popular items; the menu shows
    // a thumbs-up in place of the bowl instead of keeping it in the name.
    const popular = rawName.startsWith("👍");
    items.push({
      id: `${prefix}-${items.length + 1}`,
      name: popular ? rawName.replace(/^👍\s*/u, "") : rawName,
      original,
      price,
      ...(popular && { popular: true }),
      ...(category && { category }),
    });
  });
  return items;
};

const PRESET_MENUS = [
  {
    // Gather食聚咖啡 (員山), from its 「留一個胃給甜點」 dessert board; prices in NT$.
    // 👍 marks the three most recommended in reviews (bunnyann.tw, yam.com,
    // Marie Claire): 水果千層, 藍莓山山派, 抹茶千層.
    pattern: /gather|食聚/iu,
    menu: makePresetMenu("gather-cafe", [
      "千層蛋糕 Mille Crepe",
      ["👍 水果千層", "", "230"],
      ["👍 抹茶千層", "", "190"],
      ["栗秋千層", "", "190"],
      ["巧克力千層", "", "190"],
      ["芋泥千層", "", "175"],
      ["提拉千層", "", "175"],
      ["巧娜千層", "", "175"],
      "甜派 Sweet Pie",
      ["👍 藍莓山山派", "", "160"],
      ["蘋果奶酥派", "", "160"],
      ["優果橙", "", "160"],
      ["焦糖核桃派", "", "145"],
      ["藍莓乳酪派", "", "135"],
      ["蕾夢派", "", "145"],
      "旅行蛋糕 Travel cake",
      ["阿嬤的初戀", "", "100"],
      ["經典布朗尼", "", "140"],
      ["邪惡肉桂捲", "", "100"],
      ["招牌司康", "", "45"],
      ["1oz 抹醬加購（乳酪醬／果醬）", "", "10"],
      ["冰淇淋加購（布朗尼必加）", "", "30"],
    ]),
  },
  {
    // 玉田炭烤香腸 (礁溪玉民路), from the stall's own board; prices in NT$.
    // Not plain 「玉田」, which would also catch 全家礁溪玉田店.
    pattern: /玉田[炭碳]?烤香腸|玉田香腸/u,
    menu: makePresetMenu("yutian-grilled-sausage", [
      ["👍 碳烤香腸（1 支）", "", "35"],
      ["碳烤香腸（3 支）", "", "100"],
      ["生香腸（1 斤）", "", "210"],
      ["辣椒醬（大瓶）", "", "140"],
      ["辣椒醬（中瓶）", "", "100"],
      ["辣椒醬（小瓶）", "", "80"],
    ]),
  },
  {
    // 礁溪香腸伯 (五峰路跑馬古道口), from the stall's own board; prices in NT$.
    pattern: /香腸伯/u,
    menu: makePresetMenu("jiaoxi-sausage-uncle", [
      ["👍 香腸（嚴選豬肉・炭火烘烤）", "", "45"],
      ["糯米腸（古早味）", "", "30"],
      ["大腸包小腸（一組）", "", "80"],
      ["甜不辣（每日限量十串，週二至週五供應）", "", "30"],
    ]),
  },
  {
    // Pylsuvagninn (Selfoss hot dog stand), from its own board; prices in ISK.
    pattern: /pylsuvagn/iu,
    menu: makePresetMenu("pylsuvagninn", [
      ["👍 熱狗", "Pylsa", "800"],
      ["👍 煎熱狗", "Steikt pylsa", "800"],
      ["👍 法式熱狗", "Frönsk pylsa", "920"],
      ["培根熱狗", "Beikon pylsa", "960"],
      ["單點香腸", "Stök pylsa", "360"],
      ["熱狗麵包", "Pylsubrauð", "440"],
      ["法國麵包", "Franskt brauð", "560"],
      ["汽水", "Gos", "400"],
      ["熱狗＋汽水套餐", "Pylsa og gos", "1200"],
      ["法式熱狗＋汽水套餐", "Frönsk pylsa og gos", "1320"],
    ]),
  },
  {
    pattern: /サク男ともち子|saku\s*o\s*to\s*mochiko/iu,
    menu: makePresetMenu("sakuo-mochiko", [
      ["👍 逞強焦糖可麗餅（人氣 No.1）", "強がり焦がし", "980"],
      ["👍 腮紅草莓可麗餅（人氣 No.2）", "頬紅いちご", "1080"],
      ["👍 午後生起司可麗餅（人氣 No.3）", "午後のレアチーズ", "980"],
      ["初戀香蕉可麗餅（人氣 No.4）", "初恋バナナ", "880"],
    ]),
  },
  {
    // Tax-included prices from the store's menu dated 2025-04-21, rounded to the yen.
    pattern: /ハセガワストア|hasegawa\s*store|長谷川商店|长谷川商店/iu,
    menu: makePresetMenu("hasegawa-store", [
      ["👍 烤雞肉串便當（小）", "やきとり弁当（小）", "620"],
      ["烤雞肉串便當（中）", "やきとり弁当（中）", "741"],
      ["烤雞肉串便當（大）", "やきとり弁当（大）", "851"],
      ["烤雞肉串便當（迷你）", "やきとり弁当ミニ", "500"],
      ["烤雞肉串便當・蔬菜綜合", "やきとり弁当 野菜ミックス", "610"],
      ["烤雞肉串便當・綜合口味", "やきとり弁当 バラエティ", "741"],
      ["烤雞肉串便當 W（醬汁豬肉＋鹽味豬五花）", "やきとり弁当W", "730"],
      ["👍 雞肉丸便當", "つくね弁当", "610"],
      ["👍 烤便當棒（1 支）", "やき弁棒", "180"],
      ["加點：起司醬", "チーズソース", "60"],
      ["加點：溫泉蛋", "温泉玉子", "52"],
      ["豬舌串", "豚タン", "140"],
      ["豬心串", "豚ハツ", "140"],
      ["豬肝串", "豚レバー", "140"],
      ["豬肉串", "豚精肉", "140"],
      ["豬五花串", "豚カルビ", "140"],
      ["起司豬肉串", "豚チーズ", "180"],
      ["雞肉串", "とり肉", "140"],
      ["雞皮串", "とり皮", "140"],
      ["合鴨肉丸串", "合鴨つくね", "140"],
      ["雞軟骨串", "とり軟骨", "150"],
      ["雞胗串", "とり砂肝", "150"],
      ["雞屁股串", "ぽんぽち", "140"],
      ["蒜味雞腿肉串", "ニンニクとりもも串", "140"],
      ["雞脖子肉串", "せせり串", "140"],
      ["蔬菜串", "野菜串", "180"],
    ]),
  },
  {
    // Dine-in board and takeaway bento list from photos of the shop's menus;
    // prices include tax. Prices cut off in the photo are left blank.
    pattern: /(?:神戸|神戶|kobe|炭火|sumibi|焼肉|燒肉|yakiniku)[^｜|]*buzz|buzz[^｜|]*(?:焼肉|燒肉|yakiniku)/iu,
    menu: makePresetMenu("kobe-buzz", [
      ["心臟生魚片（牛心刺身）", "ハート刺し", "1010"],
      ["千層肚生魚片（センマイ刺身）", "センマイ刺し", "1010"],
      ["半熟牛排韓式生拌牛肉", "レアステーキユッケ", "1140"],
      ["炙燒和牛腹肉刺身", "炙り和牛トロ刺し", "1440"],
      ["👍 鹽味牛舌（人氣）", "塩タン", "1320"],
      ["👍 神戶牛五花（人氣）", "神戸牛カルビ", "1680"],
      ["👍 和牛橫膈膜（人氣）", "和牛ハラミサガリ", "1790"],
      ["特選三種拼盤（菲力・三角肩・臀肉或腹脇肉）", "特選三種盛", "3780"],
      ["神戶牛三種拼盤", "神戸牛三種盛", "4290"],
      ["紅肉三種拼盤", "赤身三種盛", "2890"],
      ["外帶・橫膈膜牛排便當 120g", "ハラミステーキ弁当 120g", "1544"],
      ["外帶・橫膈膜牛排便當 150g", "ハラミステーキ弁当 150g", "1836"],
      ["外帶・橫膈膜（サガリ）牛排便當 120g", "サガリステーキ弁当 120g", "1728"],
      ["外帶・橫膈膜（サガリ）牛排便當 150g", "サガリステーキ弁当 150g", "1998"],
      ["外帶・和牛紅肉牛排便當 120g", "和牛赤身肉ステーキ弁当 120g", "2246"],
      ["外帶・和牛里肌牛排便當 120g", "和牛ロースステーキ弁当 120g", "2376"],
      ["外帶・特選菲力牛排便當 120g", "特選フィレステーキ弁当 120g", "4136"],
      ["外帶・神戶牛牛排便當 120g", "神戸牛ステーキ弁当 120g", "3132"],
      ["外帶・和牛五花＋鹽味牛舌便當（普通，鹽或醬）", "和牛カルビと塩タン弁当・並", "1587"],
      ["外帶・和牛五花＋鹽味牛舌便當（大，鹽或醬）", "和牛カルビと塩タン弁当・大", "1922"],
      ["外帶・橫膈膜＋鹽味牛舌便當（普通，鹽或醬）", "サガリと塩タン弁当・並", "1706"],
      ["外帶・橫膈膜＋鹽味牛舌便當（大，鹽或醬）", "サガリと塩タン弁当・大", "2008"],
      ["外帶・和牛五花＋橫膈膜燒肉便當（鹽或醬）", "和牛カルビとサガリの焼肉弁当", "1609"],
      ["外帶・神戶牛五花＋鹽味牛舌便當（普通，鹽或醬）", "神戸牛カルビと塩タン弁当・並", "1922"],
      ["外帶・神戶牛五花＋鹽味牛舌便當（大，鹽或醬）", "神戸牛カルビと塩タン弁当・大", "2311"],
      ["外帶・和牛五花便當 120g（照片看不到價格）", "和牛カルビ弁当 120g", ""],
      ["外帶・和牛五花便當 150g（照片看不到價格）", "和牛カルビ弁当 150g", ""],
      ["外帶・神戶牛五花便當 120g（照片看不到價格）", "神戸牛カルビ弁当 120g", ""],
      ["外帶・神戶牛五花便當 150g（照片看不到價格）", "神戸牛カルビ弁当 150g", ""],
      ["外帶・橫膈膜燒肉便當 120g（照片看不到價格）", "サガリ焼肉弁当 120g", ""],
      ["外帶・橫膈膜燒肉便當 150g（照片看不到價格）", "サガリ焼肉弁当 150g", ""],
      ["外帶・和牛特選豪華便當（每日三種，150g，照片看不到價格）", "和牛特選デラックス弁当", ""],
      ["外帶・鹽味牛舌便當 120g", "塩タン弁当 120g", "1674"],
      ["外帶・鹽味牛舌便當 150g", "塩タン弁当 150g", "2008"],
      ["外帶・上等鹽味牛舌便當 100g", "上塩タン弁当 100g", "2268"],
      ["外帶・石鍋拌飯", "ビビンバ", "810"],
      ["外帶・內臟丼", "ホルモン丼", "1188"],
      ["外帶・綜合便當", "ミックス弁当", "1144"],
      ["外帶・白菜泡菜", "白菜キムチ", "453"],
      ["外帶・蘿蔔泡菜", "カクテキ", "453"],
      ["外帶・泡菜拼盤", "キムチ盛り合わせ", "637"],
      ["外帶・沙拉碗", "サラダボウル", "626"],
    ]),
  },
  {
    // Food, tax included, from photos of the shop's menu and its Google Maps
    // menu (taken about mid-2026), which win over older web listings. Full-size
    // 冷麺, 牛舌, サガリ and ミノ are not in those photos and keep the prices from
    // the shop's site and 楽天ぐるなび; drinks are from the drink menu photo on
    // the shop's site.
    // 👍 marks the 白老あべ牛 cuts the shop itself pushes; there are too few
    // reviews to rank dishes.
    pattern: /味千磨|ajisenma/iu,
    menu: makePresetMenu("ajisenma", [
      "白老「あべ牛」",
      ["👍 特上里肌", "白老あべ牛 特上ロース", "2980"],
      ["牛五花", "白老あべ牛 カルビ", "1980"],
      ["👍 特上牛五花", "白老あべ牛 特上カルビ", "1980"],
      "黑毛和牛",
      ["上等牛五花", "上カルビ", "1680"],
      ["牛五花", "カルビ", "1300"],
      ["內橫膈膜", "うちはらみ", "1800"],
      ["緣側肉", "えんがわ", "1500"],
      ["牛頰肉", "つらみ", "1200"],
      ["邊角肉", "切り落とし", "1280"],
      ["瘦肉（臀肉 ランイチ）", "赤身", "1200"],
      "牛舌・其他牛肉",
      ["牛橫膈膜", "サガリ", "1480"],
      ["上等鹽味牛舌", "上牛タン塩", "2600"],
      ["鹽味牛舌", "タン塩", "1400"],
      ["牛舌用蔥花", "タン塩用きざみネギ", "200"],
      ["上等牛肚", "上ミノ", "1380"],
      "豬・雞・羊",
      ["生羔羊肉", "生ラム", "1280"],
      ["生羔羊肉（肯瓊香料）", "生ラム（ケイジャンスパイス）", "1280"],
      ["松阪豬（豬頸肉，醬／鹽）", "豚トロ", "600"],
      ["綜合豬大腸", "豚ホルモン（ミックス）", "540"],
      ["雞胗（醬／鹽）", "すなぎも", "540"],
      ["雞橫膈膜（醬／鹽）", "鶏ハラミ", "540"],
      ["雞脖子肉（醬／鹽）", "鶏せせり", "540"],
      ["粗絞肉香腸", "あらびきウインナー", "580"],
      "烤蔬菜・其他",
      ["綜合蔬菜", "野菜盛り", "650"],
      ["香菇", "椎茸", "480"],
      ["杏鮑菇", "エリンギ", "480"],
      ["大蒜", "ニンニク", "480"],
      ["長蔥", "長ネギ", "350"],
      ["青椒", "ピーマン", "350"],
      ["高麗菜", "キャベツ", "250"],
      ["花枝串", "イカ串", "480"],
      "小菜・沙拉",
      ["韓式生菜沙拉", "チョレギサラダ", "580"],
      ["凱薩沙拉", "シーザーサラダ", "600"],
      ["包肉生菜", "サンチュ", "480"],
      ["醃魚腸", "チャンジャ", "480"],
      ["泡菜", "キムチ", "480"],
      ["蘿蔔泡菜", "カクテキ", "440"],
      ["小黃瓜泡菜", "オイキムチ", "440"],
      ["泡菜三拼", "キムチ三種盛り", "680"],
      ["韓式拌菜拼盤", "ナムル盛り", "680"],
      ["韓國海苔", "韓国のり", "220"],
      "飯・麵・湯",
      ["白飯（大）", "ご飯（大）", "380"],
      ["白飯（中）", "ご飯（中）", "320"],
      ["白飯（小）", "ご飯（小）", "230"],
      ["韓式湯泡飯", "クッパ", "880"],
      ["石鍋拌飯", "石焼ビビンバ", "880"],
      ["拌飯", "ビビンバ", "680"],
      ["韓式冷麵", "冷麺", "880"],
      ["韓式冷麵（半份）", "冷麺（ハーフ）", "500"],
      ["微辣冷麵（半份）", "ピリ辛冷麺（ハーフ）", "500"],
      ["蛋花湯", "玉子スープ", "440"],
      ["海帶芽湯", "ワカメスープ", "440"],
      "宴會套餐（前一天前預約，不含飲料）",
      ["套餐：國產牛2種・松阪豬・雞脖子・花枝串・蔬菜・小菜・沙拉・冷麵・白飯", "3,500円コース", "3500"],
      ["套餐：國產牛3種・鹽味牛舌・松阪豬・蔬菜・小菜・沙拉・冷麵・白飯", "5,000円コース", "5000"],
      ["套餐：國產牛3種・上等牛舌・活鮑魚・蔬菜・小菜・沙拉・炙燒牛肉壽司2貫", "8,000円コース", "8000"],
      "啤酒・Highball",
      ["生啤酒（The Premium Malt's）", "ザ・プレミアム・モルツ樽生", "500"],
      ["瓶裝啤酒（中瓶）", "瓶ビール（中瓶）", "580"],
      ["無酒精啤酒（小瓶）", "オールフリー小瓶", "450"],
      ["Jim Beam Highball", "ジムビームハイボール", "480"],
      ["Jim Beam（加冰／兌水）", "ジムビーム ロック・水割", "480"],
      ["角瓶 Highball", "角ハイボール", "480"],
      ["角瓶（加冰／兌水）", "角瓶 ロック・水割", "480"],
      ["角瓶（整瓶）", "角瓶 ボトル", "3500"],
      "沙瓦",
      ["檸檬沙瓦", "こだわり酒場のレモンサワー", "440"],
      ["鹹梅沙瓦", "しょっぱい梅サワー", "440"],
      ["葡萄柚沙瓦", "グレープフルーツサワー", "440"],
      ["萊姆沙瓦", "ライムサワー", "440"],
      ["蜂蜜柚子沙瓦", "はちみつ入りゆずサワー", "440"],
      ["黑醋栗沙瓦", "カシスサワー", "440"],
      ["梅酒沙瓦", "梅酒サワー", "440"],
      ["可爾必思沙瓦", "カルピスサワー", "440"],
      ["烏龍茶調酒", "ウーロンハイ", "440"],
      "燒酎・葡萄酒・其他酒",
      ["鏡月燒酎（杯）", "鏡月 グラス", "400"],
      ["鏡月燒酎（瓶）", "鏡月 ボトル", "1800"],
      ["八重丸麥燒酎（杯）", "八重丸 グラス", "500"],
      ["八重丸麥燒酎（瓶）", "八重丸 ボトル", "2500"],
      ["大隅芋燒酎（杯）", "大隅 グラス", "500"],
      ["大隅芋燒酎（瓶）", "大隅 ボトル", "2500"],
      ["紅／白葡萄酒（杯）", "カルロ ロッシ グラス", "400"],
      ["韓國馬格利（杯）", "ソウルマッコリ グラス", "400"],
      ["日本酒（熱／冷，1合）", "熱燗・冷酒", "400"],
      "無酒精飲料",
      ["烏龍茶", "ウーロン茶", "300"],
      ["可口可樂", "コカ・コーラ", "300"],
      ["薑汁汽水", "ジンジャーエール", "300"],
      ["哈密瓜汽水", "メロンソーダ", "300"],
      ["可爾必思蘇打", "カルピスソーダ", "300"],
      ["可爾必思", "カルピスウォーター", "300"],
      ["柳橙汁", "オレンジジュース", "350"],
      ["葡萄柚汁", "グレープフルーツジュース", "350"],
      "喝到飽（5人以上）",
      ["飲料喝到飽 90分鐘", "飲み放題90分", "1500"],
      ["飲料喝到飽 120分鐘", "飲み放題120分", "2000"],
    ]),
  },
  {
    // From screenshots of the shop's menu list; repeated items across its
    // tabs are listed once, and items the list shows without a price keep
    // the price blank.
    pattern: /喜らく|喜楽|kiraku/iu,
    menu: makePresetMenu("kiraku", [
      "定食",
      ["親子丼（雞肉滑蛋蓋飯）", "親子丼", "700"],
      ["牛丼", "牛丼", "700"],
      ["豬排丼", "カツ丼", "800"],
      ["天婦羅丼", "天丼", "800"],
      ["飯糰", "おにぎり", "350"],
      ["茶泡飯", "お茶漬", "400"],
      "大沼名物",
      ["西太公魚", "ワカサギ", "500"],
      ["沼蝦", "混エビ", "500"],
      ["醋拌蓴菜", "じゅんさい酢の物", "500"],
      "新菜單",
      ["雞肉山菜蕎麥麵", "肉山菜そば（チキン）", "800"],
      ["竹篩冷拉麵", "ザルラーメン", "600"],
      "拉麵・蕎麥麵・烏龍麵",
      ["拉麵", "ラーメン", ""],
      ["👍 山菜拉麵", "山菜ラーメン", ""],
      ["叉燒拉麵", "チャーシューメン", ""],
      ["竹篩冷蕎麥麵", "ざるそば", ""],
      ["山菜蕎麥麵／烏龍麵", "山菜そばうどん", ""],
      ["月見（生蛋）蕎麥麵／烏龍麵", "月見そばうどん", ""],
      ["雞肉蕎麥麵／烏龍麵", "かしわそばうどん", ""],
      ["天婦羅蕎麥麵／烏龍麵", "天ぷらそばうどん", ""],
      ["👍 本店招牌鍋燒烏龍麵", "当店自慢鍋うどん", ""],
      ["👍 蓴菜蕎麥麵（大沼名物）", "大沼名物 じゅんさいそば", ""],
      "其他",
      ["烏賊飯定食", "いかめし定食", "1000"],
      ["扇貝", "ほたて", "1000"],
      ["燒肉", "焼肉", "1000"],
      ["炸串", "串かつ", "1000"],
      ["炸蝦", "エビフライ", "1200"],
      ["天婦羅", "天ぷら", "1200"],
      ["雞肉關東煮", "鶏でん", "900"],
      ["烏賊飯", "いかめし", ""],
      ["蓴菜", "じゅんさい", "500"],
      ["活蝦", "活エビ", "500"],
      ["烤烏賊", "心かぼんぼん焼", "500"],
      ["烏賊納豆", "いか納豆", "500"],
      ["烏賊生魚片", "いかさし", "500"],
      ["奶油煎烤", "バター焼", "500"],
      ["炸蝦天婦羅", "エビ天ぷら", "500"],
      ["天婦羅拼盤", "天ぷら盛り合せ", "1000"],
      ["烏賊天婦羅", "いか天ぷら", "300"],
      ["起司烤竹輪", "ちくわチーズ焼", "350"],
      ["烤海螺", "うぶ焼", "600"],
      ["薯條", "フライドポテト", "400"],
      ["烤雞肉串", "やきとり", "400"],
      ["關東煮", "おでん", "400"],
      ["どんど燒（筷捲大阪燒）", "どんど", "500"],
      ["味噌拌小黃瓜", "もろきゅう", "250"],
      ["主廚隨意沙拉", "きまぐれサラダ", "500"],
      ["烤大蝦串", "ジャンガエビ串焼", "500"],
      ["烤花魚", "ホッケ", "700"],
      ["味噌內臟", "ホルモンみそ", "700"],
      ["醃漬小菜", "お漬", "350"],
      ["烤帶卵柳葉魚", "子持ちししゃも", "300"],
      ["豆類小菜", "豆", "300"],
      ["熱騰騰小菜", "アツアツ", "350"],
      ["醋拌海蘊", "もずく酢の物", "350"],
      ["冷豆腐", "冷奴", "350"],
      ["松前漬（魷魚昆布醃漬）", "松前漬", "350"],
      ["韭菜炒豬肝", "レバニラいため", "700"],
      ["湯豆腐", "湯どうふ", "500"],
      ["納豆歐姆蛋", "納豆オムレツ", "600"],
      ["蕎麥麵", "そば", "700"],
      ["烏龍麵", "うどん", "700"],
      ["烤魚定食", "焼魚定食", ""],
      ["烤活蝦", "活エビ焼", "500"],
      ["烤西太公魚", "ウワカサ焼", "500"],
      ["烤溫豆腐", "温どうふ焼", "300"],
      ["烤鰤魚", "ふり焼", "300"],
      ["店家烤物", "新焼", "500"],
      ["烤糯米椒", "しし唐", "300"],
      ["烤鯡魚", "ニシン", "500"],
      ["烤鮭魚", "シャケ", "500"],
      ["烤大文蛤", "大あさり焼", "1000"],
      ["奶油烤烏賊", "いかバター焼", "700"],
      ["烏賊豆子小菜", "いか豆", "600"],
      ["鹽辛烏賊", "いか塩辛", "300"],
      ["醬油醃烏賊（沖漬）", "いか沖漬", "350"],
      ["炸烏賊腳", "いかげそ唐揚", "600"],
      ["烏賊細麵（生烏賊絲）", "いかそうめん", "800"],
      ["豆子歐姆蛋", "カザ豆オムレツ", "500"],
      ["烤香菇", "しいたけ焼", "450"],
      ["醋拌松藻海蘊", "松もずく酢の物", "350"],
      ["醋海蘊", "もずく酢", "350"],
      ["毛豆", "枝豆", "300"],
      ["馬鈴薯燉肉", "肉じゃが", "350"],
      ["醃漬物拼盤", "お漬物", "500"],
      ["烤內臟", "ホルモン焼", "700"],
      ["炒內臟", "ホルモンいため", "700"],
      ["どんど燒", "どんど焼", "600"],
      ["烤鵪鶉蛋", "うづら焼", "400"],
      ["山菜蕎麥麵", "山菜そば", "700"],
      ["山菜烏龍麵", "山菜うどん", "700"],
      ["鰻魚重定食", "うな重定食", ""],
      ["蝦", "エビ", "1300"],
      ["雞肉豆腐", "鶏どうふ", ""],
      ["味噌薄煎餅（ふなやき）", "ふなやき", ""],
      ["當季豆腐", "新物どうふ", ""],
      ["奶油烤香菇", "しいたけバター焼", ""],
      ["玉子豆", "玉子豆", ""],
      ["味噌烤內臟", "ホルモンみそ焼", ""],
      ["烤大蝦", "ジャンボエビ焼", ""],
      ["奶油烤扇貝", "ほたてバター焼", ""],
      ["どんどん燒", "どんどん焼", ""],
      ["烤海螺（つぶ貝）", "つぶ焼", ""],
      ["炸起司竹輪", "ちくわチーズ揚", ""],
    ]),
  },
  {
    // From screenshots of the shop's menu tabs, grouped by its own
    // categories. Items repeated across tabs (e.g. the Crème Brûlée and
    // mille-feuille lines) are listed once, under the first tab that shows them.
    pattern: /angelique|アンジェリーク|アンジェリック/iu,
    menu: makePresetMenu("angelique-voyage", [
      "季節限定",
      ["烤棉花糖可麗餅", "焼きマシュマロ（Roasted marshmallows）", "1100"],
      ["紅茶柳橙可麗餅", "オレンジ（Tea & orange）", "900"],
      ["焦糖香蕉千層可麗餅", "キャラメルバナナのミルフィーユ", "950"],
      ["洋梨千層可麗餅", "洋梨のミルフィーユ", "950"],
      ["蒙布朗可麗餅", "モンブラン", "1050"],
      ["蜂蜜優格鳳梨可麗餅", "はちみつヨーグルトとパイン", "950"],
      ["👍 草莓鮮奶油蛋糕可麗餅", "苺のショートケーキのクレープ", "950"],
      "定番",
      ["👍 草莓千層可麗餅", "苺のミルフィーユ", "950"],
      ["濃厚卡士達千層可麗餅", "濃厚カスタードのミルフィーユ", "800"],
      ["巧克力千層可麗餅", "ミルフィーユショコラ", "800"],
      ["草莓烤布蕾可麗餅", "苺のクレームブリュレ", "1050"],
      ["香蕉烤布蕾可麗餅", "バナナのクレームブリュレ", "950"],
      ["草莓牛奶可麗餅", "いちごみるく", "900"],
      ["巧克力草莓可麗餅", "チョコいちご", "900"],
      ["👍 巧克力香蕉可麗餅", "チョコバナナ", "800"],
      ["狹山抹茶可麗餅（埼玉狹山茶）", "狭山の抹茶", "900"],
      "其他",
      ["Q 彈可麗餅（現烤餅皮＋鮮奶油＋水果）", "もちもちクレープ", "800"],
      ["巧克力千層薄餅", "ミルクレープ ショコラ", "800"],
      ["巧克力草莓", "チョコレート 苺", "850"],
    ]),
  },
  {
    // From screenshots of the shop's online menu tabs: food in the shop's tab
    // order, drinks moved last, shochu and the meat-pairing sour left out (as
    // asked). Prices for beef tongue, Shiraoi beef, SPF pork, Genghis Khan,
    // chicken and condiments come from the user's full-size menu photos; other
    // food prices are blank until a photo shows them.
    pattern: /ホルモン市場\s*愛|ai\s*hakodate\s*yakiniku|horumon\s*ichiba\s*ai/iu,
    menu: makePresetMenu("horumon-ichiba-ai", [
      "牛舌",
      ["牛舌切邊（舌尖，口感清爽有嚼勁）", "牛タン切り落とし", "890"],
      ["👍 厚切鹽味牛舌（銷售 No.1，約 8mm 手切）", "売上NO1 厚切りタン塩", "1480"],
      ["芒果切牛舌（舌根，極限量，一天 2 人份）", "マンゴーカットタン（超数量限定）", "2180"],
      ["薄切鹽味牛舌（3mm）", "薄切り牛タン塩3mmカット", "1480"],
      ["薄切＋厚切牛舌比較組", "薄切りタンと厚切りタン食べ比べ", "1480"],
      ["牛舌三部位拼盤（約 150g，推薦）", "牛タン3種盛合わせ", "1780"],
      ["牛舌專用鹽味蔥", "牛タン専用旨塩ネギナムル", "360"],
      ["招牌牛舌肉乾（限量）", "愛のプレミアム牛タンジャーキー（数量限定）", "680"],
      "北海道白老牛",
      ["招牌白老牛五花（醬汁）（人氣 No.1）", "人気No1 愛の定番白老牛カルビ(タレ)", "1390"],
      ["白老牛壺漬五花（特製醬汁）", "白老牛壺漬カルビ (旨ダレ)", "1390"],
      ["白老牛中落五花／肋間肉（醬汁・鹽）", "肉があまーい白老牛中落カルビ(タレ・塩)", "1390"],
      ["白老牛蔥鹽五花", "旨味白老牛のネギ塩カルビ (塩タレ)", "1390"],
      ["白老牛鑽石切五花（醬汁・鹽）", "白老牛ダイヤモンドカットカルビ(タレ・塩)", "1780"],
      ["白老牛霜降五花（鹽・山葵醬油）", "サシがすごい白老牛霜降りカルビ (塩・ワサビ醤油)", "1580"],
      ["👍 白老牛精選上等牛肋肉（醬汁・鹽）", "白老牛赤身のいいとこ上カルビ(タレ・塩)", "1580"],
      ["白老牛五花三品拼盤（120g）", "白老牛カルビ三昧 (タレ・塩・ワサビ醤油)", "1680"],
      ["白老牛赤身一口牛排", "白老牛赤身の一口カットステーキ", "1780"],
      "北海道產牛赤身",
      ["北海道產牛橫膈膜（醬汁）", "北海道産牛サガリ (タレ)", "1380"],
      ["北海道產牛蔥鹽橫膈膜", "北海道産牛ネギ塩サガリ", "1380"],
      ["骰子橫膈膜牛排（醬汁・鹽）", "角切りサガリステーキ(タレ・塩)", "1680"],
      ["鑽石切橫膈膜（鹽）", "ダイヤモンドカットサガリ(塩)", "1980"],
      "熟成黑毛和牛赤身里肌",
      ["醬汁五花＋里肌切邊綜合", "旨タレカルビとロースの切り落とし Mix", "1190"],
      ["和牛赤身里肌（醬汁）", "和牛赤身ロース(タレ)", "1380"],
      ["和牛赤身蔥鹽里肌", "和牛赤身のネギ塩ロース", "1380"],
      ["和牛赤身牛排（山葵醬油，限量）", "和牛赤身ステーキ (ワサビ醤油) 数量限定", "2980"],
      ["霜降沙朗牛排（山葵醬油，約 200g，限量）", "霜降りサーロインステーキ（ワサビ醤油）※数量限定", "3380"],
      ["霜降里肌烤壽喜燒（沾蛋吃，限量）", "霜降りロースのとろける焼きスキヤキ ※数量限定", "2180"],
      "自家製泡菜・涼拌",
      ["白菜泡菜", "白菜キムチ", "490"],
      ["蕗蕎泡菜", "らっきょうキムチ", "490"],
      ["蘿蔔塊泡菜", "カクテキ", "490"],
      ["蜂蜜梅山藥泡菜", "はちみつ梅の長芋キムチ", "530"],
      ["小黃瓜泡菜", "オイキムチ", "490"],
      ["泡菜拼盤", "キムチ盛り合わせ", "880"],
      ["韓式醃鱈魚胃", "タラチャンジャ", "490"],
      ["醃鱈魚胃奶油起司", "チャンジャクリームチーズ", "590"],
      ["招牌涼拌豆芽", "定番もやしナムル", "350"],
      ["鹽味涼拌蔥", "旨塩ネギナムル", "350"],
      "日高豬（ひこま豚）",
      ["日高豬（鹽・甜辣醬）", "ひこま豚", ""],
      ["日高豬舌（鹽）", "ひこま豚タン塩", "630"],
      ["日高豬嫩里肌（鹽・醬汁）", "ひこま豚柔らかロース", "780"],
      ["日高豬壺漬薑汁豬肉", "ひこま豚壺漬けジンジャーポーク", "780"],
      ["日高豬韓式五花", "ひこま豚デジカルビ", "890"],
      ["SPF 豬厚切五花（鹽・醬汁）", "SPF豚厚切りカルビ（塩・タレ）", "750"],
      ["SPF 豬頸肉（鹽・醬汁）", "SPF豚トントロ（塩・タレ）", "750"],
      "北海道名物成吉思汗",
      ["鹽味成吉思汗（羊肉）", "塩成吉思汗", "1180"],
      ["蔥鹽成吉思汗（羊肉）", "ネギ塩成吉思汗", "1180"],
      ["生小羊肉成吉思汗", "生ラムジンギスカン", "1180"],
      "北海道產雞肉燒肉",
      ["雞腿肉（鹽・醬汁・味噌）", "鶏カルビ", "590"],
      ["雞橫膈膜（鹽・醬汁・味噌）", "鶏ハラミ", "590"],
      ["雞軟骨（鹽）", "鶏軟骨", "590"],
      "燒肉自選調味",
      ["檸檬片", "カットレモン", "280"],
      ["柚子胡椒", "柚子胡椒", "90"],
      ["現磨山葵", "生ワサビ", "90"],
      ["山葵醬油", "ワサビ醤油", "180"],
      ["燒肉味噌醬", "焼肉味噌ダレ", "120"],
      "森町 SPF 豬內臟",
      ["豬大腸（鹽・醬汁・味噌）", "豚ホルモン", "650"],
      ["豬胃（鹽・醬汁・味噌）", "豚ガツ", "650"],
      ["豬子宮（鹽・醬汁・味噌）", "豚コブクロ", "650"],
      ["豬內臟拼盤（鹽・醬汁・味噌）", "豚ホルモン盛合わせ", "1080"],
      "新鮮北海道產牛內臟",
      ["牛大腸（鹽・醬汁・味噌）", "牛シマチョウ", "900"],
      ["牛小腸（鹽・醬汁・味噌）", "牛丸チョウ", "900"],
      ["牛肝（鹽・醬汁・芝麻鹽）", "牛レバー", "900"],
      ["牛上瘤胃（鹽・醬汁・味噌）", "牛上ミノ", "900"],
      "拼盤",
      ["👍 招牌內臟拼盤（豬牛內臟，鹽・醬汁・味噌任選）（內臟人氣 No.1）", "愛のホルモンの盛り合わせ", "1180"],
      ["嚴選肉品拼盤（牛舌鹽＋當日和牛＋日高豬，300g，需等候）", "厳選お肉の盛り合わせ", "4180"],
      "烤蔬菜・七輪燒",
      ["烤蔬菜拼盤", "焼き野菜盛り合わせ", "590"],
      ["洋蔥", "玉ねぎ", "320"],
      ["南瓜", "かぼちゃ", "320"],
      ["烤高麗菜", "焼きキャベツ", "320"],
      ["烤蘆筍", "焼きアスパラ", "580"],
      ["烤青森大蒜", "青森県産ニンニク焼き", "700"],
      ["明太子香腸", "明太子ウインナー", "780"],
      ["奶油烤扇貝", "ホタテバター焼き", "490"],
      ["鹽烤蝦", "エビの塩焼き", "520"],
      ["帶卵柳葉魚", "子持ちシシャモ", "520"],
      "新鮮蔬菜・沙拉",
      ["韓國生菜", "サンチュ", "550"],
      ["自家製肉味噌小黃瓜", "自家製肉みそキューリ", "490"],
      ["涮嘴生高麗菜", "やみつき生キャベツ", "490"],
      ["麻油韓式沙拉", "ごま油香るチョレギサラダ", "650"],
      ["韓式辣味蔥絲沙拉", "辛口韓流ネギサラダ", "650"],
      ["經典凱薩沙拉", "ベーシックシーザーサラダ", "650"],
      ["冰番茄", "冷やしトマト", "490"],
      "白飯・石鍋拌飯",
      ["小碗白飯", "小ライス", "350"],
      ["白飯", "ライス", "390"],
      ["大碗白飯", "大ライス", "450"],
      ["醃鱈魚胃飯糰（1 個）", "チャンジャおにぎり", "390"],
      ["石鍋拌飯（涼拌菜・泡菜）", "石焼ビビンバ・ナムルキムチ", "920"],
      ["石鍋拌飯（牛肉・泡菜・起司）", "石焼ビビンバ 牛キムチーズ", "920"],
      "自家製湯品・麵",
      ["蓬鬆蛋花湯", "ふわふわ玉子のスープ", "490"],
      ["海帶芽湯", "わかめスープ", "490"],
      ["蛋花海帶芽湯", "玉子とわかめのスープ", "490"],
      ["蒜頭蔥湯", "ニンニクとネギのスープ", "490"],
      ["和牛辣牛肉湯", "和牛ユッケジャンスープ", "790"],
      ["韭菜蛋花清爽湯泡飯", "ニラと玉子のあっさりクッパ", "690"],
      ["和牛辣牛肉湯泡飯", "和牛ユッケジャンクッパ", "890"],
      ["招牌冷麵", "愛の冷麺", "820"],
      ["招牌冷麵（半份）", "愛の冷麺ハーフ", "650"],
      ["酢橘冷麵", "すだち冷麺", "890"],
      ["酢橘冷麵（半份）", "すだち冷麺ハーフ", "650"],
      "飯後甜點",
      ["香草冰淇淋", "バニラアイス", "360"],
      ["黑糖蜜黃豆粉冰淇淋", "黒蜜ときな粉のアイス", "390"],
      ["入口即化杏仁豆腐", "とろける杏仁豆腐", "390"],
      ["完熟蘋果雪酪", "完熟リンゴのシャーベット", "390"],
      ["柚子雪酪", "ゆずシャーベット", "390"],
      ["柚子＋蘋果雙拼雪酪", "ゆずとリンゴのWシャーベット", "490"],
      "套餐",
      ["雙人小奢華套餐（限 2 人，2 人共 1 萬円）：前菜、嚴選肉拼盤（鹽烤）、鹽味內臟、白飯吃到飽、A5 黑毛和牛精選（醬汁）、冷麵、甜點", "2名様限定!今夜はプチ贅沢2名様で1万円コース", "10000"],
      ["人氣菜色吃透透套餐（2 人起）：厚切牛舌（鹽）、日高豬韓式五花、道產雞腿肉、和牛五花、道產牛橫膈膜、成吉思汗、豬大腸、烤蔬菜、生菜、泡菜、生高麗菜、湯、白飯吃到飽、甜點", "2名様からご利用Ok! 人気メニュー食べつくしコース", ""],
      "其他",
      ["北海道產黑毛和牛生拌牛肉", "北海道産黒毛和牛ユッケ", "1390"],
      ["生拌馬肉", "桜肉のユッケ", "920"],
      ["韓國傳統海苔", "韓国伝統海苔", "330"],
      ["招牌肉舟拼盤（白老牛五花、道產牛橫膈膜、豬五花、豬頸肉、雞腿肉、味噌內臟、烤蔬菜，約 1kg，需前一天預約）", "名物元祖愛の肉舟盛り", "7200"],
      ["驚喜肉蛋糕（可寫名字或祝福，需前一天預約）", "サプライズ肉ケーキ", "4900"],
      "沙瓦",
      ["翠琴酒蘇打", "翠ジンソーダ", "550"],
      ["招牌檸檬沙瓦（不甜）", "こだわり酒場のレモンサワー", "550"],
      ["原味燒酒蘇打", "こだわり酒場のタコハイ", "550"],
      ["番茄沙瓦", "すっきりトマトサワー", "600"],
      ["男梅酸梅沙瓦", "男梅サワー", "550"],
      ["巨峰葡萄沙瓦", "巨峰サワー", "550"],
      ["烏龍燒酒", "ウーロンハイ", "550"],
      ["綠茶燒酒", "緑茶ハイ", "550"],
      ["葡萄柚沙瓦", "グレープフルーツサワー", "550"],
      "無酒精",
      ["無酒精檸檬沙瓦", "レモンサワーノンアルコール", "400"],
      "軟性飲料",
      ["三得利黑烏龍茶", "サントリー 黒烏龍茶", "400"],
      ["烏龍茶", "ウーロン茶", "380"],
      ["綠茶", "緑茶", "380"],
      ["可樂", "コーラ", "380"],
      ["薑汁汽水", "ジンジャーエール", "380"],
      ["芒果汁", "マンゴージュース", "380"],
      ["柳橙汁", "オレンジジュース", "380"],
      ["夕張哈密瓜蘇打", "夕張メロンソーダ", "380"],
      ["男梅酸梅蘇打", "男梅ソーダ", "380"],
      ["巨峰葡萄蘇打", "巨峰ソーダ", "380"],
      ["可爾必思", "カルピス", "380"],
    ]),
  },
  {
    // 取自店家官網 2026-12 版菜單圖（begirama.com/menu），飲料放最後。
    pattern: /begirama|ベギラマ/iu,
    menu: makePresetMenu("begirama", [
      "湯咖哩",
      ["👍 軟嫩雞腿湯咖哩（人氣 No.1）", "やわらかチキンレッグ", "1690"],
      ["12 種彩色蔬菜湯咖哩", "12種の彩り野菜", "1590"],
      ["豪華海鮮湯咖哩", "海の幸たっぷり贅沢シーフード", "2690"],
      ["👍 限定函館墨魚汁湯咖哩（附酥炸花枝，推薦）", "イカを丸ごと味わう限定函館イカ墨スープ", "2490"],
      ["香腸・厚切培根湯咖哩", "ソーセージ＆厚切りベーコン", "1690"],
      ["脆皮炸雞湯咖哩", "パリパリフライドチキン", "1690"],
      ["北海道炸雞塊湯咖哩", "北海道ザンギ", "1690"],
      ["炙燒叉燒湯咖哩", "炙りチャーシュー", "1690"],
      ["涮豬肉・菇菇湯咖哩", "豚しゃぶ＆きのこ", "1690"],
      ["自製漢堡排湯咖哩", "自家製ハンバーグ", "1790"],
      ["洋酒醃香草羊肉湯咖哩", "洋酒仕込み 香草ラム", "2290"],
      ["燉函館和牛湯咖哩", "函館和牛煮込み", "2690"],
      ["兒童咖哩", "お子様カレー", "680"],
      "湯底",
      ["原味湯底", "ベーシック", "0"],
      ["蝦湯", "エビ", "180"],
      ["椰奶湯", "ココナッツ", "180"],
      ["墨魚汁湯", "イカスミ", "230"],
      ["湯加大", "大盛り", "200"],
      "白飯（十五穀米）",
      ["S 100g／M 200g", "ライス S・M", "0"],
      ["L 350g", "ライス L", "180"],
      ["追加白飯", "追加ライス", "200"],
      ["起司飯", "チーズライス", "230"],
      "辣度",
      ["不辣", "①辛さ無し", "0"],
      ["微辣", "②ちょい辛", "0"],
      ["中辣", "③中辛", "0"],
      ["大辣", "④辛口", "0"],
      ["特辣", "⑤大辛", "0"],
      ["激辣 6～10", "⑥～⑩激辛", "100"],
      "推薦配料",
      ["👍 青花菜（人氣 No.1）", "ブロッコリー", "230"],
      ["海苔碎", "バラ海苔", "280"],
      ["起司", "チーズ", "230"],
      ["炸花枝腳", "イカゲソフライ", "380"],
      "加點配料",
      ["蓮藕", "レンコン", "180"],
      ["南瓜", "カボチャ", "180"],
      ["茄子", "ナス", "180"],
      ["納豆", "納豆", "180"],
      ["木耳", "きくらげ", "180"],
      ["番茄", "トマト", "230"],
      ["鴻喜菇", "しめじ", "230"],
      ["舞菇", "まいたけ", "230"],
      ["花枝圈", "イカリング", "380"],
      ["香腸", "ソーセージ", "380"],
      ["培根", "ベーコン", "380"],
      ["蝦 2 尾", "エビ2本", "380"],
      ["涮豬肉", "豚しゃぶ", "420"],
      ["雞腿", "チキンレッグ", "480"],
      ["炸雞腿", "フライドチキンレッグ", "480"],
      ["叉燒", "チャーシュー", "480"],
      ["漢堡排", "ハンバーグ", "480"],
      ["羊肉", "ラム肉", "850"],
      "單點小菜",
      ["北海道炸雞塊", "北海道ザンギ", "720"],
      ["薯條", "フライドポテト", "580"],
      "飲料",
      ["可口可樂", "コカ・コーラ", "250"],
      ["烏龍茶", "ウーロン茶", "250"],
      ["柳橙汁", "オレンジジュース", "250"],
      ["冰咖啡", "アイスコーヒー", "250"],
      ["薑汁汽水", "ジンジャーエール", "250"],
      ["哈密瓜蘇打", "メロンソーダ", "250"],
      ["原味拉西", "プレーンラッシー", "290"],
      ["香蕉拉西", "バナナラッシー", "340"],
      ["鳳梨拉西", "パインラッシー", "340"],
      ["奇異果拉西", "キウイラッシー", "340"],
      ["水蜜桃拉西", "ピーチラッシー", "340"],
      ["椰子拉西", "ココナッツラッシー", "340"],
      ["焦糖拉西", "キャラメルラッシー", "340"],
      ["藍莓拉西", "ブルーベリーラッシー", "340"],
      ["草莓拉西", "ストロベリーラッシー", "340"],
      "酒類",
      ["札幌 Classic 生啤酒", "サッポロクラシック生ビール", "650"],
      ["Asahi Super Dry 小瓶", "アサヒスーパードライ小瓶", "650"],
      ["無酒精啤酒（Dry Zero）", "ドライゼロ ノンアルコールビール", "650"],
      ["可樂娜啤酒", "コロナエキストラ", "650"],
      ["Smirnoff Ice", "スミノフアイス", "650"],
    ]),
  },
  {
    // From screenshots of the shop's online menu tabs. Where two copies of a
    // tab disagree, the 喰スープカレーいろいろ and 選トッピングは? tabs are used;
    // the extra トッピング tab (odd prices such as アスパラ ¥600) is left out.
    // 👍 marks what the shop itself calls its No.1.
    // It also matches the 「駐車場(スープカリー喰堂 吉田商店)」 stop, which is how the
    // trip lists the shop.
    pattern: /吉田商店|yoshida\s*shoten/iu,
    menu: makePresetMenu("yoshida-shoten", [
      "湯咖哩",
      ["👍 軟嫩雞腿湯咖哩（人氣 No.1）", "やわらかチキンレッグカレー", "1100"],
      ["入口即化角煮豬肉湯咖哩（推薦）", "トロッとしたポーク角煮カレー", "1200"],
      ["大地恩惠菇菇蔬菜湯咖哩", "大地の恵みキノコベジタブルカレー", "1100"],
      ["海洋恩惠海鮮湯咖哩", "海の恵みシーフードカレー", "1200"],
      ["豬絞肉秋葵納豆黏黏湯咖哩", "豚挽肉とオクラと納豆のネヴァーカレー", "1100"],
      ["炸餃子湯咖哩", "揚げギョウザカレー", "1100"],
      ["豬絞肉秋葵龜甲昆布黏黏湯咖哩（必吃）", "豚挽肉とオクラとガゴメ昆布のネヴァーカレー", "1100"],
      ["酥炸牡蠣湯咖哩（好評，11 月～3 月）", "フリッとしたカキカレー", "1300"],
      ["兒童湯咖哩（限兒童，香腸・薯球・蝦，湯半份，附果汁）", "おこさまカレー", "550"],
      ["蔬菜湯咖哩", "ベジタブルカレー", "1100"],
      "辣度",
      ["零辣（幾乎不辣，兒童可）", "零辛［ゼロカラ］", ""],
      ["微辣", "徹辛［ピカラ］", ""],
      ["小辣（怕辣到此為止）", "控辛［クウカラ］", ""],
      ["中辣（濃郁有辣度）", "真辛［シンカラ］", "50"],
      ["中大辣（更濃更辣）", "地辛［ジカラ］", "90"],
      ["大辣（刺激）", "雷辛［ライカラ］", "120"],
      ["超辣（口中著火）", "炎辛［ヒカラ］", "150"],
      ["極辣", "親辛［オヤカラ］", "180"],
      ["Mihoko 辣", "Mihoko", "210"],
      ["Yoshimi 辣", "Yoshimi", "240"],
      ["Super Katsumi 辣（店家說自己也吃不了）", "スーパーKatsumi", "270"],
      "加點配料",
      ["滷蛋（所有咖哩都已附）", "味付けたまご", "140"],
      ["烤起司（人氣 No.2）", "焼きチーズ", "140"],
      ["卡門貝爾起司", "カマンベールチーズ", "270"],
      ["秋葵（切碎或清炸）", "おくら（キザミ／スアゲ）", "140"],
      ["茄子（菇菇蔬菜咖哩已附）", "ナス", "140"],
      ["蔥", "ネギ", "140"],
      ["芝麻蔥", "ごまネギ", "160"],
      ["蘆筍", "アスパラ", "160"],
      ["海苔", "のり", "100"],
      ["山藥昆布絲", "とろろ昆布", "70"],
      ["👍 岩海苔（人氣 No.1）", "岩のり", "140"],
      ["魚粉", "魚粉", "140"],
      ["龜甲昆布", "ガゴメ昆布", "140"],
      ["海螺", "つぶ貝", "270"],
      ["牡蠣 2 顆（11 月～3 月）", "牡蠣2コ", "270"],
      ["背脂（濃厚）", "チャッチャ背脂", "140"],
      ["香腸", "ウインナー", "140"],
      ["帶骨法蘭克福香腸", "骨付きフランクソーセージ", "200"],
      ["雞腿", "チキンレッグ", "400"],
      ["天婦羅酥", "てんかす", "70"],
      ["炸餃子", "揚げギョウザ", "400"],
      ["卡門貝爾馬鈴薯餅", "カマンヴェールいももち", "160"],
      ["麩", "ふ", "70"],
      ["木耳", "きくらげ", "120"],
      ["年糕", "もち", "120"],
      ["年糕福袋", "もちきんちゃく", "120"],
      ["高野豆腐（凍豆腐）", "高野豆腐", "120"],
      ["碎納豆", "ひきわり納豆", "140"],
      ["越式米粉", "クィッティオ（米麺）", "140"],
      "白飯・加量",
      ["湯加大", "スープ大盛り", "300"],
      ["第一碗飯：大碗", "最初のライス大盛り", ""],
      ["第一碗飯：中碗", "最初のライス中盛り", ""],
      ["第一碗飯：普通（免費）", "最初のライス普通", "0"],
      ["第一碗飯：少量（免費）", "最初のライス少なめ", "0"],
      ["續飯：大碗", "おかわりライス大盛り", "140"],
      ["續飯：中碗", "おかわりライス中盛り", "110"],
      ["續飯：普通", "おかわりライス普通", "90"],
      ["續飯：少量", "おかわりライス少なめ", "70"],
      "飲料",
      ["👍 優格拉昔（店內人氣第一）", "ラッシー", "300"],
      ["芒果拉昔", "マンゴーラッシー", "320"],
      ["可口可樂（小瓶）", "コカ・コーラ", "320"],
      ["芒果汁", "マンゴージュース", "320"],
      ["芭樂汁", "グァバジュース", "320"],
      ["烏龍茶", "ウーロン茶", "220"],
      ["美祿（只有冰的）", "ミロ", "320"],
      ["英郎先生的冰咖啡", "英郎サンのアイスコーヒー", "320"],
    ]),
  },
];

const findPresetMenu = (text = "") => {
  const headline = String(text).split(/\r?\n/)[0];
  return PRESET_MENUS.find(({ pattern }) => pattern.test(headline))?.menu;
};

// Google Maps opens a place on its 菜單 tab only when the URL carries the
// place's feature id (「0x…:0x…」), which free services do not provide; it
// is read from a full Google Maps link the traveller pastes instead.
const GOOGLE_PLACE_ID_PATTERN = /!1s(0x[0-9a-f]+:0x[0-9a-f]+)|ftid=(0x[0-9a-f]+:0x[0-9a-f]+)/i;
const findGooglePlaceId = (text = "") => {
  const match = String(text).match(GOOGLE_PLACE_ID_PATTERN);
  return match ? (match[1] ?? match[2]).toLowerCase() : null;
};
const makeGoogleMenuUrl = (placeId) =>
  `https://www.google.com/maps/place/data=!4m3!3m2!1s${placeId}!10e9`;

function MenuDishRow({ entry, liked = false, onToggleLike }) {
  const { country } = useAuth();
  // Menus saved before the thumbs-up icon kept 👍 in the dish name.
  const marked = /^👍/u.test(entry.name ?? "");
  const popular = entry.popular || marked;
  const name = marked ? entry.name.replace(/^👍\s*/u, "") : entry.name;
  // Tapping the icon marks a dish the traveller wants: a plain dish turns
  // into a red heart, a recommended one into a coloured thumbs-up.
  const icon = popular ? <ThumbsUpIcon /> : liked ? <HeartIcon /> : <DishIcon />;
  const iconClass = `planner-menu-dish-icon ${popular ? "is-popular" : ""} ${liked ? "is-liked" : ""}`;
  return (
    <>
      {onToggleLike ? (
        <button
          type="button"
          className={iconClass}
          aria-pressed={liked}
          aria-label={`${liked ? "取消想吃" : "標記想吃"}：${name || entry.original}`}
          title={popular ? "人氣推薦（點一下標記想吃）" : "點一下標記想吃"}
          onClick={onToggleLike}
        >
          {icon}
        </button>
      ) : (
        <span
          className={iconClass}
          aria-hidden={!popular}
          title={popular ? "人氣推薦" : undefined}
        >
          {icon}
        </span>
      )}
      <div>
        <strong>{name || entry.original}</strong>
        {name && entry.original && <small lang={MENU_ORIGINAL_LANG[country]}>{entry.original}</small>}
      </div>
      <b>{formatMenuPrice(entry.price, country) || "—"}</b>
    </>
  );
}

const hasMenuText = (entry) =>
  Boolean(entry.name.trim() || String(entry.original ?? "").trim());

// A store's menu, typed in by hand from its Google Maps menu photos and
// saved with the itinerary stop so it syncs across devices.
function PlannerMenuDialog({
  title,
  motif,
  mapsQuery,
  initialMenu,
  presetMenu,
  placeId,
  likedIds = [],
  onToggleLike,
  onSave,
  onClose,
}) {
  // The original-name field asks for the country's own name: 日文原名 in
  // Japan, 瑞士原名 in Switzerland, and so on.
  const { country } = useAuth();
  const originalLabel = country === "japan" ? "日文原名" : `${countryById(country)?.name ?? "當地"}原名`;
  // Live rate of the country's currency to NT$, shown in the corner (not in Taiwan).
  const currencyCode = menuCurrency(country).code;
  const rate = useTwdRate(currencyCode);
  const [entries, setEntries] = useState(() => {
    if (initialMenu?.length) return initialMenu;
    return [makeMenuEntry()];
  });
  const [isEditing, setIsEditing] = useState(!initialMenu?.length);
  // 正在輸入的那一列；其他已新增的品項顯示成跟菜單一樣的條列。
  const [editingId, setEditingId] = useState(() =>
    initialMenu?.length ? null : entries[0].id,
  );
  const listRef = useRef(null);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const focusEditingRow = () =>
    requestAnimationFrame(() =>
      listRef.current?.querySelector("input[data-menu-name]")?.focus(),
    );
  // 收起正在輸入的那一列：空白的直接移除。
  const withoutEmptyEditingRow = (current) =>
    current.filter((entry) => entry.id !== editingId || hasMenuText(entry));
  const updateEntry = (id, patch) =>
    setEntries((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  const addEntry = () => {
    const nextEntry = makeMenuEntry();
    setEntries((current) => [...withoutEmptyEditingRow(current), nextEntry]);
    setEditingId(nextEntry.id);
    focusEditingRow();
  };
  const editEntry = (id) => {
    setEntries((current) => withoutEmptyEditingRow(current));
    setEditingId(id);
    focusEditingRow();
  };
  const removeEntry = (id) =>
    setEntries((current) => current.filter((entry) => entry.id !== id));
  const save = () => {
    const cleaned = entries
      .map((entry) => ({
        ...entry,
        name: entry.name.trim(),
        original: String(entry.original ?? "").trim(),
        price: String(entry.price ?? "").trim(),
      }))
      .filter((entry) => entry.name || entry.original);
    onSave(cleaned);
    if (cleaned.length) {
      setEntries(cleaned);
      setEditingId(null);
      setIsEditing(false);
    } else {
      const blank = makeMenuEntry();
      setEntries([blank]);
      setEditingId(blank.id);
    }
  };
  const savedEntries = entries.filter(hasMenuText);
  const mapsUrl = placeId
    ? makeGoogleMenuUrl(placeId)
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;
  const submitOnEnter = (event) => {
    if (event.key === "Enter") addEntry();
  };

  return (
    <div className="planner-confirm-backdrop" onClick={onClose}>
      <section
        className="planner-confirm planner-menu-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="planner-menu-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="planner-menu-head">
          <div className="planner-menu-heading">
            {motif && (
              <span className="planner-menu-store-icon" aria-hidden="true">
                <HandDrawnMotif type={motif} />
              </span>
            )}
            <h2 id="planner-menu-title">{title}</h2>
          </div>
          <div className="planner-menu-head-side">
            {rate?.rate > 0 && (
              <span
                className="planner-menu-rate"
                title={`1 ${currencyCode} ≈ NT$${rate.rate.toFixed(4)}${rate.at ? `，更新於 ${new Date(rate.at).toLocaleString("zh-TW", { hour12: false })}` : ""}`}
              >
                匯率 {rate.rate.toFixed(3)}
              </span>
            )}
            <button type="button" className="planner-menu-close" aria-label="關閉菜單" onClick={onClose}>
              ×
            </button>
          </div>
        </div>
        {isEditing ? (
          <ul className="planner-menu-list is-editing" ref={listRef}>
            {entries.map((entry) =>
              entry.id === editingId ? (
                <li key={entry.id} className="planner-menu-edit-row">
                  <div className="planner-menu-names">
                    <input
                      data-menu-name
                      value={entry.name}
                      placeholder="中文品名"
                      aria-label="中文品名"
                      onChange={(event) => updateEntry(entry.id, { name: event.target.value })}
                      onKeyDown={submitOnEnter}
                    />
                    <input
                      value={entry.original ?? ""}
                      placeholder={originalLabel}
                      aria-label={originalLabel}
                      lang={MENU_ORIGINAL_LANG[country]}
                      onChange={(event) => updateEntry(entry.id, { original: event.target.value })}
                      onKeyDown={submitOnEnter}
                    />
                  </div>
                  <label className="planner-menu-price-input">
                    <span aria-hidden="true">{menuCurrency(country).prefix ?? menuCurrency(country).suffix.trim()}</span>
                    <input
                      value={entry.price}
                      inputMode="numeric"
                      placeholder="價格"
                      aria-label="價格（日圓）"
                      onChange={(event) =>
                        updateEntry(entry.id, { price: event.target.value.replace(/[^\d]/g, "") })
                      }
                      onKeyDown={submitOnEnter}
                    />
                  </label>
                  <button
                    type="button"
                    className="planner-menu-remove"
                    aria-label="刪除這個品項"
                    onClick={() => {
                      removeEntry(entry.id);
                      setEditingId(null);
                    }}
                  >
                    ×
                  </button>
                </li>
              ) : (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="planner-menu-row-button"
                    aria-label={`修改 ${entry.name || entry.original}`}
                    onClick={() => editEntry(entry.id)}
                  >
                    <MenuDishRow entry={entry} />
                  </button>
                  <button
                    type="button"
                    className="planner-menu-remove"
                    aria-label={`刪除品項 ${entry.name || entry.original}`}
                    onClick={() => removeEntry(entry.id)}
                  >
                    ×
                  </button>
                </li>
              ),
            )}
          </ul>
        ) : (
          <ul className="planner-menu-list">
            {savedEntries.map((entry, index) => (
              <Fragment key={entry.id}>
                {entry.category && entry.category !== savedEntries[index - 1]?.category && (
                  <li className="planner-menu-category">{entry.category}</li>
                )}
                <li>
                  <MenuDishRow
                    entry={entry}
                    liked={likedIds.includes(entry.id)}
                    onToggleLike={() => onToggleLike?.(entry.id)}
                  />
                </li>
              </Fragment>
            ))}
          </ul>
        )}
        {isEditing && (
          <button type="button" className="planner-menu-add" onClick={addEntry}>
            ＋ 新增品項
          </button>
        )}
        <div className="planner-menu-link">
          <a className="planner-menu-photos" href={mapsUrl} target="_blank" rel="noreferrer">
            {placeId ? "在 Google Maps 看菜單 ↗" : "在 Google Maps 找這家店 ↗"}
          </a>
        </div>
        <div className="planner-confirm-actions">
          {isEditing ? (
            <>
              <button type="button" onClick={onClose}>
                取消
              </button>
              <button type="button" className="is-primary" onClick={save}>
                儲存
              </button>
            </>
          ) : (
            <>
              {/* A menu saved on the stop hides the shop's built-in one;
                  clearing it brings the built-in menu back. */}
              {presetMenu?.length > 0 && entries !== presetMenu && (
                <button
                  type="button"
                  onClick={() => {
                    onSave([]);
                    setEntries(presetMenu);
                  }}
                >
                  改用內建菜單（{presetMenu.length} 項）
                </button>
              )}
              <button type="button" className="is-primary" onClick={() => setIsEditing(true)}>
                編輯菜單
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function HeartIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M12 20.5s-8-4.8-8-10.6A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8 2.6c0 5.8-8 10.6-8 10.6z" />
    </svg>
  );
}

// Drawn with the same outline stroke as DishIcon.
function ThumbsUpIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M7.5 10.5v9.5" />
      <path d="M7.5 10.5 11 4c1.7 0 2.7 1.4 2.3 3l-.8 3.5h5.6a2 2 0 0 1 1.9 2.6l-1.9 6.3A2 2 0 0 1 16.2 21H4.5a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1z" />
    </svg>
  );
}

function DishIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0Z" />
      <path d="M8 20h8" />
      <path d="M9 8.5c0-1.5 1.5-1.5 1.5-3M13.5 8.5c0-1.5 1.5-1.5 1.5-3" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {/* 餐具：白色的叉子與餐刀，握柄是黃色。 */}
      <path
        className="menu-icon-metal"
        d="M4 2.6a.8.8 0 0 1 1.6 0V7h1V2.6a.8.8 0 0 1 1.6 0V7h1V2.6a.8.8 0 0 1 1.6 0V9a3.4 3.4 0 0 1-2.4 3.25V13H6.4v-.75A3.4 3.4 0 0 1 4 9z"
      />
      <rect className="menu-icon-handle" x="5.6" y="12.4" width="3.6" height="9.4" rx="1.8" />
      <path
        className="menu-icon-metal"
        d="M16.6 2.2c2.6 1.2 3.8 4.6 3.8 8.6V13h-4.6V2.8a.6.6 0 0 1 .8-.6z"
      />
      <rect className="menu-icon-handle" x="15.8" y="12.4" width="3.6" height="9.4" rx="1.8" />
    </svg>
  );
}

function TravelSegment({ segment, from, to, note = "" }) {
  const fromName = from.name;
  const toName = to.name;
  const estimate = estimateRoadTrip(from, to);
  const travelMode = getTravelMode(note);
  const prefersFlight = travelMode === "flight";
  const prefersWalking = travelMode === "walking";
  const prefersTransit = travelMode === "transit";
  const transitLabel = segment?.transit
    ? `搭車約 ${segment.transit.duration}`
    : `搭車約 ${estimateTransitTime(from, to)}`;
  const walkingLabel = segment?.walking?.duration
    ? `走路約 ${segment.walking.duration}`
    : "走路時間請至 Google Maps 查看";
  const summaryLabel = prefersFlight
    ? `飛行時間 ${estimateFlightTime(from, to)}`
    : prefersWalking
      ? walkingLabel
    : prefersTransit
      ? transitLabel
      : `開車約 ${segment?.driving?.duration ?? estimate.duration}`;
  const drivingUrl = makeGoogleDirectionsUrl(from, to, "driving");
  const transitUrl = makeGoogleDirectionsUrl(from, to, "transit");
  const walkingUrl = makeGoogleDirectionsUrl(from, to, "walking");
  return (
    <li className="planner-travel-segment" aria-label={`${fromName}到${toName}的交通資訊`}>
      <div className="planner-travel-content">
        <p>
          <span>前往</span>
          <b>{toName}</b>
        </p>
        {!segment && (
          <small className="planner-travel-message">儲存後更新交通時間</small>
        )}
        {segment?.status === "loading" && (
          <small className="planner-travel-message">正在查詢交通時間…</small>
        )}
        {segment?.status === "error" && (
          <div className="planner-travel-fallback">
            <section className="planner-driving-option">
              <span aria-hidden="true">{prefersFlight ? <FlightPlaneIcon /> : prefersWalking ? <WalkingIcon /> : prefersTransit ? <TransitTrainIcon /> : <DrivingCarIcon />}</span>
              <div>
                <strong>{prefersFlight ? `飛行時間 ${estimateFlightTime(from, to)}` : prefersWalking ? walkingLabel : prefersTransit ? transitLabel : `開車 ${estimate.duration}`}</strong>
                {prefersWalking && segment?.walking?.distance && <small>{segment.walking.distance}</small>}
                {!prefersFlight && !prefersWalking && !prefersTransit && <small>{estimate.distance}</small>}
              </div>
            </section>
            {/* A flight only needs its flying time; road links don't apply. */}
            {!prefersFlight && (
            <div className="planner-route-links">
              {!prefersTransit && (
                <a href={drivingUrl} target="_blank" rel="noreferrer">開車路線 ↗</a>
              )}
              {prefersWalking && <a href={walkingUrl} target="_blank" rel="noreferrer">步行路線 ↗</a>}
              <a href={transitUrl} target="_blank" rel="noreferrer">大眾運輸 ↗</a>
              <a
                className="is-jartic"
                href={JARTIC_URL}
                target="_blank"
                rel="noreferrer"
                title="手機會由 JARTIC 自動顯示行動版"
              >
                即時路況 ↗
              </a>
            </div>
            )}
          </div>
        )}
        {segment?.status === "ready" && (
          <div className="planner-travel-options">
            <section className="planner-driving-option">
              <span aria-hidden="true">{prefersFlight ? <FlightPlaneIcon /> : prefersWalking ? <WalkingIcon /> : prefersTransit ? <TransitTrainIcon /> : <DrivingCarIcon />}</span>
              <div>
                <strong>{summaryLabel}</strong>
                {prefersWalking && segment.walking?.distance && <small>{segment.walking.distance}</small>}
                {!prefersFlight && !prefersWalking && !prefersTransit && (
                  <small>{segment.driving?.distance ?? estimate.distance}</small>
                )}
              </div>
            </section>
          </div>
        )}
        {segment?.status !== "error" && !prefersTransit && !prefersFlight && !prefersWalking && (
          <div className="planner-road-links">
            <a
              className="is-google"
              href={drivingUrl}
              target="_blank"
              rel="noreferrer"
            >
              Google Maps ↗
            </a>
            <a
              className="is-jartic"
              href={JARTIC_URL}
              target="_blank"
              rel="noreferrer"
              title="手機會由 JARTIC 自動顯示行動版"
            >
              即時路況 ↗
            </a>
          </div>
        )}
        {segment?.status !== "error" && prefersTransit && (
          <div className="planner-route-links">
            <a href={transitUrl} target="_blank" rel="noreferrer">
              Google Maps ↗
            </a>
            <a
              className="is-jartic"
              href={JARTIC_URL}
              target="_blank"
              rel="noreferrer"
              title="手機會由 JARTIC 自動顯示行動版"
            >
              即時路況 ↗
            </a>
          </div>
        )}
        {segment?.status !== "error" && prefersWalking && (
          <div className="planner-route-links">
            <a href={walkingUrl} target="_blank" rel="noreferrer">Google Maps 步行路線 ↗</a>
          </div>
        )}
      </div>
    </li>
  );
}

function RoadConditionSummary({ stops }) {
  if (!stops.length) return null;

  return (
    <section className="planner-road-summary" aria-labelledby="planner-road-summary-title">
      <div className="planner-road-summary-icon" aria-hidden="true">雪</div>
      <div>
        <h3 id="planner-road-summary-title">沿途道路即時資訊</h3>
        <small>手機開啟時會自動顯示 JARTIC 手機版即時交通資訊</small>
      </div>
      <div className="planner-road-summary-actions">
        <a
          className="is-jartic"
          href={JARTIC_URL}
          target="_blank"
          rel="noreferrer"
          title="手機會由 JARTIC 自動顯示行動版"
        >
          <span>●</span>
          即時路況
          <i>↗</i>
        </a>
      </div>
    </section>
  );
}

function Planner() {
  const { user, syncSpaceId, syncVersion, tripName, country } = useAuth();
  // Stops are searched, and the route map starts, in this planner's country.
  setSearchCountry(country);
  const countryInfo = countryById(country) ?? countryById("japan");
  const mapHome = useMemo(
    () => ({ center: countryInfo.focus, zoom: countryInfo.mapZoom }),
    [countryInfo],
  );
  const cloudKey = user && syncSpaceId ? syncSpaceId : null;
  const [searchParams] = useSearchParams();
  const linkedVersionAppliedRef = useRef("");
  const [days, setDays] = useState(getInitialDays);
  const [activeDayId, setActiveDayId] = useState(
    () => {
      const initialDays = getInitialDays();
      const savedActiveDayId = localStorage.getItem(ACTIVE_DAY_STORAGE_KEY);
      return initialDays.some((day) => day.id === savedActiveDayId)
        ? savedActiveDayId
        : initialDays[0]?.id ?? "day-1";
    },
  );
  const dayBoardRef = useRef(null);
  const dayPickerRef = useRef(null);
  const [draggedDayId, setDraggedDayId] = useState(null);
  const [dragOverDayId, setDragOverDayId] = useState(null);
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [locating, setLocating] = useState({});
  // A located stop briefly shows 「✓ 已定位」, since a built-in place resolves
  // instantly and the map may not visibly change.
  const [justLocated, setJustLocated] = useState({});
  // Stops the free maps couldn't find wait here, keyed by item id, while their
  // coordinates are looked up; the locate button shows 「定位中…」 meanwhile.
  const [pendingLookups, setPendingLookups] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(PENDING_LOOKUPS_KEY)) ?? {};
    } catch {
      return {};
    }
  });
  const [locationErrors, setLocationErrors] = useState({});
  const [travelSegments, setTravelSegments] = useState({});
  const [cloudLoadedFor, setCloudLoadedFor] = useState(null);
  const [saveRequest, setSaveRequest] = useState(0);
  const [plannerSaveStatus, setPlannerSaveStatus] = useState("");
  const [dayPendingDelete, setDayPendingDelete] = useState(null);
  const [menuItemId, setMenuItemId] = useState(null);
  const [cloudMenus, setCloudMenus] = useState({});
  // `text` is the stop as currently typed, which may be ahead of item.text.
  const getItemMenu = (item, text = item.text) => {
    const saved = cloudMenus[item.id] ?? item.menu;
    return saved?.length ? saved : findPresetMenu(text) ?? saved;
  };
  const initialCloudDataRef = useRef({ days, activeDayId });
  const lastCloudKeyRef = useRef(null);
  const localEditPendingRef = useRef(false);
  // Set by the 儲存 button so the next successful cloud save also keeps a
  // copy of the trip as today's backup.
  const backupRequestedRef = useRef(false);
  const [backupList, setBackupList] = useState(null);
  const itemDraftsRef = useRef(loadItemDrafts());
  const [, setDraftRevision] = useState(0);

  useEffect(() => {
    const dayId = searchParams.get("day");
    const versionId = searchParams.get("version");
    const linkKey = `${dayId ?? ""}:${versionId ?? ""}`;
    if (!dayId || linkedVersionAppliedRef.current === linkKey) return;
    const linkedDay = days.find((day) => day.id === dayId);
    if (!linkedDay) return;
    linkedVersionAppliedRef.current = linkKey;
    setActiveDayId(dayId);
    if (!versionId) return;
    setDays((currentDays) =>
      currentDays.map((day) => {
        if (day.id !== dayId) return day;
        const version = day.versions?.find((entry) => entry.id === versionId);
        return version
          ? { ...day, activeVersionId: versionId, items: version.items }
          : day;
      }),
    );
  }, [days, searchParams]);

  // During a trip the page opens on today's DAY. It jumps once for each date,
  // so picking another DAY afterwards stays put; a phone left on this page
  // overnight moves on when it is picked up again.
  const [todayKey, setTodayKey] = useState(() => getLocalDateKey());
  const jumpedToRef = useRef("");
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setTodayKey(getLocalDateKey());
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  useEffect(() => {
    // A link to one DAY wins over today.
    if (searchParams.get("day")) return;
    const today = days.find((day) => day.date === todayKey);
    if (!today || jumpedToRef.current === `${todayKey}:${today.id}`) return;
    jumpedToRef.current = `${todayKey}:${today.id}`;
    setActiveDayId(today.id);
  }, [days, todayKey, searchParams]);

  useEffect(() => {
    let cancelled = false;
    setCloudLoadedFor(null);
    if (!cloudKey) return () => {
      cancelled = true;
    };
    // Switching to another sync code must show that code's data, never carry
    // the current one over, even when the switch happened on another page.
    const previousSpace =
      lastCloudKeyRef.current ?? localStorage.getItem(PLANNER_SPACE_STORAGE_KEY);
    const isSwitchingSpace = previousSpace !== null && previousSpace !== cloudKey;
    if (isSwitchingSpace) localEditPendingRef.current = false;

    const loadCloudData = async () => {
      window.dispatchEvent(
        new CustomEvent("cloud-sync-status", { detail: "loading" }),
      );
      try {
        const cloud = await loadPlannerCloud(cloudKey);
        if (cancelled) return;
        lastCloudKeyRef.current = cloudKey;
        localStorage.setItem(PLANNER_SPACE_STORAGE_KEY, cloudKey);
        const localData = initialCloudDataRef.current;
        const cloudHasContent =
          Array.isArray(cloud?.days) &&
          cloud.days.length > 0 &&
          hasPlannerContent(cloud.days);
        const localHasContent = hasPlannerContent(localData.days);

        if (cloudHasContent) {
          const cloudDays = cloud.days.map(normalizePlannerDay);
          setDays(cloudDays);
          setActiveDayId((currentId) =>
            cloudDays.some((day) => day.id === currentId)
              ? currentId
              : cloudDays[0].id,
          );
        } else if (isSwitchingSpace) {
          const emptyDays = [makeDay(1), makeDay(2), makeDay(3)];
          setDays(emptyDays);
          setActiveDayId(emptyDays[0].id);
        } else if (localHasContent || !cloud) {
          await savePlannerCloud(cloudKey, { days: localData.days });
        }
        if (!cancelled) {
          setCloudLoadedFor(cloudKey);
          window.dispatchEvent(
            new CustomEvent("cloud-sync-status", { detail: "success" }),
          );
        }
      } catch (error) {
        console.error("無法載入雲端行程", error);
        if (!cancelled) {
          window.dispatchEvent(
            new CustomEvent("cloud-sync-status", { detail: "error" }),
          );
        }
      }
    };

    loadCloudData();
    return () => {
      cancelled = true;
    };
  }, [cloudKey, syncVersion]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(days));
  }, [days]);

  useEffect(() => {
    localStorage.setItem(ACTIVE_DAY_STORAGE_KEY, activeDayId);
  }, [activeDayId]);

  useEffect(() => {
    if (!cloudKey || cloudLoadedFor !== cloudKey || saveRequest === 0) return;
    const backupRequested = backupRequestedRef.current;
    backupRequestedRef.current = false;
    savePlannerCloud(cloudKey, { days })
      .then(async () => {
        localEditPendingRef.current = false;
        setPlannerSaveStatus("已儲存");
        if (backupRequested) {
          try {
            await saveDailyBackupCloud(cloudKey, getLocalDateKey(), { days, menus: cloudMenus });
            setPlannerSaveStatus("已儲存，今天的備份已更新");
          } catch (error) {
            console.error("無法建立備份", error);
            setPlannerSaveStatus("已儲存，但備份失敗");
          }
        }
        window.dispatchEvent(
          new CustomEvent("cloud-sync-status", { detail: "success" }),
        );
      })
      .catch((error) => {
        console.error("無法儲存雲端行程", error);
        setPlannerSaveStatus("已儲存在此裝置，雲端同步失敗");
        window.dispatchEvent(
          new CustomEvent("cloud-sync-status", { detail: "error" }),
        );
      });
  }, [saveRequest, cloudKey, cloudLoadedFor]);

  useEffect(() => {
    if (!cloudKey) return undefined;
    return subscribePlannerCloud(
      cloudKey,
      (cloud) => {
        if (localEditPendingRef.current) return;
        if (!Array.isArray(cloud?.days) || !cloud.days.length) return;
        lastCloudKeyRef.current = cloudKey;
        localStorage.setItem(PLANNER_SPACE_STORAGE_KEY, cloudKey);
        setCloudLoadedFor(cloudKey);
        setDays((currentDays) => {
          const nextDays = cloud.days.map(normalizePlannerDay);
          return JSON.stringify(currentDays) === JSON.stringify(nextDays)
            ? currentDays
            : nextDays;
        });
        setActiveDayId((currentId) =>
          cloud.days.some((day) => day.id === currentId)
            ? currentId
            : cloud.days[0].id,
        );
        window.dispatchEvent(
          new CustomEvent("cloud-sync-status", { detail: "success" }),
        );
      },
      (error) => {
        console.error("無法即時接收雲端行程", error);
        window.dispatchEvent(
          new CustomEvent("cloud-sync-status", { detail: "error" }),
        );
      },
    );
  }, [cloudKey]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const board = dayBoardRef.current;
      const activeSheet = [...(board?.children ?? [])].find(
        (sheet) => sheet.dataset.dayId === activeDayId,
      );
      if (!board || !activeSheet) return;
      board.scrollTo({
        left: activeSheet.offsetLeft,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeDayId]);

  // Keep the chosen DAY tab and the two days on each side of it in view. If
  // they already show, the strip stays put; otherwise it moves just enough to
  // bring them in, and only centres the tab when they cannot all fit.
  useEffect(() => {
    const picker = dayPickerRef.current;
    const tab = picker?.querySelector(".planner-day-tab.is-active");
    if (!picker || !tab) return;
    const tabs = [...picker.querySelectorAll(".planner-day-tab")];
    const index = tabs.indexOf(tab);
    const pickerBox = picker.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    const EDGE = 4;
    const viewLeft = pickerBox.left + EDGE;
    const viewRight = pickerBox.left + picker.clientWidth - EDGE;
    // On a narrow phone two days each side may not fit; then one each side.
    let target = null;
    for (const reach of [2, 1]) {
      const first = tabs[Math.max(0, index - reach)].getBoundingClientRect();
      const last = tabs[Math.min(tabs.length - 1, index + reach)].getBoundingClientRect();
      if (last.right - first.left > viewRight - viewLeft) continue;
      if (first.left >= viewLeft && last.right <= viewRight) return;
      target = picker.scrollLeft + (first.left < viewLeft ? first.left - viewLeft : last.right - viewRight);
      break;
    }
    if (target === null) {
      target =
        picker.scrollLeft + (tabBox.left - pickerBox.left) - (picker.clientWidth - tabBox.width) / 2;
    }
    // Jump rather than glide: the day board below scrolls smoothly at the
    // same moment, and Chrome cancels one smooth scroll when another starts.
    // scrollLeft (not scrollTo with behavior "instant") also works in iOS
    // Safari, which rejects "instant" and would not scroll at all.
    const previousBehavior = picker.style.scrollBehavior;
    picker.style.scrollBehavior = "auto";
    picker.scrollLeft = Math.max(0, Math.min(target, picker.scrollWidth - picker.clientWidth));
    picker.style.scrollBehavior = previousBehavior;
  }, [activeDayId, days.length]);

  const activeDay = days.find((day) => day.id === activeDayId) ?? days[0];
  const items = activeDay.items;
  const routeMapTitle = `DAY ${Math.max(days.indexOf(activeDay), 0) + 1} 路線地圖`;
  const setItems = (updater) =>
    (localEditPendingRef.current = true,
    setDays((current) =>
      current.map((day) => {
        if (day.id !== activeDayId) return day;
        const nextItems =
          typeof updater === "function" ? updater(day.items) : updater;
        return syncActiveVersionItems(day, nextItems);
      }),
    ));
  const updateDay = (dayId, patch) => {
    localEditPendingRef.current = true;
    if (Object.hasOwn(patch, "date")) updateLodgingStayDate(dayId, patch.date);
    setDays((current) =>
      current.map((day) => (day.id === dayId ? { ...day, ...patch } : day)),
    );
  };

  // Spending belongs to the day, not to one of its A／B versions, and is saved
  // as soon as it is entered.
  const saveDayExpenses = (dayId, expenses) => {
    updateDay(dayId, { expenses });
    setPlannerSaveStatus(cloudKey ? "記帳已儲存，正在同步…" : "記帳已儲存在此裝置");
    setSaveRequest((request) => request + 1);
  };

  const saveExpense = (entry) => {
    const list = activeDay.expenses ?? [];
    saveDayExpenses(
      activeDayId,
      list.some((old) => old.id === entry.id)
        ? list.map((old) => (old.id === entry.id ? entry : old))
        : [...list, entry],
    );
  };
  const removeExpense = (id) =>
    saveDayExpenses(activeDayId, (activeDay.expenses ?? []).filter((entry) => entry.id !== id));
  const [expenseItemId, setExpenseItemId] = useState(null);
  // Puts the stop back where it was on screen once its money is written down.
  const expenseReturnRef = useRef(null);
  const liveRate = useTwdRate(countryCurrency(country).code)?.rate;
  const tripExpenses = days.flatMap((day) => day.expenses ?? []);

  const getDayVersions = (day) =>
    Array.isArray(day.versions) && day.versions.length
      ? day.versions.map((version, index) => ({
          ...version,
          label: versionLabel(index),
        }))
      : [{ id: "version-1", label: versionLabel(0), items: day.items }];

  const switchDayVersion = (versionId) => {
    localEditPendingRef.current = true;
    const drafts = new Map(itemDraftsRef.current);
    const currentItems = items.map((item) =>
      drafts.has(item.id) ? withItemText(item, drafts.get(item.id)) : item,
    );
    items.forEach((item) => itemDraftsRef.current.delete(item.id));
    persistItemDrafts(itemDraftsRef.current);
    setDays((currentDays) =>
      currentDays.map((day) => {
        if (day.id !== activeDayId) return day;
        const versions = getDayVersions(day).map((version) =>
          version.id === (day.activeVersionId ?? "version-1")
            ? { ...version, items: currentItems }
            : version,
        );
        const selected = versions.find((version) => version.id === versionId);
        return selected
          ? { ...day, versions, activeVersionId: versionId, items: selected.items }
          : day;
      }),
    );
  };

  const addDayVersion = () => {
    localEditPendingRef.current = true;
    const drafts = new Map(itemDraftsRef.current);
    const currentItems = items.map((item) =>
      drafts.has(item.id) ? withItemText(item, drafts.get(item.id)) : item,
    );
    items.forEach((item) => itemDraftsRef.current.delete(item.id));
    persistItemDrafts(itemDraftsRef.current);
    setDays((currentDays) =>
      currentDays.map((day) => {
        if (day.id !== activeDayId) return day;
        const versions = getDayVersions(day).map((version) =>
          version.id === (day.activeVersionId ?? "version-1")
            ? { ...version, items: currentItems }
            : version,
        );
        const nextItems = currentItems.map((item) => ({
          ...item,
          expenseKey: expenseKeyOf(item),
          id: globalThis.crypto?.randomUUID?.() ?? makeVersionId(),
        }));
        const nextVersion = {
          id: makeVersionId(),
          label: versionLabel(versions.length),
          items: nextItems,
        };
        return {
          ...day,
          versions: [...versions, nextVersion],
          activeVersionId: nextVersion.id,
          items: nextVersion.items,
        };
      }),
    );
  };

  const removeDayVersion = () => {
    const versions = getDayVersions(activeDay);
    if (versions.length <= 1) return;
    localEditPendingRef.current = true;
    setDays((currentDays) =>
      currentDays.map((day) => {
        if (day.id !== activeDayId) return day;
        const activeVersionId = day.activeVersionId ?? "version-1";
        const nextVersions = getDayVersions(day).filter(
          (version) => version.id !== activeVersionId,
        );
        const nextVersion = nextVersions[0];
        return {
          ...day,
          versions: nextVersions,
          activeVersionId: nextVersion.id,
          items: nextVersion.items,
        };
      }),
    );
  };

  const addDay = () => {
    localEditPendingRef.current = true;
    const previousDate = days.at(-1)?.date;
    const date = previousDate ? new Date(`${previousDate}T00:00:00`) : null;
    if (date && !Number.isNaN(date.getTime())) date.setDate(date.getDate() + 1);
    const nextDay = {
      ...makeDay(days.length + 1),
      id: `day-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      date: date ? toDateInputValue(date) : "",
    };
    setDays((current) => [...current, nextDay]);
    setPlannerSaveStatus(cloudKey ? "正在同步新增的 DAY…" : "已儲存在此裝置");
    setSaveRequest((request) => request + 1);
    setActiveDayId(nextDay.id);
    setDraggedId(null);
    setDragOverId(null);
  };

  const removeDay = (dayId) => {
    if (days.length <= 1) return;
    localEditPendingRef.current = true;
    const removedIndex = days.findIndex((day) => day.id === dayId);
    const nextDays = days.filter((day) => day.id !== dayId);
    const nextActive = activeDayId === dayId
      ? nextDays[Math.min(Math.max(removedIndex - 1, 0), nextDays.length - 1)]
      : days.find((day) => day.id === activeDayId);
    removeLodgingsForDay(dayId);
    setDays(nextDays);
    setPlannerSaveStatus(cloudKey ? "正在同步 DAY 變更…" : "已儲存在此裝置");
    setSaveRequest((request) => request + 1);
    if (nextActive) setActiveDayId(nextActive.id);
    setDraggedId(null);
    setDragOverId(null);
  };

  // 刪除整天前先確認，避免誤按日期選擇器或 × 就把一整天的行程刪掉。
  const requestRemoveDay = (dayId) => {
    if (days.length <= 1) return;
    setDayPendingDelete(dayId);
  };

  const confirmRemoveDay = () => {
    if (dayPendingDelete) removeDay(dayPendingDelete);
    setDayPendingDelete(null);
  };


  useEffect(() => {
    if (!dayPendingDelete) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setDayPendingDelete(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [dayPendingDelete]);

  const dropDay = (targetDayId) => {
    if (!draggedDayId || draggedDayId === targetDayId) {
      setDraggedDayId(null);
      setDragOverDayId(null);
      return;
    }

    localEditPendingRef.current = true;
    setDays((currentDays) => {
      const from = currentDays.findIndex((day) => day.id === draggedDayId);
      const to = currentDays.findIndex((day) => day.id === targetDayId);
      if (from < 0 || to < 0) return currentDays;
      const nextDays = [...currentDays];
      const [movedDay] = nextDays.splice(from, 1);
      nextDays.splice(to, 0, movedDay);
      return nextDays;
    });
    setPlannerSaveStatus(cloudKey ? "正在同步 DAY 順序…" : "已儲存在此裝置");
    setSaveRequest((request) => request + 1);
    setDraggedDayId(null);
    setDragOverDayId(null);
  };

  const [mapFocus, setMapFocus] = useState(null);
  // The stop the travellers on the map are at (or heading to). On a desktop,
  // where the map stays beside the itinerary, the itinerary scrolls along to
  // it, but never while the traveller is scrolling or typing themselves.
  const [travelItemId, setTravelItemId] = useState(null);
  const userScrollUntilRef = useRef(0);
  useEffect(() => {
    const hold = () => {
      userScrollUntilRef.current = Date.now() + 8000;
    };
    const events = ["wheel", "touchmove", "keydown", "pointerdown"];
    events.forEach((name) => window.addEventListener(name, hold, { passive: true }));
    return () => events.forEach((name) => window.removeEventListener(name, hold));
  }, []);
  useEffect(() => {
    if (!travelItemId || Date.now() < userScrollUntilRef.current) return;
    if (!window.matchMedia?.("(min-width: 1051px)").matches) return;
    const row = document.querySelector(`.planner-list > li[data-item-id="${CSS.escape(travelItemId)}"]`);
    if (!row || row.contains(document.activeElement)) return;
    const { top, bottom } = row.getBoundingClientRect();
    if (top >= 120 && bottom <= window.innerHeight - 40) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    row.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }, [travelItemId]);
  const plannedStops = useMemo(
    () =>
      items
        .map((item, index) => {
          const town = resolveItemLocation(item);
          if (!town) return null;
          // How they leave this stop, for the travellers on the route map.
          const mode = getTravelMode(item.text);
          // The pin's card goes by the name written in the itinerary.
          const label = getLocationQuery(item.text) || town.name;
          return { item, town, label, order: index + 1, flight: mode === "flight", walking: mode === "walking" };
        })
        .filter(Boolean),
    [items],
  );

  // The shape of each leg between consecutive pins; null draws it straight.
  const routePaths = useMemo(
    () =>
      plannedStops.slice(0, -1).map((stop, index) => {
        const next = plannedStops[index + 1];
        if (next.order !== stop.order + 1) return null;
        return getTravelPath(travelSegments[stop.item.id], getTravelMode(stop.item.text));
      }),
    [plannedStops, travelSegments],
  );

  const travelPairs = useMemo(
    () =>
      items.slice(0, -1).flatMap((item, index) => {
        const nextItem = items[index + 1];
        const from = resolveItemLocation(item);
        const to = resolveItemLocation(nextItem);
        if (!from || !to) return [];
        return [{
          id: `${item.id}--${nextItem.id}`,
          fromItemId: item.id,
          from,
          to,
          needsWalking: WALKING_NOTE_PATTERN.test(item.text),
          needsTransit: TRANSIT_NOTE_PATTERN.test(item.text),
          via: getRouteVia(item.text, from),
        }];
      }),
    [items],
  );
  const travelPairsRef = useRef(travelPairs);
  const travelPairsKey = travelPairs
    .map((pair) =>
      [
        pair.needsWalking,
        pair.needsTransit,
        pair.via.map(({ latitude, longitude }) => `${latitude},${longitude}`).join(";"),
        pair.fromItemId,
        pair.from.id,
        pair.from.latitude,
        pair.from.longitude,
        pair.to.id,
        pair.to.latitude,
        pair.to.longitude,
      ].join(":"),
    )
    .join("|");

  useEffect(() => {
    travelPairsRef.current = travelPairs;
  }, [travelPairs]);

  useEffect(() => {
    let cancelled = false;
    const currentTravelPairs = travelPairsRef.current;
    if (!currentTravelPairs.length) {
      setTravelSegments({});
      return undefined;
    }

    setTravelSegments(
      Object.fromEntries(
        currentTravelPairs.map((pair) => [pair.fromItemId, { status: "loading" }]),
      ),
    );

    const loadSegments = async () => {
      for (const pair of currentTravelPairs) {
        const driving = await requestRoute(pair.from, pair.to, "driving", pair.via).catch(() => null);
        const walking = pair.needsWalking
          ? await requestRoute(pair.from, pair.to, "walking").catch(() => null)
          : null;
        const transit = pair.needsTransit
          ? await requestTransitTime(pair.from, pair.to).catch(() => null)
          : null;
        if (cancelled) return;
        setTravelSegments((current) => ({
          ...current,
          [pair.fromItemId]: {
            status: driving || walking || transit ? "ready" : "error",
            driving,
            walking,
            transit,
          },
        }));
      }
    };
    loadSegments();

    return () => {
      cancelled = true;
    };
  }, [travelPairsKey]);

  const saveAllItemDrafts = () => {
    backupRequestedRef.current = true;
    const drafts = new Map(itemDraftsRef.current);
    const itemsToLocate = items
      .filter((item) => drafts.has(item.id))
      .map((item) => ({
        ...item,
        text: drafts.get(item.id),
        // The old pin belongs to the old text.
        location: drafts.get(item.id) === item.text ? item.location : undefined,
      }))
      .filter((item) => item.text.trim());
    localEditPendingRef.current = true;
    if (drafts.size) {
      setDays((currentDays) =>
        currentDays.map((day) =>
          day.id === activeDayId
            ? syncActiveVersionItems(
                day,
                day.items.map((item) =>
                  drafts.has(item.id)
                    ? withItemText(item, drafts.get(item.id))
                    : item,
                ),
              )
            : day,
        ),
      );
      items.forEach((item) => itemDraftsRef.current.delete(item.id));
      persistItemDrafts(itemDraftsRef.current);
      itemsToLocate.forEach((item) => locateItem(item));
    }
    setPlannerSaveStatus(cloudKey ? "已儲存，正在同步…" : "已儲存在此裝置");
    setSaveRequest((request) => request + 1);
  };
  const applyLocatedItem = (itemId, location, locatedText = "", dayId = activeDayId) => {
    localEditPendingRef.current = true;
    setDays((current) =>
      current.map((day) => {
        if (day.id !== dayId) return day;
        return syncActiveVersionItems(
          day,
          day.items.map((candidate) =>
            candidate.id === itemId
              ? {
                  ...candidate,
                  ...(locatedText ? { text: locatedText } : {}),
                  location,
                }
              : candidate,
          ),
        );
      }),
    );
    itemDraftsRef.current.delete(itemId);
    persistItemDrafts(itemDraftsRef.current);
    setJustLocated((current) => ({ ...current, [itemId]: true }));
    window.setTimeout(() => setJustLocated((current) => ({ ...current, [itemId]: false })), 1600);
    setPendingLookups((current) => withoutKey(current, itemId));
    setPlannerSaveStatus(cloudKey ? "定位完成，正在同步…" : "定位完成");
    setSaveRequest((request) => request + 1);
  };
  // Keep waiting lookups across reloads, and apply each one as soon as its
  // place is known: written back to the queue by the lookup job (live, no
  // reload needed) or already among the built-in places after an update.
  useEffect(() => {
    try {
      localStorage.setItem(PENDING_LOOKUPS_KEY, JSON.stringify(pendingLookups));
    } catch {
      // 無法儲存時只影響重新整理後的「定位中…」顯示。
    }
  }, [pendingLookups]);
  const [lookedUpPlaces, setLookedUpPlaces] = useState({});
  const hasPendingLookups = Object.keys(pendingLookups).length > 0;
  useEffect(() => {
    if (!user || !hasPendingLookups) return undefined;
    return subscribeUnlocatedPlaces(setLookedUpPlaces, (error) =>
      console.error("無法讀取待補地點", error),
    );
  }, [user, hasPendingLookups]);
  useEffect(() => {
    Object.entries(pendingLookups).forEach(([itemId, { query, dayId }]) => {
      const day = days.find((candidate) => candidate.id === dayId);
      const item = day?.items.find((candidate) => candidate.id === itemId);
      // The stop was removed or renamed: stop waiting for it.
      if (!item || getLocationQuery(item.text) !== query) {
        setPendingLookups((current) => withoutKey(current, itemId));
        return;
      }
      const found =
        findNamedPlaceForText(item.text) ??
        Object.values(lookedUpPlaces).find(
          (place) => place.query === query && Number.isFinite(place.latitude),
        );
      if (!found) return;
      const location = found.id
        ? found
        : {
            id: `lookup-${found.latitude.toFixed(5)},${found.longitude.toFixed(5)}`,
            name: found.name || query,
            latitude: found.latitude,
            longitude: found.longitude,
            displayName: found.displayName || "",
            query,
            types: found.types ?? [],
            website: "",
          };
      applyLocatedItem(itemId, location, "", dayId);
    });
    // applyLocatedItem changes on every render; the inputs above decide when to run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLookups, lookedUpPlaces, days]);
  const locateItem = async (item) => {
    if (!item.text.trim() || locating[item.id]) return;
    const namedPlace = findNamedPlaceForText(item.text);
    if (namedPlace) {
      if (isLodgingStay(namedPlace, item.text)) {
        saveLodging(namedPlace, activeDay, item.id);
      } else if (CHECKOUT_PATTERN.test(item.text)) {
        removeLodging(namedPlace.id, activeDayId, item.id);
      }
      setLocationErrors((current) => ({ ...current, [item.id]: "" }));
      applyLocatedItem(item.id, namedPlace, item.text);
      return;
    }
    setLocating((current) => ({ ...current, [item.id]: true }));
    setLocationErrors((current) => ({ ...current, [item.id]: "" }));
    try {
      const location = await geocodeJapanesePlace(item.text);
      if (!location) {
        // The search can miss a place it found before (the free maps change and
        // rate-limit); a stop that already has its pin keeps it.
        if (item.location) {
          setJustLocated((current) => ({ ...current, [item.id]: true }));
          window.setTimeout(() => setJustLocated((current) => ({ ...current, [item.id]: false })), 1600);
          return;
        }
        const fallbackTown = findTownForText(item.text);
        if (fallbackTown) {
          applyLocatedItem(item.id, fallbackTown, item.text);
          return;
        }
        setPendingLookups((current) => ({
          ...current,
          [item.id]: { query: getLocationQuery(item.text), dayId: activeDayId },
        }));
        reportUnlocatedPlace(getLocationQuery(item.text), item.text).catch((error) =>
          console.error("無法送出待補地點", error),
        );
        return;
      }
      if (isLodgingStay(location, item.text)) {
        saveLodging(location, activeDay, item.id);
      } else if (CHECKOUT_PATTERN.test(item.text)) {
        removeLodging(location.id, activeDayId, item.id);
      }
      applyLocatedItem(item.id, location, item.text);
    } catch (error) {
      setLocationErrors((current) => ({
        ...current,
        [item.id]: getGeocodingErrorMessage(error),
      }));
    } finally {
      setLocating((current) => ({ ...current, [item.id]: false }));
    }
  };
  const locateCurrentItem = (item) => {
    const draftText = itemDraftsRef.current.get(item.id) ?? item.text;
    if (!draftText.trim()) return;
    if (draftText !== item.text) {
      setItems((current) =>
        current.map((candidate) =>
          candidate.id === item.id
            ? withItemText(candidate, draftText)
            : candidate,
        ),
      );
      itemDraftsRef.current.delete(item.id);
      persistItemDrafts(itemDraftsRef.current);
    }
    // An edited stop may now be a different place, so its old pin doesn't count.
    locateItem({
      ...item,
      text: draftText,
      location: draftText === item.text ? item.location : undefined,
    });
  };
  const removeItem = (id) => {
    const item = items.find((candidate) => candidate.id === id);
    const lodgingLocation = item?.location ?? findNamedPlaceForText(item?.text ?? "");
    // 即使地點後來被重新判定為非住宿，也要清除先前已收錄的住宿資料。
    removeLodging(lodgingLocation?.id, activeDayId, item.id);
    itemDraftsRef.current.delete(id);
    persistItemDrafts(itemDraftsRef.current);
    setItems((current) => current.filter((item) => item.id !== id));
  };
  // 新增或上下移動行程後，畫面跟著那一列捲動，新增的空白框也直接可以輸入。
  const followItemRef = useRef(null);
  const addItem = (text = "") => {
    const item = makeItem(text);
    followItemRef.current = { id: item.id, focus: true };
    setItems((current) => [...current, item]);
  };

  const openBackupList = () => {
    if (!cloudKey) return;
    setBackupList({ status: "loading", backups: [], restoreId: null });
    listBackupsCloud(cloudKey)
      .then((backups) => setBackupList({ status: "ready", backups, restoreId: null }))
      .catch((error) => {
        console.error("無法讀取備份", error);
        setBackupList({ status: "error", backups: [], restoreId: null });
      });
  };
  const restoreBackup = async (backup) => {
    if (!cloudKey || !Array.isArray(backup?.days) || !backup.days.length) return;
    const restoredDays = backup.days.map(normalizePlannerDay);
    localEditPendingRef.current = true;
    setDays(restoredDays);
    setActiveDayId(restoredDays[0].id);
    setCloudMenus(backup.menus ?? {});
    setBackupList(null);
    setPlannerSaveStatus(`已還原 ${backup.id} 的備份，正在同步…`);
    setSaveRequest((request) => request + 1);
    try {
      await replaceMenusCloud(cloudKey, backup.menus ?? {});
    } catch (error) {
      console.error("無法還原菜單", error);
      setPlannerSaveStatus("行程已還原，但菜單同步失敗");
    }
  };

  const saveItemMenu = (itemId, menu) => {
    setItems((current) =>
      current.map((item) => (item.id === itemId ? { ...item, menu } : item)),
    );
    setCloudMenus((current) => ({ ...current, [itemId]: menu }));
    setPlannerSaveStatus(cloudKey ? "菜單已儲存，正在同步…" : "菜單已儲存在此裝置");
    setSaveRequest((request) => request + 1);
    if (cloudKey) {
      saveMenuCloud(cloudKey, itemId, menu).catch((error) => {
        console.error("無法同步菜單", error);
        setPlannerSaveStatus("菜單已儲存在此裝置，雲端同步失敗");
      });
    }
  };

  // Dishes the traveller tapped as wanted, kept on the itinerary stop (not in
  // the menu) so built-in menus stay up to date; synced with the trip.
  const toggleMenuLike = (itemId, entryId) => {
    setItems((current) =>
      current.map((item) => {
        if (item.id !== itemId) return item;
        const likes = item.menuLikes ?? [];
        const menuLikes = likes.includes(entryId)
          ? likes.filter((id) => id !== entryId)
          : [...likes, entryId];
        return { ...item, menuLikes };
      }),
    );
    setSaveRequest((request) => request + 1);
  };

  useEffect(() => {
    setCloudMenus({});
    if (!cloudKey) return undefined;
    return subscribeMenusCloud(
      cloudKey,
      (menus) => setCloudMenus(menus),
      (error) => console.error("無法即時接收菜單", error),
    );
  }, [cloudKey]);

  const moveItem = (id, direction) => {
    followItemRef.current = { id, focus: false };
    setItems((current) => {
      const from = current.findIndex((item) => item.id === id);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };
  useEffect(() => {
    const follow = followItemRef.current;
    if (!follow) return;
    followItemRef.current = null;
    const row = document.querySelector(`.planner-list > li[data-item-id="${CSS.escape(follow.id)}"]`);
    if (!row) return;
    userScrollUntilRef.current = Date.now() + 8000;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const { top, bottom } = row.getBoundingClientRect();
    if (top < 80 || bottom > window.innerHeight - 40) {
      row.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
    if (follow.focus) row.querySelector("textarea")?.focus({ preventScroll: true });
  }, [items]);

  const dropItem = (targetId) => {
    if (!draggedId || draggedId === targetId) return;
    setItems((current) => {
      const from = current.findIndex((item) => item.id === draggedId);
      const to = current.findIndex((item) => item.id === targetId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <div className="planner-page">
      <section className="planner-workspace">
        <div className="planner-map-card">
          <div className="planner-card-title">
            <div>
              <h2>
                <em className="planner-title-day">
                  DAY {Math.max(days.indexOf(activeDay), 0) + 1}
                </em>{" "}
                路線地圖
              </h2>
            </div>
          </div>
          <div className="planner-map-stage has-route-map">
            <RouteMap stops={plannedStops} paths={routePaths} label={routeMapTitle} focus={mapFocus} home={mapHome} date={activeDay?.date} onTravel={setTravelItemId} />
          </div>
          <p className="planner-map-hint">
          </p>
        </div>

        <aside className="planner-list-card">
          <div className="planner-card-title">
            <div>
              <h2>
                {/* A named trip shows its name in place of the day count. */}
                {/* The brush stroke marks only the number a name starts with. */}
                {(() => {
                  const [, number, rest] = /^(\d*)(.*)$/s.exec(tripName || `${days.length} 天行程表`);
                  return number ? (
                    <><em className="planner-title-day">{number}</em>{rest}</>
                  ) : (
                    <em className="planner-title-day">{rest}</em>
                  );
                })()}
              </h2>
            </div>
          </div>
          <nav className="planner-day-picker" aria-label="選擇行程天數" ref={dayPickerRef}>
            {days.map((day, dayIndex) => {
              const active = day.id === activeDayId;
              return (
                <div
                  className={`planner-day-tab ${active ? "is-active" : ""} ${draggedDayId === day.id ? "is-dragging" : ""} ${dragOverDayId === day.id && draggedDayId !== day.id ? "is-drag-over" : ""}`}
                  key={day.id}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDragOverDayId(day.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    dropDay(day.id);
                  }}
                >
                  <button
                    type="button"
                    className="planner-day-tab-select"
                    draggable
                    aria-pressed={active}
                    aria-label={`DAY ${dayIndex + 1}，按住拖曳可調整順序`}
                    title="按住拖曳可調整 DAY 順序"
                    onClick={() => setActiveDayId(day.id)}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", day.id);
                      setDraggedDayId(day.id);
                    }}
                    onDragEnd={() => {
                      setDraggedDayId(null);
                      setDragOverDayId(null);
                    }}
                  >
                    DAY {dayIndex + 1}
                  </button>
                </div>
              );
            })}
            <div
              className="planner-day-inline-actions"
              role="group"
              aria-label="調整行程天數"
            >
              <button
                type="button"
                className="planner-add-day-button"
                onClick={addDay}
                aria-label="增加一天"
              />
            </div>
          </nav>
          <div
            ref={dayBoardRef}
            className="planner-day-board"
            role="tablist"
            aria-label="三天行程表"
          >
            {days
              .filter((day) => day.id === activeDayId)
              .map((day) => {
              const dayIndex = days.findIndex((entry) => entry.id === day.id);
              const active = true;
              const dayVersions = getDayVersions(day);
              const activeVersionId = day.activeVersionId ?? dayVersions[0].id;
              return (
                <section
                  data-day-id={day.id}
                  className={`planner-day-sheet planner-day-sheet--${(dayIndex % 3) + 1} ${active ? "is-active" : "is-muted"}`}
                  key={day.id}
                  role="tabpanel"
                  aria-label={`第 ${dayIndex + 1} 天`}
                  onClick={() => !active && setActiveDayId(day.id)}
                >
                  <button
                    className="planner-day-delete"
                    type="button"
                    aria-label={`刪除 DAY ${dayIndex + 1}`}
                    title={`刪除 DAY ${dayIndex + 1}`}
                    disabled={days.length <= 1}
                    onClick={(event) => {
                      event.stopPropagation();
                      requestRemoveDay(day.id);
                    }}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                  <button
                    className="planner-day-select"
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveDayId(day.id);
                      setDraggedId(null);
                      setDragOverId(null);
                    }}
                  >
                    <span>DAY {String(dayIndex + 1).padStart(2)}</span>
                  </button>
                  <div className="planner-date-field">
                    {active ? (
                      <div className="planner-date-input">
                        <PlannerDatePicker
                          value={day.date}
                          onChange={(date) => updateDay(day.id, { date })}
                        />
                      </div>
                    ) : (
                      <b>{formatItineraryDate(day.date)}</b>
                    )}
                  </div>
                  <div className="planner-version-picker" aria-label="行程版本">
                    <span>行程版本</span>
                    <div>
                      {dayVersions.map((version) => (
                        <button
                          type="button"
                          className={
                            version.id === activeVersionId ? "is-active" : ""
                          }
                          key={version.id}
                          onClick={() => switchDayVersion(version.id)}
                        >
                          {version.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="is-version-action"
                        onClick={addDayVersion}
                        aria-label="新增行程版本"
                      >
                        ＋
                      </button>
                      <button
                        type="button"
                        className="is-version-action"
                        onClick={removeDayVersion}
                        disabled={dayVersions.length <= 1}
                        aria-label="刪除目前行程版本"
                      >
                        −
                      </button>
                    </div>
                  </div>
                  {active ? (
                    <>
                      <ol className="planner-list">
                        {items.map((item, index) => {
                          const itemDraft = itemDraftsRef.current.get(item.id);
                          const resolvedLocation = resolveItemLocation(item, itemDraft);
                          const nextItem = items[index + 1];
                          const nextDraft = nextItem && itemDraftsRef.current.get(nextItem.id);
                          const nextLocation = nextItem
                            ? resolveItemLocation(nextItem, nextDraft)
                            : null;
                          // Fetched routes follow the saved text; while either end
                          // has unsaved edits, fall back to the rough estimate.
                          const hasUnsavedEnds =
                            (itemDraft !== undefined && itemDraft !== item.text) ||
                            (nextDraft !== undefined && nextDraft !== nextItem.text);
                          const itemMotif = getItineraryMotif(resolvedLocation, item.text);
                          const stopKey = expenseKeyOf(item);
                          const stopExpenses = (day.expenses ?? []).filter((entry) => entry.stopKey === stopKey);
                          const expenseOpen = expenseItemId === item.id;
                          const stopName =
                            (itemDraft ?? item.text).split(/\r?\n/)[0].trim() || `第 ${index + 1} 站`;
                          return (
                            <Fragment key={item.id}>
                            <li
                              data-item-id={item.id}
                              className={[dragOverId === item.id && "is-drag-over", travelItemId === item.id && "is-travel-here"].filter(Boolean).join(" ")}
                              onDragEnd={() => {
                                setDraggedId(null);
                                setDragOverId(null);
                              }}
                              onDragOver={(event) => {
                                event.preventDefault();
                                setDragOverId(item.id);
                              }}
                              onDrop={() => dropItem(item.id)}
                            >
                              <button
                                className="planner-drag-handle planner-stop-tag"
                                type="button"
                                draggable
                                onDragStart={() => setDraggedId(item.id)}
                                onClick={() => {
                                  // A stop with no pin yet gets located first.
                                  if (!plannedStops.some((stop) => stop.item.id === item.id)) {
                                    locateCurrentItem(item);
                                    return;
                                  }
                                  setMapFocus({ itemId: item.id });
                                }}
                                aria-label={`第 ${index + 1} 站，點擊在地圖上顯示，拖曳調整順序`}
                                title="點擊在地圖上顯示・拖曳調整順序"
                              >
                                <span>{String(index + 1).padStart(2, "0")}</span>
                              </button>
                              <div className="planner-item-copy">
                                <div className="planner-item-meta">
                                  <b>
                                    {itemMotif && (
                                      <span
                                        className={`planner-item-category-icon ${itemMotif === "chairlift" ? "is-wide" : ""} ${["pie", "hotdog"].includes(itemMotif) ? "is-pie" : ""} ${["skiTow", "rental", "park"].includes(itemMotif) ? "is-small" : ""} ${["parking", "michiNoEki", "cutlery"].includes(itemMotif) ? "is-compact" : ""}`}
                                        title={getItineraryMotifLabel(itemMotif)}
                                      >
                                        <HandDrawnMotif type={itemMotif} />
                                      </span>
                                    )}
                                  </b>
                                  {resolvedLocation ? (
                                    <>
                                      <div className="planner-meta-actions-group">
                                        <button
                                          className={`planner-locate planner-icon-locate ${locating[item.id] || pendingLookups[item.id] || justLocated[item.id] ? "is-locating" : ""} ${justLocated[item.id] ? "is-located" : ""}`}
                                          type="button"
                                          aria-label="重新定位"
                                          data-tooltip={locating[item.id] || pendingLookups[item.id] ? undefined : "重新定位"}
                                          disabled={locating[item.id]}
                                          onClick={() => locateCurrentItem(item)}
                                        >
                                          {locating[item.id] || pendingLookups[item.id] ? (
                                            "定位中…"
                                          ) : justLocated[item.id] ? (
                                            "✓ 已定位"
                                          ) : (
                                            <span className="planner-locate-icon" aria-hidden="true">⌖</span>
                                          )}
                                        </button>
                                        {((isFoodLocation(resolvedLocation) && itemMotif !== "chairlift" && itemMotif !== "skiTow") ||
                                          // A shop like ハセガワストア is not tagged as a restaurant
                                          // on the map, but its food icon shows it sells meals.
                                          FOOD_MOTIFS.has(itemMotif) ||
                                          getItemMenu(item)?.length > 0) && (
                                          <button
                                            className={`planner-locate planner-menu-btn ${getItemMenu(item)?.length ? "has-menu" : ""}`}
                                            type="button"
                                            aria-label="菜單"
                                            data-tooltip="菜單"
                                            onClick={() => setMenuItemId(item.id)}
                                          >
                                            <MenuIcon />
                                          </button>
                                        )}
                                      </div>
                                    </>
                                  ) : (
                                    <button
                                      className={`planner-locate planner-icon-locate ${locating[item.id] || pendingLookups[item.id] || justLocated[item.id] ? "is-locating" : ""} ${justLocated[item.id] ? "is-located" : ""}`}
                                      type="button"
                                      aria-label="定位"
                                      data-tooltip={locating[item.id] || pendingLookups[item.id] ? undefined : "定位"}
                                      disabled={locating[item.id]}
                                      onClick={() => locateCurrentItem(item)}
                                    >
                                      {locating[item.id] || pendingLookups[item.id] ? (
                                        "定位中…"
                                      ) : justLocated[item.id] ? (
                                        "✓ 已定位"
                                      ) : (
                                        <span className="planner-locate-icon" aria-hidden="true">⌖</span>
                                      )}
                                    </button>
                                  )}
                                </div>
                                <PlannerTextInput
                                  value={
                                    itemDraftsRef.current.get(item.id) ?? item.text
                                  }
                                  onDraftChange={(nextText) => {
                                    localEditPendingRef.current = true;
                                    itemDraftsRef.current.set(item.id, nextText);
                                    persistItemDrafts(itemDraftsRef.current);
                                    setDraftRevision((revision) => revision + 1);
                                  }}
                                />
                                {locationErrors[item.id] && (
                                  <small className="planner-location-error">
                                    {locationErrors[item.id]}
                                  </small>
                                )}
                              </div>
                              <div className="planner-item-actions">
                                <button
                                  type="button"
                                  onClick={() => moveItem(item.id, -1)}
                                  disabled={index === 0}
                                  aria-label="向上移動"
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveItem(item.id, 1)}
                                  disabled={index === items.length - 1}
                                  aria-label="向下移動"
                                >
                                  ↓
                                </button>
                                <button
                                  className="is-delete"
                                  type="button"
                                  onClick={() => removeItem(item.id)}
                                  aria-label="刪除待辦"
                                >
                                  <span aria-hidden="true">×</span>
                                </button>
                              </div>
                              <div className="planner-stop-expense">
                                <StopExpenseButton
                                  country={country}
                                  liveRate={liveRate}
                                  expenses={stopExpenses}
                                  open={expenseOpen}
                                  onClick={() => {
                                    expenseReturnRef.current = holdPlace(`.planner-list > li[data-item-id="${CSS.escape(item.id)}"]`);
                                    setExpenseItemId(expenseOpen ? null : item.id);
                                  }}
                                />
                                {expenseOpen && (
                                  <ExpensePanel
                                    country={country}
                                    liveRate={liveRate}
                                    expenses={stopExpenses}
                                    onSave={(entry) => saveExpense({ ...entry, stopKey, stopName })}
                                    onDone={() => expenseReturnRef.current?.()}
                                    onRemove={removeExpense}
                                  />
                                )}
                              </div>
                            </li>
                            {resolvedLocation && nextLocation && (
                              <TravelSegment
                                key={`travel-${item.id}-${nextItem.id}`}
                                segment={hasUnsavedEnds ? undefined : travelSegments[item.id]}
                                from={resolvedLocation}
                                to={nextLocation}
                                note={itemDraftsRef.current.get(item.id) ?? item.text}
                              />
                            )}
                            </Fragment>
                          );
                        })}
                      </ol>
                      <DayExpenses
                        key={day.id}
                        country={country}
                        liveRate={liveRate}
                        expenses={day.expenses ?? []}
                        stopKeys={new Set(items.map(expenseKeyOf))}
                        tripExpenses={tripExpenses}
                        onSave={saveExpense}
                        onRemove={removeExpense}
                      />
                      <div className="planner-bottom-actions">
                        <button
                          className="planner-add"
                          type="button"
                          onClick={() => addItem()}
                        >
                          <span>＋</span> 增加行程
                        </button>
                        <button
                          className="planner-save-all"
                          type="button"
                          onClick={saveAllItemDrafts}
                        >
                          儲存
                        </button>
                      </div>
                      <span className="planner-save-status" role="status">
                        {plannerSaveStatus}
                      </span>
                      {cloudKey && (
                        <button
                          className="planner-backup-open"
                          type="button"
                          onClick={openBackupList}
                        >
                          備份紀錄（保留最近 3 天）
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="planner-day-preview">
                      {day.items.slice(0, 1).map((item) => (
                        <div key={item.id}>
                          <p>{item.text || "點選後輸入行程"}</p>
                          <i>⠿</i>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </aside>
      </section>
      {menuItemId && (() => {
        const menuItem = items.find((item) => item.id === menuItemId);
        if (!menuItem) return null;
        const menuText = itemDraftsRef.current.get(menuItem.id) ?? menuItem.text;
        const menuLocation = resolveItemLocation(menuItem, itemDraftsRef.current.get(menuItem.id));
        const title =
          menuText.split(/\r?\n/)[0].trim() || menuLocation?.name || "菜單";
        return (
          <PlannerMenuDialog
            key={menuItem.id}
            title={title}
            motif={getItineraryMotif(menuLocation, menuText)}
            mapsQuery={[menuLocation?.name ?? title, menuLocation?.displayName].filter(Boolean).join(" ")}
            initialMenu={getItemMenu(menuItem, menuText)}
            presetMenu={findPresetMenu(menuText)}
            placeId={menuItem.googlePlaceId ?? findGooglePlaceId(menuText)}
            likedIds={menuItem.menuLikes ?? []}
            onToggleLike={(entryId) => toggleMenuLike(menuItem.id, entryId)}
            onSave={(menu) => saveItemMenu(menuItem.id, menu)}
            onClose={() => setMenuItemId(null)}
          />
        );
      })()}
      {backupList && (
        <div className="planner-confirm-backdrop" onClick={() => setBackupList(null)}>
          <section
            className="planner-confirm planner-backup-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="planner-backup-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="planner-backup-title">
              備份紀錄
              <small>按「儲存」時自動備份當天的行程，只保留最近 3 天</small>
            </h2>
            {backupList.status === "loading" && <p>正在讀取備份…</p>}
            {backupList.status === "error" && <p>讀取備份失敗，請稍後再試。</p>}
            {backupList.status === "ready" && !backupList.backups.length && (
              <p>還沒有備份。按下「儲存」後就會備份今天的行程。</p>
            )}
            {backupList.backups.length > 0 && (
              <ul className="planner-backup-list">
                {backupList.backups.map((backup) => (
                  <li key={backup.id}>
                    <div>
                      <strong>{backup.id}</strong>
                      <small>
                        {backup.savedAt
                          ? `${backup.savedAt.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" })} 儲存・`
                          : ""}
                        行程共 {backup.days?.length ?? 0} 天
                      </small>
                    </div>
                    {backupList.restoreId === backup.id ? (
                      <div className="planner-backup-actions">
                        <span>目前的行程會被取代</span>
                        <button
                          type="button"
                          onClick={() => setBackupList((current) => ({ ...current, restoreId: null }))}
                        >
                          取消
                        </button>
                        <button className="is-danger" type="button" onClick={() => restoreBackup(backup)}>
                          確定還原
                        </button>
                      </div>
                    ) : (
                      <div className="planner-backup-actions">
                        <button type="button" onClick={() => downloadBackupFile(backup)}>
                          下載
                        </button>
                        <button
                          type="button"
                          onClick={() => setBackupList((current) => ({ ...current, restoreId: backup.id }))}
                        >
                          還原
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="planner-confirm-actions">
              <button type="button" autoFocus onClick={() => setBackupList(null)}>
                關閉
              </button>
            </div>
          </section>
        </div>
      )}
      {dayPendingDelete && (() => {
        const dayIndex = days.findIndex((day) => day.id === dayPendingDelete);
        const day = days[dayIndex];
        if (!day) return null;
        const itemCount = day.items.filter((item) => item.text.trim()).length;
        return (
          <div
            className="planner-confirm-backdrop"
            onClick={() => setDayPendingDelete(null)}
          >
            <section
              className="planner-confirm"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="planner-confirm-title"
              aria-describedby="planner-confirm-message"
              onClick={(event) => event.stopPropagation()}
            >
              <h2 id="planner-confirm-title">
                刪除 DAY {dayIndex + 1}
                {day.date && <small>{formatItineraryDate(day.date)}</small>}
              </h2>
              <p id="planner-confirm-message">
                {itemCount || day.expenses?.length
                  ? `這一天的 ${itemCount} 個行程、住宿${day.expenses?.length ? `和 ${day.expenses.length} 筆記帳` : ""}紀錄會一起刪除，刪除後無法復原。`
                  : "這一天會被刪除，刪除後無法復原。"}
              </p>
              <div className="planner-confirm-actions">
                <button type="button" autoFocus onClick={() => setDayPendingDelete(null)}>
                  取消
                </button>
                <button className="is-danger" type="button" onClick={confirmRemoveDay}>
                  刪除
                </button>
              </div>
            </section>
          </div>
        );
      })()}
    </div>
  );
}

// Shared with the 想吃清單 page.
export { MenuDishRow, findPresetMenu, getInitialDays, normalizePlannerDay };
export default Planner;
