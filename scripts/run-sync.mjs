// 執行一支雪場同步腳本，官網有讀到就記下「最後檢查」時間（src/data/syncChecks.js）。
// 官網好幾天沒改內容時，畫面仍看得出我們有在檢查；讀取失敗則時間停住。
// 用法：node scripts/run-sync.mjs pippu-status
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const outputPath = resolve(scriptsDir, "../src/data/syncChecks.js");
// 腳本名稱 → 網站上用的雪場代號（src/component/skiLive.js）
const resorts = {
  "asari-lift-status": "asari",
  "bankei-status": "bankei",
  "kokusai-lift-status": "kokusai",
  "moiwa-lift-status": "sapporomoiwa",
  "nanae-lift-status": "nanae",
  "greenpia-status": "greenpia",
  "canmore-status": "canmore",
  "kamui-status": "kamui",
  "kurodake-status": "kurodake",
  "pippu-status": "pippu",
  "owani-status": "owani",
  "onze-status": "onze",
  "aomori-spring-status": "aomori",
  "mashike-status": "shokanbetsu",
  "usujiri-status": "usujiri",
  "teine-lift-status": "teine",
  "zao-lift-status": "zao",
};

const name = process.argv[2];
const result = spawnSync(process.execPath, [resolve(scriptsDir, `sync-${name}.mjs`)], { encoding: "utf8" });
process.stdout.write(result.stdout ?? "");
process.stderr.write(result.stderr ?? "");
if (result.status !== 0) process.exit(result.status ?? 1);

// 各腳本讀不到官網時保留舊資料、只印「同步失敗」。
const failed = `${result.stdout}${result.stderr}`.includes("同步失敗");
const resort = resorts[name];
if (resort && !failed) {
  const source = await readFile(outputPath, "utf8").catch(() => "");
  const checks = JSON.parse(source.match(/= (\{[\s\S]*\});/)?.[1] ?? "{}");
  const japan = (time) => new Date(time + 9 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");
  // 每小時最多改寫一次，避免每 15 分鐘就重新發布網站。
  if (!checks[resort] || checks[resort] < japan(Date.now() - 55 * 60 * 1000)) {
    checks[resort] = japan(Date.now());
    await writeFile(outputPath, `// 此檔案由 scripts/run-sync.mjs 自動產生，請勿手動修改。\nexport const syncChecks = ${JSON.stringify(checks, null, 2)};\n`, "utf8");
  }
}
