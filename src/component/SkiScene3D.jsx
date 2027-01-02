import { useEffect, useRef, useState } from "react";
import { createSkiScene, LEVEL_COLORS } from "./skiScene";
import "./SkiScene3D.css";
import resorts from "../../scripts/ski3d-resorts.json";
import { formatTime } from "./formatTime";

// The colours of each resort's own map.
const LEGENDS = {
  usujiri: [["blue", "ゲレンデ（官網沒分難度）"]],
  tohma: [["blue", "ゲレンデ（官網沒分難度）"]],
  nakayama: [["blue", "ゲレンデ（官網沒分難度）"]],
  kurodake: [["easy", "初級"], ["hard", "中級"]],
  ...Object.fromEntries(Object.entries(resorts).map(([key, resort]) => [key, resort.legend])),
  greenpia: [["easy", "初級・初中級"], ["hard", "中上級"], ["expert", "上級"]],
  nanae: [["easy", "初級"], ["mid", "中級"], ["hard", "上級"]],
  canmore: [["easy", "初級・緩坡"], ["hard", "中級"], ["mid", "上級"], ["expert", "超上級"]],
  onze: [["easy", "初級・初中級"], ["hard", "中級"], ["expert", "上級"]],
  // Their map gives each run a colour of its own rather than a level.
  shokanbetsu: [],
  santa: [],
  horotachi: [["easy", "初級"], ["hard", "中級・中上級"], ["maroon", "上級"]],
  kamoidake: [["easy", "初級"], ["hard", "中級"]],
  owani: [["easy", "初級"], ["pink", "中級"], ["blue", "上級"]],
};

// A resort's hill in 3D: real terrain, snowy woods, runs coloured by level and
// the lifts. Data from scripts/build-<resort>-3d.py.
// courses: [{ name, level, length, maximum, status }].
export default function SkiScene3D({ resort, courses }) {
  const holderRef = useRef(null);
  const sceneRef = useRef(null);
  const [state, setState] = useState("loading");
  const [picked, setPicked] = useState(null);
  const [full, setFull] = useState(false);
  const [live, setLive] = useState(null);

  useEffect(() => {
    let gone = false;
    const holder = holderRef.current;
    createSkiScene(holder, {
      resort,
      onPick: setPicked,
      onLive: setLive,
      // The official steepest pitch of each run, shown on its name tag.
      slopes: Object.fromEntries(courses.map((item) => [item.name, item.maximum])),
    })
      .then((scene) => {
        if (gone) return scene.dispose();
        sceneRef.current = scene;
        setState("ready");
      })
      .catch((error) => {
        console.error(error);
        if (!gone) setState("failed");
      });
    return () => {
      gone = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // The hill is built once; the published slopes do not change under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { sceneRef.current?.highlight(picked); }, [picked, state]);
  useEffect(() => {
    sceneRef.current?.setFull(full);
    if (!full) return undefined;
    const escape = (event) => { if (event.key === "Escape") setFull(false); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", escape);
    };
  }, [full]);

  const course = courses.find((item) => item.name === picked);
  const word = live?.carries?.join("・") || "纜車";
  return (
    <div className={`ski3d${full ? " is-full" : ""}`}>
      <div className="ski3d-view" ref={holderRef} />
      {state !== "ready" && <p className="ski3d-message">{state === "failed" ? "這台裝置無法顯示 3D，請改看官方雪道圖。" : "3D 雪道載入中…"}</p>}
      {state === "ready" && (
        <>
          <div className="ski3d-tools">
            <button type="button" onClick={() => { setPicked(null); sceneRef.current.reset(); }}>回到全景</button>
            <button type="button" onClick={() => { setPicked(null); sceneRef.current.foot(); }}>山腳設施</button>
            <button type="button" onClick={() => setFull(!full)}>{full ? "✕ 關閉" : "⛶ 全螢幕"}</button>
          </div>
          <div className="ski3d-zoom">
            <button type="button" aria-label="放大" onClick={() => sceneRef.current.zoom(0.75)}>
              <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 16H25M16 7V25" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" /></svg>
            </button>
            <button type="button" aria-label="縮小" onClick={() => sceneRef.current.zoom(1 / 0.75)}>
              <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 16H25" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" /></svg>
            </button>
            <button type="button" aria-label="指南針（轉成北方朝上）" title="轉成北方朝上" onClick={() => sceneRef.current.faceNorth()}>
              <svg className="ski3d-compass" viewBox="0 0 32 32" aria-hidden="true">
                <path d="M16 3 L21 16 H11 Z" fill="#e23b3f" />
                <path d="M16 29 L11 16 H21 Z" fill="#9aabbf" />
                <text x="16" y="15" textAnchor="middle" fontSize="8" fontWeight="900" fill="#fff">N</text>
              </svg>
            </button>
          </div>
          {live && (
            <p className={`ski3d-live${live.state === "open" ? " is-open" : ""}`}>
              {live.state === "open" ? `${word} ${live.running}／${live.lifts} 運行中${live.crowd ? ` · 人流推估：${live.crowd}` : ""}`
                : live.state === "early" ? `${word} ${live.opens} 開始營運（日本時間）`
                : live.state === "over" ? `今天${word}已收班`
                : live.state === "closed" ? `${word}目前未運行`
                : live.state === "stale" ? `${word}資料未更新` : `無即時${word}資料`}
            </p>
          )}
          {course ? (
            <div className="ski3d-card">
              <div>
                <strong>{course.name}</strong>
                <small>{[course.level, course.length && `${course.length.toLocaleString()} m`, course.maximum && `最大 ${course.maximum}°`, course.status].filter(Boolean).join(" · ")}</small>
              </div>
              <button type="button" aria-label="關閉雪道資訊" onClick={() => setPicked(null)}>✕</button>
            </div>
          ) : (
            <ul className="ski3d-legend" aria-label="雪道難度">
              {LEGENDS[resort].map(([level, label]) => <li key={level} style={{ "--dot": LEVEL_COLORS[level] }}>{label}</li>)}
              {(live?.carries ?? ["纜車"]).map((name) => <li key={name} className="is-lift">{name}</li>)}
              {courses.some((course) => course.maximum) && <li className="is-slope">° 最大坡度</li>}
            </ul>
          )}
        </>
      )}
      <details className="ski3d-credit">
        <summary aria-label="資料來源">i</summary>
        <p>
          地形・空照 國土地理院 · 雪道 © OpenStreetMap
          <br />{word}依官網狀態{live?.updatedAt ? `（${formatTime(live.updatedAt)}${live.checkedAt ? `，最後檢查 ${formatTime(live.checkedAt)}` : ""} 日本時間）` : ""}；滑雪客人數依平假日與時段推估，非實際人數。
        </p>
      </details>
    </div>
  );
}
