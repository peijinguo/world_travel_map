// 各雪場即時同步的時段（日本時間）。從 8:00 開始（官網多在開門前更新），
// 到營業結束後 15 分鐘，好抓到收場時的最後狀態。
// 用法：node scripts/resort-hours.mjs <resort>，在時段內 exit 0，否則 exit 1。
// 營業時間來源（2026-27 季）：
//   teine   官網 gelande-report：Highland 9:00–16:00、Olympia 含夜滑 9:00–20:00
//   zao     官網運行状況表：8:30–17:00（另有夜滑）
//   others  sync-resort-status.mjs 的各雪場（二世古夜滑最晚到 20:30 左右）
//   asari   官網纜車時間最晚約 16:45
//   bankei  官網：9:00–21:00
//   kokusai 官網：9:00–17:00
//   moiwa   官網 skiareainformation：9:00–21:00
//   nanae   官網 gelande：9:00–17:00；夜滑 1/2–2/28 的週五六日 17:00–21:00
//   kurodake 官網：ロープウェイ 8:00–16:00
//   kamui   官網 today：9:00–16:00（第 4 吊椅最晚）
//   canmore 官網：9:00–20:30（夜滑 16:30–20:30）
//   pippu   官網：9:00–16:00；夜滑（至 2 月底）16:00–20:30
//   mashike 增毛町官網：10:00–17:00（日、假日 9:30 起）；夜滑 1–2 月週五六、3 月週一至六 至 21:00
//   aomorispring 官網：無夜滑（日間營業）
//   onze    官網：9:00–23:00（夜滑至 22:45 末班）
//   owani   官網：8:30–16:30（官網只在早上 7:30 發一則報告）
//   usujiri 官網：ロープ塔 13:00–16:00、夜滑 18:00–21:00（日、假日另有 9:00–12:00）
//   greenpia 官網 ski：9:00–17:00；夜滑每週五、六 17:00–21:00
const START = "08:00";
// 函館七飯官網約 07:00–07:20 就貼出當天的實景照和營運狀態。
const EARLY_STARTS = { nanae: "07:00" };
const GRACE_MINUTES = 15;

const resorts = {
  others: () => "21:00",
  asari: () => "17:00",
  teine: () => "20:00",
  zao: () => "21:00",
  bankei: () => "21:00",
  kokusai: () => "17:00",
  moiwa: () => "21:00",
  kurodake: () => "16:00",
  onze: () => "23:00",
  aomorispring: () => "16:30",
  owani: () => "16:30",
  usujiri: () => "21:00",
  mashike: (date) => {
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDay();
    const night = ((month === 1 || month === 2) && [5, 6].includes(day)) || (month === 3 && day !== 0);
    return night ? "21:00" : "17:00";
  },
  kamui: () => "16:00",
  canmore: () => "20:30",
  pippu: (date) => (date.getUTCMonth() + 1 <= 2 || date.getUTCMonth() + 1 === 12 ? "20:30" : "16:00"),
  greenpia: (date) => ([5, 6].includes(date.getUTCDay()) ? "21:00" : "17:00"),
  nanae: (date) => {
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDay(); // 0 = 日, 5 = 五, 6 = 六
    const nightSeason = (month === 1 && date.getUTCDate() >= 2) || month === 2;
    return nightSeason && [0, 5, 6].includes(day) ? "21:00" : "17:00";
  },
};

const toMinutes = (time) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

export function isSyncTime(resort, now = new Date()) {
  const closing = resorts[resort];
  if (!closing) throw new Error(`未知的雪場：${resort}`);
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const minutes = jst.getUTCHours() * 60 + jst.getUTCMinutes();
  return minutes >= toMinutes(EARLY_STARTS[resort] ?? START) && minutes <= toMinutes(closing(jst)) + GRACE_MINUTES;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const resort = process.argv[2];
  if (isSyncTime(resort)) process.exit(0);
  console.log(`${resort} 不在營業時段，略過即時同步。`);
  process.exit(1);
}
