import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const officialUrl = "https://zaomountainresort.com/ropeway-lift-information/";
const courseUrl = "https://zaomountainresort.com/area-information/";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/zaoLiftStatus.js");

// 官網的運行狀況表：番号、名稱、運行状況、営業時間。
function extractLifts(html) {
  const rows = html.matchAll(
    /<td class="num"[^>]*>\s*(\d+)\s*<\/td>\s*<td class="name">([^<]*)<\/td>\s*<td class="jyoko"[^>]*>([^<]*)<\/td>\s*<td class="time"[^>]*>([^<]*)<\/td>/g,
  );
  return Array.from(rows, ([, number, name, status, time]) => {
    const [openTime = "", closeTime = ""] = time.trim().split(/[〜～~]/);
    return { number: Number(number), name: name.trim(), officialStatus: status.trim(), openTime, closeTime };
  });
}

// 官網地圖是一疊同尺寸的圖層（底圖、雪道箭頭、纜車線、文字標籤），
// 顏色由圖檔代表狀態，所以依官網的 z-index 順序記下目前的檔名即可。
function extractMapLayers(html) {
  const images = html.matchAll(/img\/map\/((?:(?:lift|course)\/)?[\w-]+\.(?:png|gif))"[^>]*z-index:\s*(\d+)/g);
  return Array.from(images, ([, file, z]) => ({ file, z: Number(z) }))
    // map03 是手機用的小底圖，一律用大張的 map02。
    .map((layer) => (layer.file === "map03.png" ? { ...layer, file: "map02.png" } : layer))
    .sort((a, b) => a.z - b.z)
    .map((layer) => layer.file);
}

// 雪道開放狀況在另一頁「本日のゲレンデ情報」：名稱、滑走可否、コメント。
function extractCourses(html) {
  const rows = html.matchAll(
    /<td class="name">([^<]*)<\/td>\s*<td class="kahi"[^>]*>([^<]*)<\/td>\s*<td class="yukishitsu"[^>]*>([^<]*)<\/td>/g,
  );
  return Array.from(rows, ([, name, status, comment]) => (
    { name: name.trim(), officialStatus: status.trim(), comment: comment.trim() }
  ));
}

async function fetchPage(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "TravelMap-ZaoStatusSync/1.0" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`官網回應 HTTP ${response.status}`);
  return response.text();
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
  const [html, courseHtml] = await Promise.all([fetchPage(officialUrl), fetchPage(courseUrl)]);
  const lifts = extractLifts(html);
  if (lifts.length < 1) throw new Error("找不到官網纜車運行狀況表");
  const layers = extractMapLayers(html);
  if (!layers.includes("map02.png")) throw new Error("找不到官網運行地圖");
  const courses = extractCourses(courseHtml);
  if (courses.length < 1) throw new Error("找不到官網雪道開放狀況表");

  const source = `// 此檔案由 scripts/sync-zao-lift-status.mjs 自動產生，請勿手動修改。\nexport const zaoLiftStatuses = ${JSON.stringify(lifts, null, 2)};\n\nexport const zaoMapLayers = ${JSON.stringify(layers, null, 2)};\n\nexport const zaoCourseStatuses = ${JSON.stringify(courses, null, 2)};\n`;
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, source, "utf8");
  console.log(`已從藏王官網同步 ${lifts.length} 條纜車、${courses.length} 條雪道資料。`);
} catch (error) {
  if (await hasCachedData()) {
    console.warn(`藏王官網同步失敗，沿用上次資料：${error.message}`);
  } else {
    throw error;
  }
}
