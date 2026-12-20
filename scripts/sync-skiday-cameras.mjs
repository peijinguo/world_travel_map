import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Skiday 積雪ライブカメラ（比布、キャンモア官網嵌入的那台）：抓最近 24 小時的影像清單與拍攝時間。
// 嵌入播放器在 iframe 裡，網站讀不到影像時間，所以改由這裡同步清單、前端自己播放並標上日本時間。
const cameras = {
  "比布滑雪場": "qEjydhpmHkCaDq8gTRLW",
  "Canmore Ski Village": "869223047442502",
};
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(projectRoot, "src/data/skidayCameras.js");
const WINDOW_SECONDS = 24 * 60 * 60;

const readPrevious = async () => {
  const text = await readFile(outputPath, "utf8").catch(() => "");
  const json = text.match(/export const skidayCameras = ([\s\S]*);\s*$/)?.[1];
  return { text, data: json ? JSON.parse(json) : {} };
};

const previous = await readPrevious();
const result = {};
for (const [resort, imei] of Object.entries(cameras)) {
  try {
    const response = await fetch(`https://api.skiday.app/api/camera_detail?imei=${imei}`, {
      headers: { "user-agent": "TravelMap-SkidayCameraSync/1.0" },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const images = (await response.json())?.camera?.cameraImage?.images ?? [];
    if (images.length < 1) throw new Error("影像清單為空");
    const newest = Math.max(...images.map((image) => image.capturedAt));
    const frames = images
      .filter((image) => image.capturedAt > newest - WINDOW_SECONDS && /^https:\/\/images\.skiday\.app\//.test(image.image_path))
      .sort((a, b) => a.capturedAt - b.capturedAt)
      .map((image) => ({ time: image.capturedAt, url: image.image_path }));
    result[resort] = { frames };
    console.log(`${resort}：${frames.length} 張影像，最新 ${new Date((newest + 9 * 3600) * 1000).toISOString().slice(5, 16).replace("T", " ")}（日本時間）`);
  } catch (error) {
    if (!previous.data[resort]) throw error;
    console.warn(`${resort} Skiday 影像同步失敗，沿用上次資料：${error.message}`);
    result[resort] = previous.data[resort];
  }
}

const source = `// 此檔案由 scripts/sync-skiday-cameras.mjs 自動產生，請勿手動修改。\nexport const skidayCameras = ${JSON.stringify(result, null, 2)};\n`;
if (previous.text !== source) {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, source, "utf8");
}
