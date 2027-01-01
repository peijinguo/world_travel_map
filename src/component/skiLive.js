// What is running on a resort's hill right now, from the official status feeds,
// and a guess at how busy it is (no resort publishes a head count).
import { aomoriSpringStatus } from "../data/aomoriSpringStatus";
import { asariLiftStatus } from "../data/asariLiftStatus";
import { bankeiStatus } from "../data/bankeiStatus";
import { canmoreStatus } from "../data/canmoreStatus";
import { greenpiaStatus } from "../data/greenpiaStatus";
import { kamuiStatus } from "../data/kamuiStatus";
import { kokusaiLiftStatus } from "../data/kokusaiLiftStatus";
import { kurodakeStatus } from "../data/kurodakeStatus";
import { mashikeStatus } from "../data/mashikeStatus";
import { moiwaLiftStatus } from "../data/moiwaLiftStatus";
import { nanaeLiftStatus } from "../data/nanaeLiftStatus";
import { onzeStatus } from "../data/onzeStatus";
import { owaniStatus } from "../data/owaniStatus";
import { pippuStatus } from "../data/pippuStatus";
import { resortStatus } from "../data/resortStatus";
import { syncChecks } from "../data/syncChecks";
import { teineLiftStatus } from "../data/teineLiftStatus";
import { usujiriStatus } from "../data/usujiriStatus";
import { zaoCourseStatuses, zaoLiftStatuses } from "../data/zaoLiftStatus";

// Mashike lights up to 21:00 on Fridays and Saturdays in January and February,
// and Monday to Saturday in March.
const mashikeNight = (jst) => {
  const month = jst.getUTCMonth() + 1;
  const day = jst.getUTCDay();
  return ((month === 1 || month === 2) && (day === 5 || day === 6)) || (month === 3 && day !== 0) ? 21 : null;
};

// Per resort: its feed, its hours (JST, used where a lift lists none) and which
// lift of the feed each lift of the 3D map is. A lift not listed stays still.
const FEEDS = {
  // Only a notice is posted, and only when something changes.
  usujiri: { data: { ...usujiriStatus, updatedAt: usujiriStatus.checkedAt }, hours: [13, 21], keeps: true, lifts: {
    "第 1 拖繩": "第1リフト（ロープ塔）", "第 2 拖繩": "第2リフト（ロープ塔）" } },
  teine: { data: teineLiftStatus, hours: [9, 20], lifts: {
    "パノラマ1号リフト": "パノラマ1号", "パノラマ2号リフト": "パノラマ2号", "Summit 四人吊椅": "サミットエクスプレス", "パラダイスリフト": "パラダイスリフト",
    "8 人纜車": "エイトゴンドラ", "白樺第1リフトA線": "白樺第1リフト", "白樺第1リフトB線": "白樺第1リフト", "白樺第2リフト": "白樺第2リフト",
    "白樺第3リフト": "白樺第3リフト", "聖火台第1リフト": "聖火台第1リフト" } },
  kokusai: { data: { ...kokusaiLiftStatus, updatedAt: kokusaiLiftStatus.syncedAt }, hours: [9, 17], lifts: {
    "8 人纜車": "スカイキャビン８", "Märchen 四人吊椅": "メルヘンクワッドリフト", "Echo 四人吊椅": "エコークワッドリフト", "Woody 雙人吊椅": "ウッディーペアリフト" } },
  sapporomoiwa: { data: moiwaLiftStatus, hours: [9, 21], lifts: {
    "第 1 雙人吊椅 A 線": "第1ペアリフトA線", "第 1 雙人吊椅 B 線": "第1ペアリフトB線", "第 2 三人吊椅": "第2トリプルリフト",
    "第 3 雙人吊椅": "第3ペアリフト", "第 4 三人吊椅": "第4トリプルリフト" } },
  nanae: { data: nanaeLiftStatus, hours: [9, 21], lifts: {
    "6 人廂型纜車": "ゴンドラ", "第 1 雙人吊椅": ["第１ペアリフト", "第１ペアリフト(ナイター)"], "第 1 高速吊椅": "第１高速リフト" },
    // Open to sightseers only: the cars turn, nobody skis down from it.
    sightseeing: "觀光運行" },
  greenpia: { data: { ...greenpiaStatus, updatedAt: greenpiaStatus.syncedAt }, hours: [9, 21], lifts: {
    "第 1 雙人吊椅": "第１リフト", "第 2 雙人吊椅": "第２リフト" } },
  kamui: { data: kamuiStatus, hours: [9, 16], lifts: {
    "4 人纜車": "カムイゴンドラ", "第 1 雙人吊椅": "第1リフト", "第 2 雙人吊椅": "第2リフト", "第 3 雙人吊椅": "第3リフト",
    "第 4 雙人吊椅": "第4リフト", "第 5 雙人吊椅": "第5リフト" } },
  bankei: { data: bankeiStatus, hours: [9, 21], lifts: {
    "センター": "センタートリプル", "オレンジ ペア": "オレンジペア", "ウェスト ペア": "ウエストペア", "イースト ペア": "イーストペア" } },
  asari: { data: asariLiftStatus, hours: [9, 17], lifts: {
    "黃線吊椅": "イエローリフト", "紅線吊椅": "レッドリフト", "綠線吊椅": "グリーンリフト", "紫線吊椅": "パープルリフト" } },
  aomori: { data: aomoriSpringStatus, hours: [8.5, 16.5], lifts: {
    "纜車 Gondola": "ゴンドラ", "第 1 四人吊椅": "クワッド1", "第 2 四人吊椅": "クワッド2", "Diamond 雙人吊椅": "ダイアモンド・ペアリフト" } },
  // The time is the official page's own: it is rewritten only when the runs change.
  canmore: { data: canmoreStatus, hours: [9, 20.5], keeps: true, lifts: {
    "4 人吊椅": "4人乗りリフト（クワッド）", "2 人吊椅": "2人乗りリフト（ペア）" } },
  kurodake: { data: kurodakeStatus, hours: [8, 16], lifts: { "雙人吊椅": "黒岳リフト（5 合目 ⇄ 7 合目）" } },
  onze: { data: onzeStatus, hours: [9, 23], ownHours: false, lifts: {
    "全景 4 人吊椅": "４人乗りクワッドリフト", "Sunshine 雙人吊椅": "２人乗りペアリフト" } },
  owani: { data: owaniStatus, hours: [8.5, 16.5], lifts: {
    "雨池雙人吊椅": "雨池ペアリフト", "國際 Family 吊椅": "国際ファミリーリフト", "第 3 雙人吊椅": "第3ペアリフト" } },
  pippu: { data: pippuStatus, hours: [9, 20.5], lifts: {
    "第 6 吊椅": "第6リフト", "第 2 雙人吊椅 A 線": "第2リフトA", "第 2 雙人吊椅 B 線": "第2リフトB" } },
  // The town posts notices only when something changes, so age says nothing.
  shokanbetsu: { data: mashikeStatus, hours: [9.5, 17], night: mashikeNight, keeps: true, lifts: {
    "第 1 雙人吊椅": "第1リフト", "第 2 雙人吊椅": "第2リフト" } },
  zao: { data: {
    lifts: zaoLiftStatuses.map((lift) => ({ officialName: lift.name, status: lift.officialStatus, hours: lift.openTime && `${lift.openTime}-${lift.closeTime}` })),
    courses: zaoCourseStatuses.map((course) => ({ officialName: course.name, status: course.officialStatus })),
  }, hours: [8.5, 21], keeps: true, lifts: {
    "藏王空中纜車山麓線": "蔵王ロープウェイ山麓線", "藏王空中纜車山頂線": "蔵王ロープウェイ山頂線", "藏王中央空中纜車": "蔵王中央ロープウェイ",
    "藏王 Sky Cable": "スカイケーブル", "溫泉第１雙人吊椅": "温泉第１ペア", "溫泉第２四人吊椅": "温泉第２クワット", "溫泉第３": "温泉第３パラレルＡＢ",
    "龍山雙人吊椅 1": "竜山ペア", "龍山雙人吊椅 2": "竜山ペア", "中央第２雙人吊椅A,B": "中央第２ペアＡＢ", "中央第１雙人吊椅": "中央第１ペアＡＢ",
    "片貝三人吊椅": "片貝トリプル", "Paradise 雙人吊椅A,B": "蔵王パラダイスペアＡ・Ｂ", "菖蒲沼第１第２": "菖蒲沼第２ペア",
    "Utopia 第２雙人吊椅": "ユートピア第２ペア", "橫倉第１雙人吊椅": "横倉ペア", "Astoria 第２雙人吊椅": "アストリア第２ペア",
    "Astoria 第３雙人吊椅": "アストリア第３ペア", "Sunrise 雙人吊椅": "サンライズペア", "中森第２雙人吊椅": "中森第２ペア",
    "中森第１三人吊椅": "中森第１トリプル", "國体雙人吊椅": "蔵王国体ペア", "見返り雙人吊椅": "見返りペア", "Diamond 第２雙人吊椅": "ダイヤモンド第２ペア",
    "溫泉第４四人吊椅": "温泉第４クワット", "大森四人吊椅": "大森クワトロ", "黑姫第１四人吊椅": "黒姫第１クワトロ" } },
};

// The resorts of scripts/sync-resort-status.mjs: their lifts are found on the
// 3D map by name. Hours apply where a lift lists none.
const SYNCED_HOURS = { asahidake: [9, 16], hakkoda: [9, 16.5], takino: [9.25, 15.75], fus: [9, 21], santa: [9.5, 21] };
// Lifts the map and the official page call differently.
const GORYU = {
  "ゴンドラリフトLine8": "ゴンドラLine-8", "ペアリフト Line A,B": "ペアリフトLine-A.B", "クワッドリフト Line C": "クワットリフトLine-C",
  "ペアリフト Line D": "ペアリフトLine-D", "高速ペアリフト Line E": "高速ペアリフトLine-E", "とうみ第１ペア": "とおみ第1ペアリフト",
  "とうみ第２ペア": "とおみ第2ペアリフト", "とうみスカイフォー": "とおみスカイフォーリフト",
  "アルプス第２ペア": "アルプス第2・第4ペアリフト", "アルプス第４ペア": "アルプス第2・第4ペアリフト" };
const SYNCED_NAMES = {
  hirafu: { "King Gondola": "キングゴンドラ(8人乗り)", "キングホリデー第1ペア": "キングホリデーペア", "エース第3ペアリフト": "エース第3クワッド",
    "キング第３リフト": "キング第３シックス", "キング第4リフト": "キング第４シングル" },
  village: { "ワンダーランドチェアB線": "ワンダーランドチェアA・B" },
  okushiga: { "第1ペア": "奥志賀高原第1ペア", "第４ペア": "奥志賀高原第4ペア", "奥志賀ゴンドラ": "奥志賀高原ゴンドラ" },
  yakebitai: { "第2高速リフト": "焼額山第2高速", "第3高速リフト": "焼額山第3高速" },
  happo: { "八方ゴンドラリフト「アダム」": "八方尾根ゴンドラリフト「アダム」", "八方リーセンクワッド": "八方リーゼンクワッド" },
  iwatake: { "ノア": "ゴンドラリフト" },
  tenguyama: { "パノラマペアリフト": "ペアリフト", "山頂ファミリーリフト": "ペアリフト", "観光ロープウェイ": "ロープウエイ" },
  goryu: GORYU, hakuba47: GORYU,
};
for (const [key, entry] of Object.entries(resortStatus)) {
  // Goryu and 47 are one hill on one map.
  const lifts = key === "goryu" || key === "hakuba47"
    ? [...(resortStatus.goryu?.lifts ?? []), ...(resortStatus.hakuba47?.lifts ?? [])] : entry.lifts;
  FEEDS[key] = { data: { ...entry, lifts, updatedAt: entry.updatedAt || entry.checkedAt },
    hours: SYNCED_HOURS[key] ?? [8, 21], keeps: entry.keeps, byName: true, names: SYNCED_NAMES[key] };
}
// 「エースゴンドラ(10人乗り)」 and 「エースゴンドラ」 are the same lift.
const liftKey = (name) => name.normalize("NFKC").replace(/\(.*?\)/g, "").replace(/[\s・·「」]/g, "")
  .replace(/リフト|線$/g, "").replace(/クワット/g, "クワッド").replace(/ウェー|ウェイ|ウエイ/g, "ウエ").replace(/第/g, "");
const sameLift = (a, b) => {
  const [x, y] = [liftKey(a), liftKey(b)];
  return x === y || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x)));
};

const RUNNING = /^(運行中|観光運行|觀光運行|全場營業|減速運行|減速中|開放)/;
const OPEN = /^(開放|営業中|OPEN|◯|○|〇|滑走可|オープン|一部オープン|全場營業|部分開放)/;

const japanTime = (now) => new Date(now.getTime() + 9 * 3600 * 1000);
const hour = (jst) => jst.getUTCHours() + jst.getUTCMinutes() / 60;

// Whether a date is no more than `days` days before today (JST).
const fresh = (updatedAt, now, days = 1) => {
  const found = /(?:(\d{4})[./-])?(\d{1,2})[./-](\d{1,2})/.exec(updatedAt ?? "");
  if (!found) return false;
  const jst = japanTime(now);
  const day = Date.UTC(Number(found[1] ?? jst.getUTCFullYear()), found[2] - 1, Number(found[3]));
  const today = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate());
  return today - day >= 0 && today - day <= days * 86400000;
};

// A lift's listed hours, such as "13:00~20:30" or Asari's "10:00-16:45".
const span = (text, hours) => {
  const found = /(\d{1,2}):(\d{2})\s*[~〜～–-]\s*(\d{1,2}):(\d{2})/.exec(text ?? "");
  return found ? [Number(found[1]) + found[2] / 60, Number(found[3]) + found[4] / 60] : hours;
};
const clock = (time) => `${Math.floor(time)}:${String(Math.round((time % 1) * 60)).padStart(2, "0")}`;

const plain = (name) => name.normalize("NFKC").replace(/[\s・·]/g, "").replace(/^\d+(?=\D)/, "")
  .replace(/(上部|下部)$/, "").replace(/コース|ゲレンデ/g, "").replace(/ウェ/g, "ウエ").replace(/ヤモ/g, "アモ");

// New Year and the national holidays of the 2026-27 season.
const HOLIDAYS = ["12-29", "12-30", "12-31", "1-1", "1-2", "1-3", "1-11", "2-11", "2-23", "3-22"];

// How full the slopes are likely to be, 0 to 1: the kind of day and the hour.
export function crowd(now = new Date()) {
  const jst = japanTime(now);
  const month = jst.getUTCMonth() + 1;
  const date = jst.getUTCDate();
  const day = jst.getUTCDay();
  const busy = HOLIDAYS.includes(`${month}-${date}`) ? 1 : day === 0 || day === 6 ? 0.85
    : (month === 12 && date >= 25) || (month === 1 && date <= 7) ? 0.6 : 0.35;
  const time = hour(jst);
  const [, share] = [[9, 0.35], [10, 0.6], [12, 0.95], [13, 0.75], [15, 1], [16, 0.75], [17, 0.5], [24, 0.35]].find(([until]) => time < until);
  const level = busy * share;
  return { level, word: level > 0.65 ? "多" : level > 0.35 ? "普通" : "少" };
}

const counted = (resort, lift) => RUNNING.test(lift.status) || (resort === "asari" && /\d:\d\d/.test(lift.officialStatus));

// When a lift the feed counts as running turns today: [from, to] in JST hours.
const spanOf = (resort, feed, lift, jst) => span(resort === "asari" ? lift.officialStatus : feed.ownHours === false ? "" : lift.hours ?? lift.detail,
  [feed.hours[0], feed.night?.(jst) ?? feed.hours[1]]);

// The feed's lifts as of now, for the status tables: one the official page
// marks as running reads "9:00 開始" before its hours and "已收班" after them.
export function liftsNow(resort, lifts, now = new Date()) {
  const feed = FEEDS[resort];
  if (!feed) return lifts;
  const jst = japanTime(now);
  const time = hour(jst);
  return lifts.map((lift) => {
    if (!counted(resort, lift)) return lift;
    const [from, to] = spanOf(resort, feed, lift, jst);
    if (from >= to || (time >= from && time < to)) return lift;
    const status = time < from ? `${clock(from)} 開始` : "已收班";
    // Asari and Zao are read by their official wording, so that changes too.
    if (resort === "asari") return { ...lift, officialStatus: status };
    if (resort === "zao") return { ...lift, status, officialStatus: "運休中" };
    return { ...lift, status, mark: "" };
  });
}

// Whether any lift of the resort is turning now, for the official live maps.
export function anyLiftNow(resort, now = new Date()) {
  const feed = FEEDS[resort];
  return liftsNow(resort, feed.data.lifts, now).some((lift) => counted(resort, lift));
}

// lifts: the 3D map's lift names. Returns which of them are turning, and a test
// for whether a run may have skiers on it.
export function liveHill(resort, lifts, now = new Date()) {
  const feed = FEEDS[resort];
  const closed = { running: new Set(), skiable: () => false };
  if (!feed) return { ...closed, state: "unknown" };
  const { data } = feed;
  // Some resorts leave their page's date alone for days while nothing changes,
  // so a page we read today still counts, unless its date is weeks old.
  const checkedAt = syncChecks[resort] ?? data.checkedAt;
  const current = fresh(data.updatedAt, now) || (fresh(checkedAt, now) && fresh(data.updatedAt, now, 14));
  if (!feed.keeps && !current) return { ...closed, state: "stale", updatedAt: data.updatedAt, checkedAt };
  const jst = japanTime(now);
  const time = hour(jst);
  const running = new Set();
  let carrying = false;
  // For lifts the feed counts as running but whose hours are not now.
  let opens = null;
  let ended = false;
  for (const name of lifts) {
    const wanted = [feed.lifts?.[name]].flat();
    const on = data.lifts.filter((lift) => {
      const alias = feed.names?.[name];
      if (feed.byName ? !(alias ? alias === lift.officialName : sameLift(name, lift.officialName)) : !wanted.includes(lift.officialName)) return false;
      if (!counted(resort, lift)) return false;
      const [from, to] = spanOf(resort, feed, lift, jst);
      // Asari writes "10:00-10:00" for a lift that will not turn.
      if (from >= to) return false;
      if (time < from) opens = Math.min(opens ?? from, from);
      else if (time >= to) ended = true;
      return time >= from && time < to;
    });
    if (!on.length) continue;
    running.add(name);
    carrying ||= on.some((lift) => !feed.sightseeing || lift.status !== feed.sightseeing);
  }
  const courses = (data.courses ?? []).map((course) => ({ name: plain(course.officialName ?? course.name), open: [course.status, course.officialStatus].some((status) => OPEN.test(status) && !/予定/.test(status)) }));
  const skiable = (run) => {
    if (!carrying) return false;
    if (!courses.length) return true;
    const wanted = plain(run);
    return wanted.length > 0 && courses.some((course) => course.open && (course.name === wanted
      || (Math.min(course.name.length, wanted.length) >= 3 && (course.name.includes(wanted) || wanted.includes(course.name)))));
  };
  const state = running.size ? "open" : opens !== null ? "early" : ended ? "over" : "closed";
  return { running, skiable, state, opens: opens === null ? null : clock(opens), updatedAt: data.updatedAt, checkedAt };
}
