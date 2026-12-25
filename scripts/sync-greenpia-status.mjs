import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// グリーンピア大沼的「現在のスキー場」是人工更新的文字：
//   ゲレンデ状況：「＜滑走可能コース＞※営業前」後接每行「× コース名」
//   リフト運行状況：「※営業前」後接每行「第１リフト　9：00～16：30」
// 行首有 ○／×／△ 時照記號判斷；沒有記號時，看整段的「※営業前」等註記。
const officialUrl = "https://www.gp-onuma.com/ski/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/greenpiaStatus.js");

// 雪道編號與難度取自官網コースのご紹介（與 ResortDetail 的 greenpiaOnumaCourses 一致）。
const courseInfo = {
  ファミリーロード: [1, "初級〜中級"],
  ミルキーウェイ: [2, "初級〜中級"],
  パノラマコース: [3, "初級〜中級"],
  スカイウェイ: [4, "中級〜上級"],
  ロマンスコース: [5, "初級"],
  コスミックコース: [6, "上級"],
  超上級コース: [7, "上級"],
  超上級者コース: [7, "上級"],
};
const liftNames = { "第１リフト": "第 1 雙人吊椅", "第２リフト": "第 2 雙人吊椅" };

const decodeHtml = (value) => value
  .replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
  .replace(/[ \t]+/g, " ")
  .trim();

const toHalfWidth = (value) => value
  .replace(/[０-９：]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
  .replace(/　/g, " ");

function block(html, title) {
  const match = html.match(new RegExp(`<dt>${title}</dt>\\s*<dd>([\\s\\S]*?)</dd>`));
  if (!match) throw new Error(`找不到官網「${title}」區塊`);
  return match[1].split(/<br\s*\/?>/i).map(decodeHtml).filter(Boolean);
}

const noteStatus = (note, kind) => {
  if (/営業前/.test(note)) return "營業前";
  if (/営業終了|クローズ/.test(note)) return "本季結束";
  if (/休業|運休/.test(note)) return kind === "lift" ? "停止運行" : "關閉";
  return null;
};

function markStatus(mark, kind) {
  if (/^[○◯〇]/.test(mark)) return kind === "lift" ? "運行中" : "開放";
  if (/^△/.test(mark)) return kind === "lift" ? "部分運行" : "部分開放";
  if (/^[×✕]/.test(mark)) return kind === "lift" ? "停止運行" : "關閉";
  return null;
}

function extractStatus(html) {
  const courseLines = block(html, "ゲレンデ状況");
  const courseNote = courseLines[0]?.match(/※(.+)$/)?.[1] ?? "";
  const courses = courseLines.slice(1).map((line) => {
    const [, mark = "", rest = line] = line.match(/^([○◯〇△×✕])?\s*(.+)$/) ?? [];
    const name = rest.trim();
    const [id, level] = courseInfo[name] ?? ["", ""];
    return {
      id,
      officialName: name,
      level,
      officialStatus: mark,
      status: markStatus(mark, "course") ?? noteStatus(courseNote, "course") ?? "請見官網",
      note: "",
    };
  });

  const liftLines = block(html, "リフト運行状況");
  const liftNote = liftLines.find((line) => line.startsWith("※"))?.slice(1) ?? "";
  const lifts = liftLines.filter((line) => !line.startsWith("※")).map((line) => {
    const half = toHalfWidth(line);
    const [, mark = "", name = half] = half.match(/^([○◯〇△×✕])?\s*(\S+)/) ?? [];
    const hours = half.match(/\d{1,2}:\d{2}\s*[～〜~-]\s*\d{1,2}:\d{2}/)?.[0].replace(/\s/g, "") ?? "";
    const rest = half.replace(mark, "").replace(name, "").replace(hours, "").trim();
    const originalName = line.match(/^[○◯〇△×✕]?\s*(\S+)/)?.[1] ?? name;
    return {
      officialName: originalName,
      name: liftNames[originalName] ?? originalName,
      hours,
      officialStatus: mark || rest,
      // 沒有記號也沒有「※営業前」等註記時，官網只列運行時間，視為運行中。
      status: markStatus(mark, "lift") ?? (/運休|停止|休止/.test(rest) ? "停止運行" : null)
        ?? noteStatus(liftNote, "lift") ?? "運行中",
      note: rest,
    };
  });

  const nightLines = block(html, "ナイター営業").map(toHalfWidth);
  if (lifts.length < 1) throw new Error("官網纜車資料為空");
  if (courses.length < 1) throw new Error("官網雪道資料為空");

  return {
    sourceUrl: officialUrl,
    syncedAt: new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).format(new Date()).replace(/-/g, "."),
    officialNote: courseNote || liftNote,
    night: nightLines.join(" ")
      .replace(/毎週\s*/, "每週")
      .replace(/([月火水木金土日])(?=[・\s※]|$)/g, (day) => ({ 月: "一", 火: "二", 水: "三", 木: "四", 金: "五", 土: "六", 日: "日" })[day])
      .replace(/・/g, "、")
      .replace(/※営業前/, "（營業前）")
      .replace(/リフト最終\s*/, "· 纜車最後搭乘 "),
    lifts,
    courses,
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
    headers: { "user-agent": "TravelMap-GreenpiaStatusSync/1.0" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);

  const status = extractStatus(await response.text());
  const header = "// 此檔案由 scripts/sync-greenpia-status.mjs 自動產生，請勿手動修改。\nexport const greenpiaStatus = ";
  // 官網內容沒變時，每小時仍更新一次 syncedAt，頁面上的「最後檢查」才不會停在很久以前。
  const previous = await readFile(outputPath, "utf8").catch(() => "");
  const strip = (text) => text.replace(/"syncedAt": "[^"]*",?/, "");
  const source = `${header}${JSON.stringify(status, null, 2)};\n`;
  // syncedAt 是日本時間的「YYYY.MM.DD HH:MM」。
  const checkedAt = previous.match(/"syncedAt": "(\d{4})\.(\d\d)\.(\d\d) (\d\d:\d\d)"/);
  const recentlyChecked = checkedAt
    && Date.now() - Date.parse(`${checkedAt[1]}-${checkedAt[2]}-${checkedAt[3]}T${checkedAt[4]}:00+09:00`) < 60 * 60 * 1000;
  if (strip(previous) === strip(source) && recentlyChecked) {
    console.log("グリーンピア大沼官網狀態沒有變動。");
  } else {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, source, "utf8");
    console.log(`已從グリーンピア大沼官網同步 ${status.lifts.length} 座纜車、${status.courses.length} 條雪道（${status.officialNote || "營業中"}）。`);
  }
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`グリーンピア大沼官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
