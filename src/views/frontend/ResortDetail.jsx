import { useEffect, useRef, useState } from "react";
import { fetchResortForecast } from "../../services/weatherForecast";
import { WeatherIcon, forecastDayLabel, weatherKind, weatherLabels } from "../../component/WeatherIcon";
import { Link, useLocation, useParams } from "react-router-dom";
import HandDrawnMotif from "../../component/HandDrawnMotif";
import Trail3DMap from "../../component/Trail3DMap";
import { anyLiftNow, liftsNow } from "../../component/skiLive";
import ski3dResorts from "../../../scripts/ski3d-resorts.json";
import CartoonTrailMap from "../../component/CartoonTrailMap";
import LiftRouteMap from "../../component/LiftRouteMap";
import { zaoCourseStatuses, zaoLiftStatuses, zaoMapLayers } from "../../data/zaoLiftStatus";
import { asariLiftStatus } from "../../data/asariLiftStatus";
import { teineSnowForecast } from "../../data/teineSnowForecast";
import { snowForecasts } from "../../data/snowForecasts";
import { snowDepths } from "../../data/snowDepths";
import { teineLiftStatus } from "../../data/teineLiftStatus";
import { nanaeLiftStatus } from "../../data/nanaeLiftStatus";
import { greenpiaStatus } from "../../data/greenpiaStatus";
import { canmoreStatus } from "../../data/canmoreStatus";
import { kamuiStatus } from "../../data/kamuiStatus";
import { pippuStatus } from "../../data/pippuStatus";
import { syncChecks } from "../../data/syncChecks";
import SourceTimes from "../../component/SourceTimes";
import { resortStatus } from "../../data/resortStatus";
import { skidayCameras } from "../../data/skidayCameras";
import { owaniStatus } from "../../data/owaniStatus";
import { onzeStatus } from "../../data/onzeStatus";
import { aomoriSpringStatus } from "../../data/aomoriSpringStatus";
import { mashikeStatus } from "../../data/mashikeStatus";
import { usujiriStatus } from "../../data/usujiriStatus";
import { kurodakeStatus } from "../../data/kurodakeStatus";
import { bankeiStatus } from "../../data/bankeiStatus";
import { kokusaiLiftStatus } from "../../data/kokusaiLiftStatus";
import { moiwaLiftStatus } from "../../data/moiwaLiftStatus";
import { useAuth } from "../../context/AuthContext";
import {
  loadResortNoteCloud,
  saveResortNoteCloud,
  subscribeResortNoteCloud,
} from "../../services/firebase";
import "../../assets/pages/_resort-detail.scss";
import { snowTowns } from "../../data/snowTowns";

import FuranoCourseTable from "../../component/FuranoCourseTable";
import { mapImage } from "../../component/mapMirror";
const zaoTrailMapUrl =
  "https://zaomountainresort.com/wp-content/uploads/2025/12/ed53c4ff5e3d9f4e6125d52781bc7b50-scaled.jpg";
// The light copy to draw; the link still opens the resort's own file.
const zaoTrailMapImage = mapImage(zaoTrailMapUrl);
const zaoSarukuraWinterUrl = "http://www.zao-sarukura.co.jp/winter.html";
const zaoSarukuraGelandeUrl = "http://www.zao-sarukura.co.jp/gelande/index.html";
const zaoSarukuraCourseMapImage = `${import.meta.env.BASE_URL}assets/zao-sarukura-course-map.webp`;
const zaoLiftStatusUrl =
  "https://zaomountainresort.com/ropeway-lift-information/";
const zaoMapBase =
  "https://zaomountainresort.com/wp-content/themes/zao-spa-mobile/img/map/";
const asariLiftStatusUrl = "https://asari-ski.com/slopes/#anchor01";
const appiTrailMapUrl =
  "https://www.appi.co.jp/snow-mountain-resort/assets/img/course/course_2025-26_all.jpg?1785064646792";
const appiWeatherUrl = "https://www.appi.co.jp/snow-mountain-resort/";
const appiLiftStatusUrl =
  "https://www.appi.co.jp/snow-mountain-resort/info/";
const appiLiftStatusMapUrl =
  "https://www.appi.co.jp/snow-mountain-resort/assets/img/info/condition_back.jpg";
const kamuiCourseMapUrl =
  "https://www.kamui-skilinks.com/pdf_data/coursemap2024.pdf";
const furanoCourseMapImage = `${import.meta.env.BASE_URL}assets/furano-course-map.webp`;
const santaPresentCourseMapImage = `${import.meta.env.BASE_URL}assets/santa-present-park-course-map.webp`;
const kurodakeCourseMapImage = `${import.meta.env.BASE_URL}assets/kurodake-course-map.webp`;
const kamuiCourseMapImage =
  `${import.meta.env.BASE_URL}assets/kamui-ski-links-course-map.webp`;
const onzeCourseMapImage =
  `${import.meta.env.BASE_URL}assets/onze-course-map-ja.webp`;
const onzeGuideUrl = "https://onze.jp/course/";
const teineCourseMapUrl =
  "https://sapporo-teine.com/snow/wp-content/themes/teine-snow/files/course/course_map.pdf";
const teineCourseMapImage =
  `${import.meta.env.BASE_URL}assets/teine-course-map.webp`;
const sapporoKokusaiSlopesUrl = "https://www.sapporo-kokusai.jp/slopes/";
const sapporoKokusaiCourseMapImage =
  `${import.meta.env.BASE_URL}assets/sapporo-kokusai-course-map.webp`;
const sapporoMoiwaSkiAreaUrl = "https://sapporo-moiwa.jp/skiareainformation/#course-guide";
const hakodateNanaeCourseMapImage = `${import.meta.env.BASE_URL}assets/hakodate-nanae-course-map.webp`;
const greenpiaOnumaCourseUrl = "https://www.gp-onuma.com/ski/ski_course/";
const greenpiaOnumaCourseMapUrl =
  "https://www.gp-onuma.com/wp/wp-content/themes/gp-onuma_ver2/img/ski/map_26.pdf";
const greenpiaOnumaCourseMapImage = `${import.meta.env.BASE_URL}assets/greenpia-onuma-course-map.webp`;
// Weathernews ski live cameras (https://weathernews.jp/ski/camera/) for resorts on the map:
// camera id and the Weathernews spot page.
const liveCameras = {
  // No live camera at Nanae (none on the official site or Weathernews): show the official morning photo.
  ...(nanaeLiftStatus.photo && {
    "Hakodate Nanae Snow Park": {
      photo: nanaeLiftStatus.photo,
      source: "函館七飯官網「本日の営業」（每天早上更新一張，非即時）",
      sourceUrl: nanaeLiftStatus.sourceUrl,
    },
  }),
  "グリーンピア大沼スキー場": { id: "7CDDE907A6B7", spot: 31613 },
  "Niseko Moiwa": { id: "7CDDE907C613", spot: 31611 },
  "Niseko Hanazono": { id: "7CDDE907C37C", spot: 31618 },
  "Niseko Village": { id: "7CDDE907C381", spot: 31604 },
  "札幌藻岩山滑雪場": { id: "7CDDE9085EE6", spot: 31406 },
  "幌立滑雪場": { id: "7CDDE907C5A1", spot: 31302 },
  "暑寒別岳滑雪場": { id: "7CDDE907C5BF", spot: 31303 },
  "安比高原滑雪場": { id: "7CDDE907C6DE", spot: 33301 },
  "八幡平度假村 Panorama 滑雪場": { id: "7CDDE907C38E", spot: 33311 },
  "關溫泉滑雪場": { id: "7CDDE907C4E8", spot: 35437 },
  // Official YouTube live streams shown on the Kurodake Ropeway site.
  "大雪山層雲峽黑岳滑雪場": {
    youtube: [
      { id: "AZtMZlAMnKY", label: "黑岳山頂方向" },
      { id: "4CudTiikBCQ", label: "層雲峽溫泉街方向" },
    ],
    source: "黒岳ロープウェイ官網 黒岳ライブカメラ",
    sourceUrl: "https://www.rinyu.co.jp/kurodake/",
  },
  // Official summit camera: the image endpoint the Kamui "today" page itself shows.
  "Kamui Ski Links": {
    image: "https://www.kamui-skilinks.com/api/live-camera/",
    source: "カムイスキーリンクス 本日のゲレンデ（山頂ライブカメラ）",
    sourceUrl: "https://www.kamui-skilinks.com/today/",
  },
  // Official snow camera (skiday.app embed, the same player canmore-ski.jp shows).
  "Canmore Ski Village": {
    embed: "https://skiday.app/ZV1tWz1WlToGZxO8f0sW/869223047442502/embed",
    aspect: "4 / 3",
    source: "TAISETSU HOKKAIDO ACTIVITY CENTER（キャンモア官網積雪ライブカメラ）",
    sourceUrl: "https://www.canmore-ski.jp/",
  },
  // Official snow camera (skiday.app embed, the one pippu.ski shows under 「いまの比布スキー場」).
  "比布滑雪場": {
    embed: "https://skiday.app/cOU7ccAJCWObMQD7EUHQ/qEjydhpmHkCaDq8gTRLW/embed",
    aspect: "16 / 9",
    source: "ぴっぷスキー場官網（Skiday ライブカメラ）",
    sourceUrl: "https://pippu.ski/",
  },
  // Webcam at the ropeway's Sugatami station; one current JPEG (time stamped on it), as asahidake.hokkaido.jp shows.
  "旭岳 Ropeway 滑雪路線": {
    image: "https://webcam.wakasagroup.com/asahidake_webcam_now.jpg",
    source: "大雪山旭岳ロープウェイ官網（姿見駅ライブカメラ）",
    sourceUrl: "https://asahidake.hokkaido.jp/ja/",
  },
  // Official webcam on owani-ski.com/webcam: one JPEG the site refreshes every 5 s (time stamped on it).
  "大鰐溫泉滑雪場": {
    image: "https://camesan09.from.tv/omb1041/secure/data-live/live.jpg",
    source: "大鰐温泉スキー場官網（ライブカメラ）",
    sourceUrl: "https://www.owani-ski.com/webcam/",
  },
  // The Prince Hotels camera can't be embedded (bot-protected page), so it links out.
  "富良野滑雪場": { link: "https://www.princehotels.co.jp/ski/furano/livecamera/", source: "官方即時影像" },
};
const LIVE_CAM_MAX_LOOKBACK_MIN = 30;

const LIVE_CAM_MODES = {
  "10min": { label: "10 分鐘", count: 10, stepMin: 1 },
  "24hour": { label: "24 小時", count: 144, stepMin: 10 },
};

// Weathernews keeps one frame per minute named by Japan time (YYYYMMDDHHmm00.webp).
function liveCamFrameAt(camId, ms) {
  const jst = new Date(ms + 9 * 3600000);
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${jst.getUTCFullYear()}${pad(jst.getUTCMonth() + 1)}${pad(jst.getUTCDate())}${pad(jst.getUTCHours())}${pad(jst.getUTCMinutes())}00`;
  return {
    url: `https://gvs.weathernews.jp/livecam/${camId}/640/${stamp}.webp`,
    label: `${jst.getUTCMonth() + 1}/${jst.getUTCDate()} ${pad(jst.getUTCHours())}:${pad(jst.getUTCMinutes())}`,
  };
}

// How wide a title is, in ems, so CSS can shrink it to fit on one line
// (titles use letter-spacing -.04em; a little slack keeps the last glyph in).
function titleEm(text) {
  let width = 0;
  for (const char of text) {
    if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/u.test(char)) width += 0.96;
    else if (char === " ") width += 0.24;
    else if (/[A-Z]/.test(char)) width += 0.68;
    else if (/[a-z0-9]/.test(char)) width += 0.54;
    else width += 0.4;
  }
  return Math.max(width * 1.04, 1).toFixed(2);
}

function LiveCameraLink({ url, source }) {
  return (
    <section className="live-camera" aria-labelledby="live-camera-link-title">
      <div className="live-camera-heading">
        <h3 id="live-camera-link-title"><span className="live-camera-dot" aria-hidden="true" />即時影像</h3>
      </div>
      <a className="live-camera-frame live-camera-link" href={url} target="_blank" rel="noreferrer">
        <span className="live-camera-empty">開啟{source} ↗</span>
      </a>
    </section>
  );
}

// skiday.app 的嵌入播放器：在 540px 寬時，影像固定在 (15, 39.8) 、510×367.2。
// 用固定寬度載入再等比例縮放，只露出影像本身（不顯示上方資訊列和下方播放拉條）。
const EMBED_IMAGE = { viewport: 540, left: 15, top: 39.8, width: 510, height: 367.2 };

function LiveCameraYouTube({ resort, streams, source, sourceUrl }) {
  const [active, setActive] = useState(0);
  const stream = streams[active];
  return (
    <section className="live-camera" aria-labelledby="live-camera-youtube-title">
      <div className="live-camera-heading">
        <h3 id="live-camera-youtube-title"><span className="live-camera-dot" aria-hidden="true" />即時影像</h3>
      </div>
      <div className="live-camera-frame live-camera-youtube">
        <iframe
          key={stream.id}
          src={`https://www.youtube.com/embed/${stream.id}?autoplay=1&mute=1&controls=0&playsinline=1`}
          title={`${resort}即時影像 ${stream.label}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
        <details className="weather-source">
          <summary aria-label="影像來源">i</summary>
          <p>影像來源：<a href={sourceUrl} target="_blank" rel="noreferrer">{source} ↗</a></p>
        </details>
      </div>
      {streams.length > 1 && (
        <div className="live-camera-controls">
          <div className="live-camera-modes" role="group" aria-label="攝影機">
            {streams.map((item, index) => (
              <button type="button" key={item.id} aria-pressed={index === active} onClick={() => setActive(index)}>{item.label}</button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function LiveCameraEmbed({ resort, url, source, sourceUrl }) {
  const frameRef = useRef(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / EMBED_IMAGE.width));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="live-camera" aria-labelledby="live-camera-embed-title">
      <div className="live-camera-heading">
        <h3 id="live-camera-embed-title"><span className="live-camera-dot" aria-hidden="true" />即時影像</h3>
      </div>
      <div className="live-camera-frame live-camera-embed" ref={frameRef} style={{ aspectRatio: `${EMBED_IMAGE.width} / ${EMBED_IMAGE.height}` }}>
        <iframe
          src={url}
          title={`${resort}即時影像`}
          scrolling="no"
          loading="lazy"
          style={{
            width: EMBED_IMAGE.viewport,
            height: EMBED_IMAGE.top + EMBED_IMAGE.height,
            transform: `translate(${-EMBED_IMAGE.left * scale}px, ${-EMBED_IMAGE.top * scale}px) scale(${scale})`,
          }}
        />
        <details className="weather-source">
          <summary aria-label="影像來源">i</summary>
          <p>影像來源：<a href={sourceUrl} target="_blank" rel="noreferrer">{source} ↗</a></p>
        </details>
      </div>
    </section>
  );
}

// Skiday camera frames synced by scripts/sync-skiday-cameras.mjs (the embed player hides each frame's time).
const skidayFrameLabel = (seconds) => {
  const jst = new Date((seconds + 9 * 3600) * 1000);
  const pad = (value) => String(value).padStart(2, "0");
  return `${jst.getUTCMonth() + 1}/${jst.getUTCDate()} ${pad(jst.getUTCHours())}:${pad(jst.getUTCMinutes())}`;
};

function LiveCameraSkiday({ resort, frames, aspect, source, sourceUrl }) {
  // null follows the newest frame; a number is a frame the viewer picked or is playing.
  const [pickedIndex, setIndex] = useState(null);
  const [playing, setPlaying] = useState(false);
  const index = pickedIndex === null ? frames.length - 1 : Math.min(pickedIndex, frames.length - 1);
  const frame = frames[index];

  useEffect(() => {
    if (!playing) return undefined;
    frames.forEach((item) => { new Image().src = item.url; });
    return undefined;
  }, [playing, frames]);

  // Same pace as the Weathernews player: 0.3 s per frame, then rest 3 s on the newest one.
  useEffect(() => {
    if (!playing || frames.length < 2) return undefined;
    const last = frames.length - 1;
    const timer = setTimeout(() => setIndex((index + 1) % frames.length), index === last ? 3000 : 300);
    return () => clearTimeout(timer);
  }, [playing, index, frames.length]);

  const togglePlaying = () => {
    if (!playing && index === frames.length - 1) setIndex(0);
    else setIndex(index);
    setPlaying(!playing);
  };

  return (
    <section className="live-camera" aria-labelledby="live-camera-skiday-title">
      <div className="live-camera-heading">
        <h3 id="live-camera-skiday-title"><span className="live-camera-dot" aria-hidden="true" />即時影像</h3>
        <small>{frame && `日本時間 ${skidayFrameLabel(frame.time)}`}</small>
      </div>
      <div className="live-camera-frame" style={{ aspectRatio: aspect }}>
        {frame ? (
          <button type="button" onClick={togglePlaying} aria-label={playing ? "暫停播放" : "播放影像"}>
            <img src={frame.url} alt={`${resort}即時影像 ${skidayFrameLabel(frame.time)}`} />
            {!playing && <span className="live-camera-play" aria-hidden="true">▶</span>}
          </button>
        ) : (
          <span className="live-camera-empty">攝影機目前離線，暫無最新影像</span>
        )}
        <details className="weather-source">
          <summary aria-label="影像來源">i</summary>
          <p>影像來源：<a href={sourceUrl} target="_blank" rel="noreferrer">{source} ↗</a></p>
        </details>
      </div>
      {frames.length > 1 && (
        <div className="live-camera-controls">
          <button type="button" className="live-camera-toggle" onClick={togglePlaying} aria-label={playing ? "暫停" : "播放"}>
            {playing ? "❚❚" : "▶"}
          </button>
          <input
            type="range"
            min="0"
            max={frames.length - 1}
            value={index}
            onChange={(event) => { setPlaying(false); setIndex(Number(event.target.value)); }}
            aria-label="選擇影像時間"
          />
        </div>
      )}
    </section>
  );
}

// A camera that only publishes its newest picture: reload it every minute.
function LiveCameraImage({ resort, url, source, sourceUrl }) {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setMinute(Math.floor(Date.now() / 60000)), 60000);
    return () => clearInterval(timer);
  }, []);

  return (
    <section className="live-camera" aria-labelledby="live-camera-image-title">
      <div className="live-camera-heading">
        <h3 id="live-camera-image-title">{!failed && <span className="live-camera-dot" aria-hidden="true" />}即時影像</h3>
      </div>
      <div className="live-camera-frame live-camera-still">
        {failed ? (
          <span className="live-camera-empty">攝影機目前離線，暫無最新影像</span>
        ) : (
          <a href={url} target="_blank" rel="noreferrer">
            <img src={`${url}?t=${minute}`} alt={`${resort}即時影像`} onError={() => setFailed(true)} />
          </a>
        )}
        <details className="weather-source">
          <summary aria-label="影像來源">i</summary>
          <p>影像來源：<a href={sourceUrl} target="_blank" rel="noreferrer">{source} ↗</a></p>
        </details>
      </div>
    </section>
  );
}

// The resort has no camera; its official page posts one photo of the slopes each morning.
function DailyPhoto({ resort, photo, source, sourceUrl }) {
  const [failed, setFailed] = useState(false);
  return (
    <section className="live-camera" aria-labelledby="daily-photo-title">
      <div className="live-camera-heading">
        <h3 id="daily-photo-title">今日實景</h3>
        <small>{photo.takenAt ? `日本時間 ${photo.takenAt}` : ""}</small>
      </div>
      <div className="live-camera-frame live-camera-still">
        {failed ? (
          <span className="live-camera-empty">照片暫時無法載入</span>
        ) : (
          <a href={photo.url} target="_blank" rel="noreferrer">
            <img src={photo.url} alt={`${resort}今日實景照`} onError={() => setFailed(true)} />
          </a>
        )}
        <details className="weather-source">
          <summary aria-label="影像來源">i</summary>
          <p>影像來源：<a href={sourceUrl} target="_blank" rel="noreferrer">{source} ↗</a></p>
        </details>
      </div>
    </section>
  );
}

function LiveCamera({ resort, camId, spot }) {
  const pageUrl = `https://weathernews.jp/ski/spot/${spot}/`;
  const [latest, setLatest] = useState(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState("10min");
  // null follows the newest frame; a number is a frame the viewer picked or is playing.
  const [pickedIndex, setIndex] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(() => new Set());

  // Find the newest frame, then look again every minute.
  useEffect(() => {
    let cancelled = false;
    let probe = null;
    const findLatest = (minutesAgo = 0) => {
      if (cancelled) return;
      if (minutesAgo > LIVE_CAM_MAX_LOOKBACK_MIN) {
        setFailed(true);
        return;
      }
      const ms = Math.floor(Date.now() / 60000) * 60000 - minutesAgo * 60000;
      probe = new Image();
      probe.onload = () => {
        if (cancelled) return;
        setLatest(ms);
        setFailed(false);
      };
      probe.onerror = () => findLatest(minutesAgo + 1);
      probe.src = liveCamFrameAt(camId, ms).url;
    };
    findLatest();
    const timer = setInterval(() => findLatest(), 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      if (probe) probe.onload = probe.onerror = null;
    };
  }, [camId]);

  const { count, stepMin } = LIVE_CAM_MODES[mode];
  const frames = latest === null
    ? []
    : Array.from({ length: count }, (_, i) => liveCamFrameAt(camId, latest - (count - 1 - i) * stepMin * 60000));
  const frameKey = frames.map((frame) => frame.url).join();
  const index = pickedIndex === null ? frames.length - 1 : Math.min(pickedIndex, frames.length - 1);

  // Preload the loop so playback runs smoothly; frames that are missing get skipped.
  useEffect(() => {
    const images = frames.map((frame) => {
      const image = new Image();
      image.onerror = () => setBroken((prev) => new Set(prev).add(frame.url));
      image.src = frame.url;
      return image;
    });
    return () => images.forEach((image) => { image.onerror = null; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey]);

  // Like Weathernews: 0.3 s per frame, then rest 3 s on the newest one.
  useEffect(() => {
    if (!playing || frames.length < 2) return undefined;
    const last = frames.length - 1;
    const timer = setTimeout(() => {
      let next = index;
      for (let step = 0; step < frames.length; step += 1) {
        next = (next + 1) % frames.length;
        if (!broken.has(frames[next].url)) break;
      }
      setIndex(next);
    }, index === last ? 3000 : 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, index, frameKey, broken]);

  const changeMode = (next) => {
    if (next === mode) return;
    setPlaying(false);
    setIndex(null);
    setMode(next);
  };

  const frame = frames[index];
  const togglePlaying = () => {
    if (!playing && index === frames.length - 1) setIndex(0);
    else setIndex(index);
    setPlaying(!playing);
  };

  return (
    <section className="live-camera" aria-labelledby="live-camera-title">
      <div className="live-camera-heading">
        <h3 id="live-camera-title">{!failed && <span className="live-camera-dot" aria-hidden="true" />}即時影像</h3>
        <small>{frame ? `日本時間 ${frame.label}` : failed ? "" : "載入中…"}</small>
      </div>
      <div className="live-camera-frame">
        {frame ? (
          <button type="button" onClick={togglePlaying} aria-label={playing ? "暫停播放" : "播放影像"}>
            <img src={frame.url} alt={`${resort}即時影像 ${frame.label}`} />
            {!playing && <span className="live-camera-play" aria-hidden="true">▶</span>}
          </button>
        ) : (
          <span className="live-camera-empty">{failed ? "攝影機目前離線，暫無最新影像" : "載入即時影像中…"}</span>
        )}
        <details className="weather-source">
          <summary aria-label="影像來源">i</summary>
          <p>
            影像來源：<a href={pageUrl} target="_blank" rel="noreferrer">Weathernews 滑雪場 Live Camera ↗</a>
          </p>
        </details>
      </div>
      {frame && (
        <div className="live-camera-controls">
          <button type="button" className="live-camera-toggle" onClick={togglePlaying} aria-label={playing ? "暫停" : "播放"}>
            {playing ? "❚❚" : "▶"}
          </button>
          <input
            type="range"
            min="0"
            max={frames.length - 1}
            value={index}
            onChange={(event) => { setPlaying(false); setIndex(Number(event.target.value)); }}
            aria-label="選擇影像時間"
          />
          <div className="live-camera-modes" role="group" aria-label="播放範圍">
            {Object.entries(LIVE_CAM_MODES).map(([key, option]) => (
              <button type="button" key={key} aria-pressed={mode === key} onClick={() => changeMode(key)}>{option.label}</button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// 取自キャンモア官網ゲレンデガイド（https://www.canmore-ski.jp/guide/）。
const canmoreGuideUrl = "https://www.canmore-ski.jp/guide/";
const canmoreCourseMapImage = `${import.meta.env.BASE_URL}assets/canmore-course-map.webp`;
const canmoreCourses = [
  { id: 1, name: "ラビットコース", level: "初級", length: 700, average: 8, maximum: 12 },
  { id: 2, name: "メイプルコース", level: "中級", length: 1280, average: 10, maximum: 15 },
  { id: 3, name: "ロッキーコース", level: "中級", length: 1570, average: 9, maximum: 18 },
  { id: 4, name: "カリブーコース", level: "中級・未壓雪", length: 280, average: 16, maximum: 18 },
  { id: 5, name: "マーモットコース", level: "中級", length: 1200, average: 12, maximum: 17 },
  { id: 6, name: "バッファローコース", level: "中級・未壓雪", length: 310, average: 13, maximum: 17 },
  { id: 7, name: "キャニオンコース", level: "上級・未壓雪", length: 240, average: 16, maximum: 29 },
  { id: 8, name: "デスバレーコース", level: "超上級・未壓雪", length: 103, average: 27.5, maximum: 31 },
];
// 取自かもい岳国際スキー場官網（https://www.kamoidake.co.jp）的東ゲレンデ MAP 與コース說明。
const kamoidakeUrl = "https://www.kamoidake.co.jp";
const kamoidakeCourseMapImage = `${import.meta.env.BASE_URL}assets/kamoidake-east-course-map.webp`;
const kamoidakeCourses = [
  { id: "①", name: "バンビコース", level: "初級", length: "600 m", slope: "12–18°" },
  { id: "②", name: "第1ゲレンデ", level: "中級", length: "1,400 m", slope: "最大 27°" },
  { id: "③", name: "大会コース", level: "中級", length: "1,200 m", slope: "17–29°" },
  { id: "④", name: "トレーニングバーン", level: "中級", length: "—", slope: "—" },
  { id: "⑤", name: "第２ゲレンデ", level: "初級・中級", length: "—", slope: "—" },
];
// 取自函館市官網（https://www.city.hakodate.hokkaido.jp/docs/2014032700560/）與指定管理者
// 株式会社セントラルの臼尻スキー場頁（https://minamikayabe-sks.com/usujiriskiarea）。
// 官方沒有雪道圖，以官網ゲレンデ照片代替；免費開放，只有 2 條ロープ塔（拖繩）。
const usujiriUrl = "https://minamikayabe-sks.com/usujiriskiarea";
const usujiriCityUrl = "https://www.city.hakodate.hokkaido.jp/docs/2014032700560/";
const usujiriGelandeImage = `${import.meta.env.BASE_URL}assets/usujiri-gelande.jpg`;
const usujiriTows = [
  { id: "1", name: "第 1 拖繩", level: "第 1 ゲレンデ · 單板只能用這條", length: "170 m", area: "13,000 m²" },
  { id: "2", name: "第 2 拖繩", level: "第 2 ゲレンデ · 僅限雙板", length: "206 m", area: "12,000 m²" },
];
// The slopes of the 3D view, from the aerial photo: the operator grades neither.
const usujiriRuns = [{ name: "第 1 ゲレンデ" }, { name: "第 2 ゲレンデ" }];
// 町營中山 has no trail map: its one course.
const nakayamaRuns = [{ name: "中山ゲレンデ" }];
// 当麻山 has no trail map: its one slope.
// Its length and steepest pitch are from the ski area map the user sent.
const tohmaRuns = [{ name: "當麻山ゲレンデ", length: 240, maximum: 17 }];
const usujiriFacts = [
  ["費用", "免費（ロープ塔不收費）"],
  ["開放時段", "拖繩 13:00–16:00、夜滑 18:00–21:00；週日與假日另有 9:00–12:00（其餘時段整理雪道）"],
  ["雪季", "12 月第 4 個週六至 3 月第 3 個週日；雪少，例年 1 月中旬以後才開放"],
  ["設施", "休息小屋（沒有販賣機，請自備飲料）、夜滑照明 6 座、停車場 40 台"],
  ["交通", "函館市臼尻町 593-1；函館站開車約 1 小時 10 分，或搭函館巴士到「臼尻小学校下」再走 20 分（約 2 小時）"],
];
// 取自當麻町官網 当麻山スキー場（https://www.town.tohma.hokkaido.jp/all-about/03/01/1763）。
// 官網只有固定的設施資訊，沒有當天的運行狀況，所以狀態一律請洽官方。
const tohmaLiftInfo = {
  sourceUrl: "https://www.town.tohma.hokkaido.jp/all-about/03/01/1763",
  lifts: [{ id: 1, name: "繩索纜車（Rope lift）", officialName: "ロープリフト", note: "免費", status: "請洽官方" }],
};
const tohmaFacts = [
  ["費用", "免費"],
  ["營業時間", "10:00–16:00"],
  ["雪道", "1 條，全長 240 m，最大坡度 17°"],
  ["雪季", "12 月下旬至 3 月上旬"],
  ["設施", "休息小屋（免費 Wi-Fi）、AED、雪橇（bobsleigh）專用道，舉辦活動時可能無法使用"],
  ["地址", "北海道上川郡当麻町市街6区"],
];
// 取自増毛町官網 暑寒別岳スキー場（https://www.town.mashike.hokkaido.jp/tourism/place/ski/index.html）的コース案内図。
const shokanbetsuGuideUrl = "https://www.town.mashike.hokkaido.jp/tourism/place/ski/index.html";
const shokanbetsuCourseMapImage = `${import.meta.env.BASE_URL}assets/mashike-shokanbetsu-course-map.gif`;
const shokanbetsuCourses = [
  { id: 1, name: "シーガルコース", length: 1000, maximum: 24 },
  { id: 2, name: "ジャイアントコース", length: 1400, maximum: 28 },
  { id: 3, name: "ダイナミックコース", length: 1200, maximum: 30 },
  { id: 4, name: "チャレンジコース", length: 1100, maximum: 30 },
  { id: 5, name: "スノーボードコース", length: 480, maximum: 20 },
  { id: 6, name: "連絡コース", length: 700, maximum: 25 },
];
// 取自大鰐温泉スキー場官網ゲレンデ情報（https://www.owani-ski.com/slope/），雪道圖為官網 2026–27 ゲレンデマップ PDF。
const owaniGuideUrl = "https://www.owani-ski.com/slope/";
const owaniMapPdfUrl = "https://www.owani-ski.com/wp-content/uploads/2026/12/map2027.pdf";
const owaniCourseMapImage = `${import.meta.env.BASE_URL}assets/owani-course-map.webp`;
const onzeCourses = [
  { id: 1, name: "ディアコース", level: "初・中級", length: "200 m", average: "11°", maximum: "15°" },
  { id: 2, name: "パノラマコース", level: "初・中級", length: "500 m", average: "15°", maximum: "24°" },
  { id: 3, name: "フォレストコース", level: "初・中級", length: "150 m", average: "15°", maximum: "20°" },
  { id: 4, name: "ファミリーコース", level: "初級", length: "500 m", average: "9°", maximum: "10°" },
  { id: 5, name: "ツインズコース", level: "中級", length: "300 m", average: "18°", maximum: "20°" },
  { id: 6, name: "サンシャインコース", level: "初・中級", length: "500 m", average: "15°", maximum: "24°" },
  { id: 7, name: "オウルコース", level: "中級", length: "140 m", average: "9°", maximum: "10°" },
  { id: 8, name: "ダウンヒルコース", level: "上級", length: "700 m", average: "18°", maximum: "30°" },
  { id: 9, name: "ダイビングコース", level: "上級・未壓雪蘑菇", length: "300 m", average: "28°", maximum: "30°" },
  { id: 10, name: "初心者エリア EZ6", level: "初級", length: "60 m", average: "6°", maximum: "6°" },
];

const aomoriSpringGuideUrl = "https://aomorispring.com/ja/ski/mountain";
const aomoriSpringMapPdfUrl = "https://d3tm25asqtyj7x.cloudfront.net/ski/2612%E3%83%9E%E3%83%83%E3%83%97_%E6%97%A5%E6%9C%AC%E8%AA%9E.pdf";
const aomoriSpringCourseMapImage = `${import.meta.env.BASE_URL}assets/aomori-spring-course-map.webp`;
const aomoriSpringCourses = [
  { id: 1, name: "パノラマコース", level: "初級", length: "1,300 m", average: "11°", maximum: "15°" },
  { id: 2, name: "メインライン－スカイライン", level: "初級", length: "3,400 m", average: "10°", maximum: "18°" },
  { id: 3, name: "サンシャイン", level: "初級", length: "2,000 m", average: "11°", maximum: "17°" },
  { id: 4, name: "ファミリー", level: "初級", length: "1,100 m", average: "10°", maximum: "12°" },
  { id: 5, name: "リンク", level: "初級", length: "1,100 m", average: "10°", maximum: "14°" },
  { id: 6, name: "スレンダーライン", level: "初級", length: "1,500 m", average: "10°", maximum: "12°" },
  { id: 7, name: "ツイスターコネクター", level: "初級", length: "750 m", average: "5°", maximum: "10°" },
  { id: 8, name: "ファミリーコネクター", level: "初級", length: "750 m", average: "5°", maximum: "10°" },
  { id: 9, name: "アスペン", level: "中級", length: "1,100 m", average: "12°", maximum: "22°" },
  { id: 10, name: "アスペン連絡コース", level: "中級", length: "1,800 m", average: "12°", maximum: "22°" },
  { id: 11, name: "パラダイス", level: "中級", length: "1,800 m", average: "11°", maximum: "24°" },
  { id: 12, name: "アッパーウェーブ・ロウワーウェーブ", level: "中級", length: "1,000 m", average: "11°", maximum: "20°" },
  { id: 13, name: "ツイスター", level: "上級", length: "700 m", average: "14°", maximum: "26°" },
  { id: 14, name: "ダイアモンド", level: "上級・未壓雪", length: "700 m", average: "18°", maximum: "29°" },
  { id: 15, name: "コルクスクリュー", level: "上級・未壓雪", length: "700 m", average: "13°", maximum: "30°" },
];

const owaniCourses = [
  { id: 1, name: "ラビットコース", level: "初中級", length: 700, average: 14, maximum: 20 },
  { id: 2, name: "雨池国際コース", level: "中高級", length: 2100, average: 17, maximum: 28 },
  { id: 3, name: "滝の沢ゲレンデ", level: "高級・深雪", length: 350, average: 25, maximum: 28 },
  { id: 4, name: "神沢バーン", level: "超高級", length: 700, average: 20, maximum: 34 },
  { id: 5, name: "前平バーン", level: "超高級", length: 900, average: 15, maximum: 30 },
  { id: 6, name: "大谷バーン", level: "初級", length: 200, average: 13, maximum: 20 },
  { id: 7, name: "ファミリーゲレンデ", level: "初級", length: 400, average: 10, maximum: 15 },
  { id: 8, name: "パラダイスゲレンデ", level: "初級", length: 530, average: 12, maximum: 20 },
  { id: 9, name: "雨池パノラマコース", level: "初級", length: 4200, average: 8, maximum: 12 },
];
// 取自幌加内・ほろたちスキー場官網ゲレンデ案内（https://www.horotachi-horokanai.com/slopesandcourses）。
const horotachiGuideUrl = "https://www.horotachi-horokanai.com/slopesandcourses";
const horotachiCourseMapImage = `${import.meta.env.BASE_URL}assets/horotachi-course-map.jpg`;
const horotachiCourses = [
  { id: 1, name: "しらかばコース", level: "中高級・未壓雪", length: 720, average: 17, maximum: 26 },
  { id: 2, name: "ほろたちコース", level: "高級・未壓雪", length: 700, average: 25, maximum: 44 },
  { id: 3, name: "からまつコース", level: "中級・壓雪", length: 800, average: 15, maximum: 26 },
  { id: 4, name: "林間コース", level: "初級・壓雪", length: 1100, average: 10, maximum: 18 },
];
// As the resort's 2026-27 trail map prints them. Names and slopes feed the 3D view.
const hakodateNanaeCourses = [
  { name: "小沼コース", level: "初級", length: 1000, maximum: 11, average: 6 },
  { name: "ファミリーコース", level: "初級", length: 2000, maximum: 15, average: 10 },
  { name: "大沼コース", level: "初級", length: 1000, maximum: 11, average: 6 },
  { name: "からまつコース", level: "初級", length: 2000, maximum: 10, average: 8 },
  { name: "しらかばコース", level: "初級", length: 2000, maximum: 18, average: 12 },
  { name: "チャンピオンコース", level: "中級", length: 800, maximum: 29, average: 16 },
  { name: "チャレンジコース", level: "中級", length: 2000, maximum: 26, average: 12 },
  { name: "とどまつコース", level: "上級", length: 1000, maximum: 24, average: 11 },
];
const hakodateNanaeCourseTables = [[
  "函館七飯滑雪場",
  hakodateNanaeCourses.map(({ name, level, length, maximum, average }, index) => [`${"ABCDEFGH"[index]} ${name.replace("コース", "")}`, level, length, maximum, average]),
]];
// The 3D tags' colours.
const hakodateNanaeLevelColors = { 初級: "#1f9d55", 中級: "#9b3f98", 上級: "#e03c3c" };
// As Santa Present Park's own map prints them.
const santaCourses = [
  { name: "登山道コース", level: "中級", length: 1000, maximum: 12 },
  { name: "スノパラコース", level: "中級", length: 600, maximum: 20 },
  { name: "ブラッキーコース", level: "中級", length: 900, maximum: 13 },
  { name: "センターコース", level: "初級", length: 350, maximum: 8 },
  { name: "グリーンコース", level: "上級", length: 700, maximum: 13 },
  { name: "スラロームバーン", level: "上級", length: 800, maximum: 13 },
];
const kurodakeCourses = [
  { name: "スラローム", level: "中級", maximum: null },
  { name: "リフト下", level: "初級", maximum: null },
  { name: "林間", level: "初級", maximum: null },
  { name: "雪庇", level: "初級", maximum: null },
];
// A map kept in public/assets, or one on the resort's own site.
const assetUrl = (path) => (path.startsWith("http") ? path : `${import.meta.env.BASE_URL}${path}`);
// Course names, levels and published steepest pitches for the 3D views.
const ski3dCourses = (key) => {
  const { runs, legend, max = {} } = ski3dResorts[key];
  const levels = Object.fromEntries(legend);
  return [...new Map(Object.values(runs)).entries()].map(([name, level]) => ({ name, level: levels[level], maximum: max[name] ?? null }));
};
// 八甲田：照八甲田ロープウェー（https://hakkoda-ropeway.jp/ski/）與八甲田国際スキー場
// （http://www.hakkouda-p.com/cn21/pg110.html）的コース案內。
const hakkodaCourseGroups = [
  { title: "八甲田ロープウェー滑雪場（非壓雪，中級～上級）", courses: [
    { name: "ダイレクトコース", facts: [["全長", "3.5 km"], ["平均坡度", "11°"], ["最大坡度", "30°"]] },
    { name: "フォレストコース", facts: [["全長", "5.0 km"], ["平均坡度", "8°"], ["最大坡度", "30°"]] },
  ] },
  { title: "隔壁的八甲田国際スキー場（有壓雪）", courses: [
    { name: "寒水沢コース", facts: [["全長", "1,100 m"], ["最大坡度", "23°"]] },
    { name: "ふりこ坂コース", facts: [["全長", "700 m"], ["最大坡度", "27°"]] },
    { name: "スラロームコース", facts: [["全長", "700 m"], ["最大坡度", "30°"]] },
  ] },
  { title: "山岳滑雪路線（ツアールート，管理區域外）", courses: [
    ["宮様ルート", "3 月上旬", "5.0 km", 5, 30], ["中央ルート", "3 月上旬", "4.0 km", 6, 25],
    ["城ヶ倉ルート", "3 月上旬", "4.0 km", 8, 20], ["銅像ルート", "4 月上旬", "3.6 km", 10, 25],
    ["八甲田温泉ルート", "4 月上旬", "5.3 km", 8, 20], ["箒場岱ルート", "4 月上旬", "6.3 km", 7, 25],
  ].map(([name, opens, length, average, maximum]) => ({ name, level: `例年 ${opens}開放`, facts: [["全長", length], ["平均坡度", `${average}°`], ["最大坡度", `${maximum}°`]] })) },
];
const asariCourseMapImage = `${import.meta.env.BASE_URL}assets/asari-course-map.webp`;
const bankeiCourseMapImage = `${import.meta.env.BASE_URL}assets/bankei-course-map.webp`;
// The status feed spells one name differently, so match on the official name.
const greenpiaStatusId = (name) =>
  greenpiaStatus.courses.find((item) => name.startsWith(item.officialName.slice(0, 3)))?.id;
const greenpiaOnumaCourses = [
  { id: 1, name: "ファミリーロード", level: "初級〜中級", length: 1200, maximum: 14 },
  { id: 2, name: "ミルキーウェイ", level: "初級〜中級", length: 800, maximum: 17 },
  { id: 3, name: "パノラマコース", level: "初級〜中級", length: 800, maximum: 22 },
  { id: 4, name: "スカイウェイ", level: "中級〜上級", length: 400, maximum: 30 },
  { id: 5, name: "ロマンスコース", level: "初級", length: 550, maximum: 17 },
  { id: 6, name: "コスミックコース", level: "中級〜上級", length: 560, maximum: 24 },
  { id: 7, name: "超上級者コース", level: "上級", length: 200, maximum: 26 },
];
const sapporoMoiwaCourseGuide = [
  { id: 1, name: "うさぎ平コース", level: "高級", length: 840, average: 15, maximum: 35 },
  { id: 2, name: "ダイナミックコース", level: "高級／中級", length: 290, average: 22, maximum: 37 },
  { id: 3, name: "クリスタルコース", level: "中級", length: 470, average: 16, maximum: 28 },
  { id: 4, name: "パノラマコース", level: "中級", length: 800, average: 12, maximum: 24 },
  { id: 5, name: "ファミリーゲレンデ", level: "初級", length: 400, average: 10, maximum: 13 },
  { id: 6, name: "フレンドリーゲレンデ", level: "初級", length: 300, average: 9, maximum: 12 },
  { id: 7, name: "連絡路コース", level: "初級", length: 980, average: 7, maximum: 13 },
  { id: 8, name: "観光道路コース", level: "初級", length: 2620, average: 5, maximum: 7 },
  { id: 9, name: "からまつコース", level: "高級／中級", length: 800, average: 15, maximum: 38 },
  { id: 10, name: "林間コース", level: "中級", length: 516, average: 13, maximum: 18 },
  { id: 11, name: "Fun×Fun SQUARE", level: "初學者", length: null, average: null, maximum: null },
];
const zaoSarukuraCourses = [
  { id: "A", name: "Aコース", level: "初級", length: 320, average: 15, maximum: null },
  { id: "C", name: "中央ゲレンデ", level: "初・中級", length: 320, average: 15, maximum: null },
  { id: "S", name: "鈴が沢コース", level: "初・中級", length: 700, average: 15, maximum: null },
  { id: "F", name: "振り子沢コース", level: "中級", length: 660, average: 15, maximum: null },
  { id: "K", name: "かもしかコース", level: "上級", length: 150, average: 5, maximum: null },
  { id: "CH", name: "チャンピオンコース", level: "上級", length: 500, average: 25, maximum: 37 },
];
const appiLiftStatuses = [
  { name: "安比 Gondola", officialName: "安比ゴンドラ", status: "營運中", hours: "8:00–15:00", isOpen: true },
  { name: "Central Quad", officialName: "セントラルクワッド", status: "未運行" },
  { name: "Central 第 2 纜車", officialName: "セントラル第2リフト", status: "未運行" },
  { name: "Central 第 3 纜車", officialName: "セントラル第3リフト", status: "未運行" },
  { name: "Central 第 5 纜車", officialName: "セントラル第5リフト", status: "未運行" },
  { name: "Sailer Quad", officialName: "ザイラークワッド", status: "未運行" },
  { name: "Vista Quad", officialName: "ビスタクワッド", status: "未運行" },
];
const appiLiftStatusLayers = [
  { name: "Vista Quad", file: "01_s.gif", left: "20.1%", top: "18.4%", width: "26.1%" },
  { name: "Sailer Quad", file: "02_s.gif", left: "19.7%", top: "16.5%", width: "30.5%" },
  { name: "Sailer 第 2 Lift", file: "05_s.gif", left: "32.5%", top: "30.9%", width: "15.6%" },
  { name: "安比 Gondola・營運中", file: "07_e.gif", left: "51.9%", top: "4.2%", width: "13.9%" },
  { name: "Central Quad", file: "11_s.gif", left: "67.4%", top: "66.1%", width: "20.4%" },
  { name: "Central 第 2 Lift", file: "12_s.gif", left: "62.2%", top: "41.8%", width: "29.7%" },
  { name: "Central 第 5 Lift", file: "13_s.gif", left: "58%", top: "15.9%", width: "15.2%" },
  { name: "Central 第 3 Lift", file: "09_s.gif", left: "57.3%", top: "12%", width: "14.9%" },
];
const appiCourseStatusLayers = [
  ["01_c.png", 52.76, 16.937, 4.341], ["02_c.png", 56.395, 33.413, 5.704],
  ["03_c.png", 60.787, 52.852, 6.614], ["04_c.png", 54.982, 17.123, 2.524],
  ["05_c.png", 56.547, 22.492, 3.534], ["06_c.png", 58.667, 32.675, 3.331],
  ["07_c.png", 61.191, 42.669, 3.938], ["08_c.png", 64.069, 51.465, 5.856],
  ["09_c.png", 64.927, 68.959, 3.383], ["50_c.png", 62.504, 70.718, 3.433],
  ["11_c.png", 63.817, 71.273, 2.574], ["12_c.png", 57.405, 66.459, 7.825],
  ["13_c.png", 59.424, 32.211, 12.218], ["10_c.png", 72.349, 63.59, 4.189],
  ["14_c.png", 58.868, 22.123, 3.787], ["15_c.png", 62.05, 27.675, 10.45],
  ["16_c.png", 69.269, 42.669, 1.414], ["17_c.png", 72.703, 43.041, 5.352],
  ["18_c.png", 71.339, 43.318, 2.069], ["19_c.png", 59.626, 21.937, 5.806],
  ["20_c.png", 64.877, 25.732, 9.845], ["21_c.png", 75.024, 34.154, 5.756],
  ["22_c.png", 74.166, 34.803, 5.099], ["23_c.png", 53.214, 14.809, 29.485],
  ["24_c.png", 79.418, 37.672, 2.979], ["25_c.png", 74.066, 46.096, 6.311],
  ["26_c.png", 68.108, 65.904, 5.503], ["27_c.png", 74.066, 10.181, 6.664],
  ["28_c.png", 75.177, 14.531, 14.187], ["29_c.png", 48.922, 30.175, 12.218],
  ["30_c.png", 51.042, 33.785, 5.907], ["31_c.png", 47.761, 17.494, 4.442],
  ["32_c.png", 30.09, 32.303, 18.781], ["34_c.png", 52.609, 45.724, 5.099],
  ["35_c.png", 35.189, 43.782, 16.56], ["36_c.png", 34.231, 37.858, 13.278],
  ["38_c.png", 35.493, 18.419, 13.58], ["39_c.png", 35.493, 31.84, 3.079],
  ["40_c.png", 27.465, 43.782, 4.948], ["41_c.png", 37.512, 13.976, 13.429],
  ["42_c.png", 31.353, 30.73, 6.311], ["43_c.png", 21.356, 42.949, 10.45],
  ["44_c.png", 46.095, 14.623, 3.331], ["45_c.png", 34.231, 17.4, 11.763],
  ["46_c.png", 35.089, 28.601, 3.231], ["47_c.png", 19.589, 33.785, 14.691],
  ["57_c.png", 77.953, 12.68, 5.806], ["58_c.png", 74.722, 14.995, 2.625],
  ["59_c.png", 49.478, 18.233, 5.402], ["60_c.png", 51.042, 35.913, 6.007],
  ["61_c.png", 37.714, 18.233, 11.259],
].map(([file, left, top, width]) => ({
  file,
  left: `${left}%`,
  top: `${top}%`,
  width: `${width}%`,
}));
// The column for the viewer's own date (by their device clock) reads 今天
// (Today) instead of its weekday.

// 累積雪量: the resort's reported snow depth (Snow-Forecast's 「雪の状態」),
// top and base when both are given. Most resorts report none: that reads 未提供,
// with the recent new snow when known.
function HakkodaCourseGuide() {
  return (
    <section className="sapporo-moiwa-course-guide greenpia-course-guide canmore-course-guide" aria-label="雪道資訊">
      {hakkodaCourseGroups.map((group) => (
        <div key={group.title}>
          <div className="sapporo-moiwa-course-guide-heading">
            <div>
              <h3>{group.title}</h3>
            </div>
            <small>{group.courses.length} 條</small>
          </div>
          <div className="sapporo-moiwa-course-guide-grid">
            {group.courses.map((course, index) => (
              <article key={course.name}>
                <b>{index + 1}</b>
                <div><strong>{course.name}</strong>{course.level && <small>{course.level}</small>}</div>
                <dl>
                  {course.facts.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
                </dl>
              </article>
            ))}
          </div>
        </div>
      ))}
      <p className="zao-sarukura-course-note">山岳路線沒有壓雪、沒有巡邏，下山後到別的地方，官網要求不要單獨進入，事故自行負責；3D 圖沒有畫出。</p>
      <details className="weather-source">
        <summary aria-label="資料來源">i</summary>
        <p>
          資料來源：<a href="https://hakkoda-ropeway.jp/ski/" target="_blank" rel="noreferrer">八甲田ロープウェー スキー情報 ↗</a>
          {" · "}
          <a href="http://www.hakkouda-p.com/cn21/pg110.html" target="_blank" rel="noreferrer">八甲田国際スキー場 コース情報 ↗</a>
        </p>
      </details>
    </section>
  );
}

function SnowDepth({ depth }) {
  if (depth?.top != null || depth?.bottom != null) {
    if (depth.top != null && depth.bottom != null && depth.top !== depth.bottom) {
      return <>山頂 {depth.top} / 山腳 {depth.bottom} cm</>;
    }
    return <>{depth.top ?? depth.bottom} cm</>;
  }
  return (
    <>
      未提供
      {depth?.fresh != null && <small className="snow-depth-note">近期新雪 {depth.fresh} cm</small>}
    </>
  );
}

const SNOW_SAPPORO_WEATHER_API =
  "https://snowsapporo.com/tw/wp-json/wp/v2/pages/11";
const snowSapporoResorts = {
  "札幌藻岩山滑雪場": {
    sourceName: "札幌藻岩山滑雪場",
    detailUrl: "https://snowsapporo.com/tw/skiarea/moiwa/",
  },
  "札幌手稻滑雪場": {
    sourceName: "札幌手稻滑雪場",
    detailUrl: "https://snowsapporo.com/tw/skiarea/teine/",
  },
  "札幌國際滑雪場": {
    sourceName: "札幌國際滑雪場",
    detailUrl: "https://snowsapporo.com/tw/skiarea/kokusai/",
  },
  "札幌盤溪滑雪場": {
    sourceName: "札幌盤溪滑雪場",
    detailUrl: "https://snowsapporo.com/tw/skiarea/bankei/",
  },
  "Fu's Snow Area": {
    sourceName: "Fu’s snow.area",
    detailUrl: "https://snowsapporo.com/tw/skiarea/fus/",
  },
};

const snowSapporoWeatherLabel = (weather) => {
  const normalized = weather.toLocaleLowerCase();
  if (normalized.includes("snow")) return "降雪";
  if (normalized.includes("rain")) return "降雨";
  if (normalized.includes("cloud")) return "多雲";
  if (normalized.includes("clear") || normalized.includes("sun")) return "晴朗";
  if (normalized.includes("fog") || normalized.includes("mist")) return "有霧";
  return weather || "天氣變化";
};

const snowSapporoWeatherKind = (weather) => {
  const normalized = weather.toLocaleLowerCase();
  if (normalized.includes("雪")) return "snow";
  if (normalized.includes("雨")) return "rain";
  if (normalized.includes("晴")) return "sun";
  if (normalized.includes("曇") || normalized.includes("雲")) return "cloud";
  if (normalized.includes("snow")) return "snow";
  if (normalized.includes("rain")) return "rain";
  if (normalized.includes("cloud")) return "cloud";
  if (normalized.includes("clear") || normalized.includes("sun")) return "sun";
  return "mixed";
};

function parseSnowSapporoWeather(html, sourceName) {
  const documentNode = new DOMParser().parseFromString(html, "text/html");
  const block = [...documentNode.querySelectorAll(".skiarea_block")].find(
    (candidate) => candidate.querySelector("h3")?.textContent.trim() === sourceName,
  );
  if (!block) return null;
  const temperatureText =
    block.querySelector(".temperature dd")?.textContent.trim() ?? "";
  return {
    temperature: Number.parseFloat(temperatureText),
    weather: block.querySelector(".weather dd")?.textContent.trim() ?? "",
    snow: block.querySelector(".snow dd")?.textContent.trim() ?? "–",
    updatedAt: block.querySelector("time")?.textContent.trim() ?? "",
  };
}

// 湯澤町 kept only 苗場 (was 1) and 神樂 (was 2) on 2026-12-20.
const legacyNoteIndex = { yuzawa: [1, 2] };

function ResortExperienceNote({ resort, storageKey }) {
  const {
    user,
    authReady,
    isFirebaseConfigured,
    syncSpaceId,
    syncVersion,
  } = useAuth();
  const cloudKey = user && syncSpaceId ? syncSpaceId : null;
  const [experienceNote, setExperienceNote] = useState(
    () => localStorage.getItem(storageKey) ?? "",
  );
  const [noteStatus, setNoteStatus] = useState("");
  const latestNoteRef = useRef(experienceNote);
  const noteEditPendingRef = useRef(false);
  const lastCloudKeyRef = useRef(null);

  useEffect(() => {
    latestNoteRef.current = experienceNote;
    localStorage.setItem(storageKey, experienceNote);
  }, [experienceNote, storageKey]);

  useEffect(() => {
    let cancelled = false;
    if (!cloudKey) return undefined;
    if (lastCloudKeyRef.current !== null && lastCloudKeyRef.current !== cloudKey) {
      noteEditPendingRef.current = false;
    }

    loadResortNoteCloud(cloudKey, storageKey)
      .then(async (cloudNote) => {
        if (cancelled) return;
        // switching to another sync code must show that code's note, never carry the current one over
        const isSwitchingSpace =
          lastCloudKeyRef.current !== null && lastCloudKeyRef.current !== cloudKey;
        lastCloudKeyRef.current = cloudKey;
        if (cloudNote === null && isSwitchingSpace) {
          setExperienceNote("");
        } else if (cloudNote === null) {
          const localNote = localStorage.getItem(storageKey) ?? "";
          if (localNote) {
            await saveResortNoteCloud(cloudKey, storageKey, localNote);
          }
        } else if (latestNoteRef.current === experienceNote) {
          setExperienceNote(cloudNote);
        }
        if (!cancelled) setNoteStatus("");
      })
      .catch((error) => {
        console.error("無法載入雲端筆記", error);
        if (!cancelled) setNoteStatus("雲端同步失敗，內容已保存在此裝置");
      });

    return () => {
      cancelled = true;
    };
  }, [cloudKey, storageKey, syncVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cloudKey) return undefined;
    return subscribeResortNoteCloud(
      cloudKey,
      storageKey,
      (cloudNote) => {
        if (noteEditPendingRef.current) return;
        if (cloudNote === null) return;
        lastCloudKeyRef.current = cloudKey;
        setExperienceNote((currentNote) =>
          currentNote === cloudNote ? currentNote : cloudNote,
        );
        setNoteStatus("");
      },
      (error) => {
        console.error("無法即時接收雲端筆記", error);
        setNoteStatus("雲端同步失敗，內容已保存在此裝置");
      },
    );
  }, [cloudKey, storageKey]);

  useEffect(() => {
    if (!authReady || cloudKey) return;
    // Only a failed cloud setup is worth a note; plain local saving needs none.
    setNoteStatus(isFirebaseConfigured ? "無法啟用雲端同步，內容會保存在此裝置" : "");
  }, [authReady, cloudKey, isFirebaseConfigured]);

  const saveExperienceNote = async (event) => {
    event.preventDefault();
    const nextNote = experienceNote.trim();
    localStorage.setItem(storageKey, nextNote);
    setExperienceNote(nextNote);
    if (!cloudKey) {
      noteEditPendingRef.current = false;
      setNoteStatus("已儲存在此裝置");
      return;
    }
    try {
      await saveResortNoteCloud(cloudKey, storageKey, nextNote);
      noteEditPendingRef.current = false;
      setNoteStatus("");
    } catch {
      setNoteStatus("已儲存在此裝置，雲端同步失敗");
    }
  };

  return (
    <section className="resort-experience-card" aria-labelledby="resort-experience-title">
      <div className="experience-heading">
        <div>
          <h2 id="resort-experience-title"><span className="brush-title">雪場體驗</span></h2>
        </div>
      </div>

      <form onSubmit={saveExperienceNote}>
        <label htmlFor="resort-experience-note">我在 {resort} 的紀錄</label>
        <textarea
          id="resort-experience-note"
          value={experienceNote}
          onFocus={() => {
            noteEditPendingRef.current = true;
          }}
          onChange={(event) => {
            noteEditPendingRef.current = true;
            setExperienceNote(event.target.value);
          }}
          placeholder="例如：上午雪況較鬆、最喜歡的雪道、適合的裝備……"
          rows="6"
        />
        <div className="experience-actions">
          <span role="status" aria-live="polite">{noteStatus}</span>
          <button type="submit">儲存</button>
        </div>
      </form>
    </section>
  );
}

const asariLiftNames = {
  "パープルリフト": "Purple Lift",
  "グリーンリフト": "Green Lift",
  "レッドリフト": "Red Lift",
  "イエローリフト": "Yellow Lift",
  "わくわくエスカレーター": "Wakuwaku 雪地電扶梯",
};

function AsariLiftStatus() {
  const isOpen = (status) => /open|運行|営業/u.test(status) && !/close|closed|停止|休止/u.test(status);
  const lifts = liftsNow("asari", asariLiftStatus.lifts);
  const openCount = lifts.filter((lift) => isOpen(lift.officialStatus)).length;
  const summary = openCount === 0
    ? "目前全數停止運行"
    : `${openCount}／${asariLiftStatus.lifts.length} 項正在運行`;

  return (
    <div className="kamui-lift-status">
      <div className="kamui-lift-status-summary">
        <div>
          <span className="kamui-status-dot" aria-hidden="true" />
          <div>
            <strong>{summary}</strong>
          </div>
        </div>
      </div>
      <ul aria-label="朝里川溫泉滑雪場官方纜車運行狀況">
        {lifts.map((lift) => {
          const open = isOpen(lift.officialStatus);
          return (
            <li key={lift.officialName}>
              <div>
                <strong>{asariLiftNames[lift.officialName] ?? lift.officialName}</strong>
                <small>{lift.officialName}</small>
              </div>
              <span className={`kamui-lift-closed ${open ? "is-open" : ""}`}>
                {open ? "運行中" : lift.officialStatus === "Close" ? "停止運行" : lift.officialStatus}
              </span>
            </li>
          );
        })}
      </ul>
      <StatusSourceToggle>
        資料由朝里川溫泉滑雪場官方頁面同步；實際運行可能因天候臨時調整。<br />
        <SourceTimes rows={[["官方更新", asariLiftStatus.updatedAt], ["最後檢查", checkedAt("asari")]]} />
        <a href={asariLiftStatusUrl} target="_blank" rel="noreferrer">查看官方即時資訊 ↗</a>
      </StatusSourceToggle>
    </div>
  );
}

// 官網的纜車動畫圖層（lift1a_active.gif…）只留現在真的在轉的。
function moiwaLayersNow(layers) {
  const lifts = liftsNow("sapporomoiwa", moiwaLiftStatus.lifts);
  const turning = { "1a": "第1ペアリフトA線", "1b": "第1ペアリフトB線", 2: "第2トリプルリフト", 3: "第3ペアリフト", 4: "第4トリプルリフト" };
  return layers.filter((layer) => {
    const name = turning[/lift(\d[ab]?)_active/.exec(layer)?.[1]];
    return !name || lifts.some((lift) => lift.officialName === name && lift.status === "運行中");
  });
}

function MoiwaLiftStatus({ tab, onTabChange }) {
  const [ownTab, setOwnTab] = useState("lifts");
  const activeTab = tab ?? ownTab;
  const setActiveTab = onTabChange ?? setOwnTab;
  const isCourseTab = activeTab === "courses";
  const items = isCourseTab ? moiwaLiftStatus.courses : liftsNow("sapporomoiwa", moiwaLiftStatus.lifts);
  const openCount = items.filter((item) => item.status === (isCourseTab ? "開放" : "運行中")).length;
  const summary = openCount > 0
    ? `${openCount}／${items.length} ${isCourseTab ? "項雪道開放" : "座纜車正在運行"}`
    : isCourseTab ? "目前全數關閉" : "目前全數停止運行";

  return (
    <div className="kamui-lift-status kokusai-live-lift-status">
      <div className="kokusai-status-tabs" role="tablist" aria-label="札幌藻岩山雪道與纜車資訊">
        <button
          type="button"
          role="tab"
          aria-selected={!isCourseTab}
          aria-controls="moiwa-lift-panel"
          className={!isCourseTab ? "is-active" : ""}
          onClick={() => setActiveTab("lifts")}
        >
          纜車運行狀況
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isCourseTab}
          aria-controls="moiwa-course-panel"
          className={isCourseTab ? "is-active" : ""}
          onClick={() => setActiveTab("courses")}
        >
          雪道開放狀況
        </button>
      </div>
      <div id={isCourseTab ? "moiwa-course-panel" : "moiwa-lift-panel"} role="tabpanel">
      <div className="kamui-lift-status-summary">
        <div>
          <span className={`kamui-status-dot ${openCount > 0 ? "is-open" : ""}`} aria-hidden="true" />
          <div>
            <strong>{summary}</strong>
          </div>
        </div>
      </div>
      <ul aria-label={isCourseTab ? "札幌藻岩山滑雪場官方雪道開放狀況" : "札幌藻岩山滑雪場官方纜車運行狀況"}>
        {items.map((item) => (
          <li key={item.officialName}>
            <div><strong>{item.officialName}</strong></div>
            <span className={`kamui-lift-closed ${["開放", "運行中"].includes(item.status) ? "is-open" : item.status === "部分開放" ? "is-scheduled" : ""}`}>
              {item.mark} {item.status}
            </span>
          </li>
        ))}
      </ul>
      </div>
      <StatusSourceToggle>
        <SourceTimes rows={[["官方更新", moiwaLiftStatus.updatedAt], ["最後檢查", checkedAt("sapporomoiwa")]]} />
        <a href={moiwaLiftStatus.sourceUrl} target="_blank" rel="noreferrer">查看官方即時資訊 ↗</a>
      </StatusSourceToggle>
    </div>
  );
}

// Kamui 官網 today 頁的コースマップ（scripts/sync-kamui-status.mjs 抽出的圖形）：雪道依開放上色，運行中的纜車有流動虛線。
const svgProps = (attributes) => Object.fromEntries(Object.entries(attributes).map(([name, value]) => [
  name === "class" ? "className" : name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase()),
  value,
]));
function KamuiLiveMap() {
  const { map } = kamuiStatus;
  // 流動虛線代表纜車運行中；營業時間外拿掉。
  const turning = anyLiftNow("kamui");
  const shapes = map.shapes.filter(([, attributes]) => turning || attributes.class !== "kamui-course-map-flow-running");
  return (
    <svg className="kamui-live-map" viewBox={map.viewBox} role="img" aria-label="Kamui Ski Links 官方 Course Map（即時雪道與纜車狀態）">
      {shapes.map(([Tag, attributes], index) => <Tag key={index} {...svgProps(attributes)} />)}
    </svg>
  );
}

// 官網コースマップ：底圖 + 纜車 SVG（運行中為流動虛線）+ 文字圖層，跟官網 slopes 頁一樣。
const kokusaiMapState = { 運行中: "service", 運行予定: "scheduled", 暫停運行: "suspend", 天候調查中: "suspend" };
function KokusaiLiveMap() {
  const { map } = kokusaiLiftStatus;
  const lifts = liftsNow("kokusai", kokusaiLiftStatus.lifts);
  return (
    <span className="kokusai-live-map">
      <img src={mapImage("https://www.sapporo-kokusai.jp/slopes/images/slopemap.png")} alt="札幌國際滑雪場官方 Course Map（即時纜車運行狀態）" />
      <svg viewBox={map.viewBox} aria-hidden="true">
        {map.lifts.map((lift) => {
          const status = lifts.find((item) => item.officialName === lift.officialName)?.status;
          return (
            <g key={lift.officialName} className={`is-${kokusaiMapState[status] ?? "stop"}`}>
              <polyline points={lift.points} />
              <polyline points={lift.points} />
            </g>
          );
        })}
      </svg>
      <img src="https://www.sapporo-kokusai.jp/slopes/images/slopemap_labels.png" alt="" aria-hidden="true" />
    </span>
  );
}

// 官網的「予定」字樣改成中文顯示。
const kokusaiLiftNames = {
  スカイキャビン８: "Sky Cabin 8 纜車",
  メルヘンクワッドリフト: "Meruhen 4 人座吊椅",
  エコークワッドリフト: "Echo 4 人座吊椅",
  ウッディーペアリフト: "Woody 雙人吊椅",
  スノーエスカレーター: "雪地電扶梯",
};
const kokusaiStatusLabel = (status) => ({ 運行予定: "預定運行", 開放予定: "預定開放", 開放中: "開放" })[status] ?? status;

function SapporoKokusaiLiftStatus({ tab, onTabChange }) {
  const [ownTab, setOwnTab] = useState("lifts");
  const activeTab = tab ?? ownTab;
  const setActiveTab = onTabChange ?? setOwnTab;
  const lifts = liftsNow("kokusai", kokusaiLiftStatus.lifts);
  const openCount = lifts.filter((lift) => lift.status === "運行中").length;
  const statusClass = (status) => status === "運行中" ? "is-open" : status === "運行予定" ? "is-scheduled" : status === "天候調查中" ? "is-checking" : status === "暫停運行" ? "is-paused" : "";
  const courseStatusClass = (status) => status === "開放中" ? "is-open" : status === "開放予定" ? "is-scheduled" : status === "天候調查中" ? "is-checking" : "";

  return (
    <div className="kamui-lift-status kokusai-live-lift-status">
      <div className="kokusai-status-tabs" role="tablist" aria-label="札幌國際雪道與纜車資訊">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "lifts"}
          aria-controls="kokusai-lift-panel"
          className={activeTab === "lifts" ? "is-active" : ""}
          onClick={() => setActiveTab("lifts")}
        >
          纜車運行狀況
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "courses"}
          aria-controls="kokusai-course-panel"
          className={activeTab === "courses" ? "is-active" : ""}
          onClick={() => setActiveTab("courses")}
        >
          雪道開放狀況
        </button>
      </div>
      {activeTab === "lifts" ? (
        <div id="kokusai-lift-panel" role="tabpanel">
      <div className="kamui-lift-status-summary">
        <div>
          <span className={`kamui-status-dot ${openCount > 0 ? "is-open" : ""}`} aria-hidden="true" />
          <div>
            <strong>{openCount > 0 ? `${openCount}／${kokusaiLiftStatus.lifts.length} 項正在運行` : "目前全數停止運行"}</strong>
          </div>
        </div>
      </div>
      <div className="kokusai-lift-status-legend" aria-label="纜車狀態圖例">
        {[["運行中", "is-open"], ["預定運行", "is-scheduled"], ["天候調查／暫停", "is-checking"], ["停止運行", ""]].map(([label, className]) => <span className={className} key={label}>{label}</span>)}
      </div>
      <ul aria-label="札幌國際滑雪場官方纜車運行狀況">
        {lifts.map((lift) => (
          <li key={lift.id}>
            <b className="kokusai-lift-number">{lift.id}</b>
            <div>
              <strong>{kokusaiLiftNames[lift.officialName] ?? lift.name}</strong>
              <small>{lift.officialName}{lift.distance !== "—" && ` · ${lift.distance}`}{lift.hours && ` · ${lift.hours}`}</small>
            </div>
            <span className={`kamui-lift-closed ${statusClass(lift.status)}`}>{kokusaiStatusLabel(lift.status)}</span>
          </li>
        ))}
      </ul>
        </div>
      ) : (
        <div id="kokusai-course-panel" role="tabpanel">
          <div className="kamui-lift-status-summary">
            <div>
              <span className="kamui-status-dot" aria-hidden="true" />
              <div>
                <strong>{kokusaiLiftStatus.courses.filter((course) => course.status === "開放中").length}／{kokusaiLiftStatus.courses.length} 條雪道開放</strong>
              </div>
            </div>
          </div>
          <ul className="kokusai-course-status-list" aria-label="札幌國際滑雪場官方雪道開放狀況">
            {kokusaiLiftStatus.courses.map((course) => (
              <li key={course.id}>
                <b className={`kokusai-course-level is-${course.level}`}>{course.level === "上級" ? "高級" : course.level}</b>
                <div>
                  <strong>{course.officialName}</strong>
                  <small>最大 {course.maxSlope} · 平均 {course.averageSlope} · {course.distance}</small>
                </div>
                <span className={`kamui-lift-closed ${courseStatusClass(course.status)}`}>{kokusaiStatusLabel(course.status)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <StatusSourceToggle>
        <SourceTimes rows={[["最後檢查", kokusaiLiftStatus.syncedAt]]} />
        <a href={kokusaiLiftStatus.sourceUrl} target="_blank" rel="noreferrer">查看官方即時資訊 ↗</a>
      </StatusSourceToggle>
    </div>
  );
}

function TeineLiftStatus() {
  const [activeStatusTab, setActiveStatusTab] = useState("lifts");
  const reportUrl = "https://sapporo-teine.com/snow/gelande-report";
  const zones = ["Highland Zone", "Olympia Zone"];
  const lifts = liftsNow("teine", teineLiftStatus.lifts);
  const liftGeometry = [
    [284.1, 146.5, 18.9, 261.1, 153.3, 200.7],
    [293.3, 154.7, 127.2, 296, 210.2, 224.4],
    [310.7, 151.1, 391.4, 451.1, 350.9, 297.6],
    [297.8, 343.7, 351.1, 470.3, 325, 406.8],
    [430.9, 445.6, 164.8, 596.9, 297.8, 521.2],
    [273.1, 552.9, 239.1, 716.2, 256.1, 634.5],
    [376.7, 612.5, 280.4, 714.4, 328.6, 663.4],
    [399.7, 668.5, 274, 727.2, 345.1, 697.8],
    [433.6, 684.1, 506.1, 793.3, 473, 743.3],
    [246.5, 725.4, 297.8, 765.7, 269.3, 743.3],
  ];
  const courseMarkers = [
    [95.2, 229.1], [210.2, 255.2], [276.6, 273.2], [373.2, 269.2],
    [251.3, 331.1], [287.3, 430.8], [365.2, 407.9], [192.2, 549.5],
    [222, 622.2], [296.6, 624.5], [327.2, 652.7], [354.2, 698.5],
    [447.9, 767.9], [465.9, 703.6], [513.2, 745.3],
  ];
  const statusClasses = {
    運行中: "is-open",
    運行予定: "is-scheduled",
    天候調查中: "is-checking",
    暫停運行: "is-paused",
    停止運行: "is-stop",
  };

  return (
    <div className="teine-live-status">
      <div className="teine-status-tabs" role="tablist" aria-label="札幌手稻營運狀況">
        <button
          className={activeStatusTab === "lifts" ? "is-active" : ""}
          type="button"
          role="tab"
          aria-selected={activeStatusTab === "lifts"}
          aria-controls="teine-lift-panel"
          onClick={() => setActiveStatusTab("lifts")}
        >
          纜車運行狀況
        </button>
        <button
          className={activeStatusTab === "courses" ? "is-active" : ""}
          type="button"
          role="tab"
          aria-selected={activeStatusTab === "courses"}
          aria-controls="teine-course-panel"
          onClick={() => setActiveStatusTab("courses")}
        >
          雪道開放狀況
        </button>
      </div>
      {activeStatusTab === "lifts" ? (
        <div id="teine-lift-panel" role="tabpanel">
          <div className="teine-status-legend">
            {[
              ["運行中", "is-open"], ["預定運行", "is-scheduled"],
              ["天候調查中", "is-checking"], ["暫停運行", "is-paused"], ["停止運行", ""],
            ].map(([label, className]) => <span className={className} key={label}>{label}</span>)}
          </div>
          <div className="teine-status-layout">
            <div className="teine-lift-map">
              <img src={`${import.meta.env.BASE_URL}assets/teine-lift-status-map.jpg`} alt="札幌手稻 Highland 與 Olympia Zone 纜車運行狀態位置圖" />
              <svg className="teine-lift-lines" viewBox="0 0 670 870" aria-hidden="true">
                {liftGeometry.map(([x1, y1, x2, y2, cx, cy], index) => (
                  <g className={statusClasses[lifts[index].status] ?? "is-stop"} key={lifts[index].id}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} />
                    <circle cx={cx} cy={cy} r="16.5" />
                    <text x={cx} y={cy}>{index + 1}</text>
                  </g>
                ))}
              </svg>
            </div>
            <div className="teine-lift-zones">
              {zones.map((zone) => (
                <section key={zone}>
                  <h4>{zone}</h4>
                  <ul>
                    {lifts.filter((lift) => lift.zone === zone).map((lift) => (
                      <li key={lift.id}>
                        <b>{lift.id}</b>
                        <div><strong>{lift.officialName}</strong><small>{lift.detail}</small></div>
                        <span className={statusClasses[lift.status] ?? ""}>{lift.status}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div id="teine-course-panel" role="tabpanel">
          <div className="teine-course-status-legend" aria-label="雪道開放狀態">
            <span>開放 <i className="is-open"><small>HZ</small>1</i></span>
            <span>部分開放 <i className="is-partial"><small>HZ</small>1</i></span>
            <span>關閉 <i className="is-closed" aria-hidden="true">×</i></span>
          </div>
          <div className="teine-status-layout">
            <div className="teine-lift-map">
              <img src={`${import.meta.env.BASE_URL}assets/teine-course-status-map.jpg`} alt="札幌手稻 Highland 與 Olympia Zone 雪道開放狀況圖" />
              <div className="teine-course-levels" aria-label="雪道難度">
                <span className="is-beginner">初級</span>
                <span className="is-intermediate">中級</span>
                <span className="is-advanced">高級</span>
              </div>
              <svg className="teine-course-status-layer" viewBox="0 0 670 869" aria-hidden="true">
                {teineLiftStatus.courses.map((course, index) => {
                  const [cx, cy] = courseMarkers[index];
                  const markerClass = course.status === "開放" ? "is-open" : course.status === "部分開放" ? "is-partial" : "is-closed";
                  const [prefix, number] = course.id.split("-");
                  return (
                    <g className={markerClass} key={course.id}>
                      <circle cx={cx} cy={cy} r="18" />
                      {markerClass === "is-closed" ? (
                        <>
                          <line x1={cx - 8.25} y1={cy - 8.25} x2={cx + 8.25} y2={cy + 8.25} />
                          <line x1={cx - 8.25} y1={cy + 8.25} x2={cx + 8.25} y2={cy - 8.25} />
                        </>
                      ) : (
                        <text x={cx} y={cy}><tspan x={cx} dy="-3">{prefix}</tspan><tspan className="number" x={cx} dy="13">{number}</tspan></text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="teine-lift-zones teine-course-zones">
              {zones.map((zone) => (
                <section key={zone}>
                  <h4>{zone}</h4>
                  <ul>
                    {teineLiftStatus.courses.filter((course) => course.zone === zone).map((course) => (
                      <li className="is-course" key={course.id}>
                        <b>{course.id}</b>
                        <div><strong>{course.officialName}</strong></div>
                        <span className={course.status === "開放" ? "is-open" : course.status === "部分開放" ? "is-partial" : ""}>{course.status}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
      <StatusSourceToggle>
        <SourceTimes rows={[["官方更新", teineLiftStatus.updatedAt], ["最後檢查", checkedAt("teine")]]} />
        <a href={reportUrl} target="_blank" rel="noreferrer">查看官方即時資訊 ↗</a>
      </StatusSourceToggle>
    </div>
  );
}

// When we last read the resort's official page, whether or not it had changed.
const checkedAt = (resort) => syncChecks[resort] ?? resortStatus[resort]?.checkedAt;

function StatusSourceToggle({ children }) {
  return (
    <div className="status-source-toggle">
      <details className="weather-source">
        <summary aria-label="資料來源">i</summary>
        <p>{children}</p>
      </details>
    </div>
  );
}

// Notices from the resort's own site, each gone once its last day has passed.
function Announcements({ items }) {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const current = (items ?? []).filter((item) => item.until >= today);
  if (!current.length) return null;
  return (
    <div className="teine-lift-zones nanae-status-list live-status-notices">
      <p className="live-status-note">官網公告</p>
      <ul aria-label="官網公告">
        {current.map((item) => (
          <li key={item.url}>
            <b>{item.date.slice(5).replace(".", "/")}</b>
            <div>
              <strong><a href={item.url} target="_blank" rel="noreferrer">{item.title}</a></strong>
              {item.lines.map((line) => <small key={line}>{line}</small>)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LiveStatusTabs({ data, label, idPrefix, updatedLabel = "官方更新", updatedAt, liftNote, liftTabLabel = "纜車運行狀況", liftLegend, renderLiftStatus, tab, onTabChange }) {
  const [ownTab, setOwnTab] = useState("lifts");
  const activeTab = tab ?? ownTab;
  const setActiveTab = onTabChange ?? setOwnTab;
  const isLiftTab = activeTab === "lifts";
  const resort = { "aomori-spring": "aomori", mashike: "shokanbetsu" }[idPrefix] ?? idPrefix;
  const lifts = data.lifts && liftsNow(resort, data.lifts);
  const statusClass = (status) => ({
    運行中: "is-open", 開放: "is-open", 部分運行: "is-partial", 部分開放: "is-partial",
    觀光運行: "is-scheduled", 營業前: "is-scheduled", 全場營業: "is-open", 請洽官方: "is-scheduled",
  })[status] ?? "";

  return (
    <div className="teine-live-status nanae-live-status">
      <div className={`teine-status-tabs${data.courses ? "" : " is-single"}`} role="tablist" aria-label={`${label}營運狀況`}>
        <button
          className={isLiftTab ? "is-active" : ""}
          type="button"
          role="tab"
          aria-selected={isLiftTab}
          aria-controls={`${idPrefix}-lift-panel`}
          onClick={() => setActiveTab("lifts")}
        >
          {liftTabLabel}
        </button>
{data.courses && (
        <button
          className={!isLiftTab ? "is-active" : ""}
          type="button"
          role="tab"
          aria-selected={!isLiftTab}
          aria-controls={`${idPrefix}-course-panel`}
          onClick={() => setActiveTab("courses")}
        >
          雪道開放狀況
        </button>
        )}
      </div>
      {isLiftTab && !data.lifts && data.notices ? (
        <div className="teine-lift-zones nanae-status-list live-status-notices" id={`${idPrefix}-lift-panel`} role="tabpanel">
          <p className="live-status-note">官網沒有逐條纜車的即時狀態，以下是最近的纜車與營業公告。</p>
          {data.notices.length === 0 && <p className="live-status-note">最近 60 天沒有纜車相關公告。</p>}
          <ul aria-label={`${label}官方纜車與營業公告`}>
            {data.notices.map((notice) => (
              <li key={notice.url}>
                <b>{notice.date.slice(5).replace(".", "/")}</b>
                <div>
                  <strong><a href={notice.url} target="_blank" rel="noreferrer">{notice.title}</a></strong>
                  <small>{notice.date} · {notice.summary}</small>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : isLiftTab ? (
        <div className="teine-lift-zones nanae-status-list" id={`${idPrefix}-lift-panel`} role="tabpanel">
          {liftLegend}
          <ul aria-label={`${label}官方纜車運行狀況`}>
            {lifts.map((lift, index) => (
              <li key={`${lift.officialName}-${index}`}>
                <b>{lift.id ?? index + 1}</b>
                <div>
                  <strong>{lift.name}</strong>
                  <small>{[lift.officialName !== lift.name && lift.officialName, lift.hours && `運行 ${lift.hours}`, lift.note].filter(Boolean).join(" · ")}</small>
                </div>
                {renderLiftStatus ? renderLiftStatus(lift) : <span className={statusClass(lift.status)}>{lift.status}</span>}
              </li>
            ))}
          </ul>
          {liftNote && <p className="live-status-note">{liftNote}</p>}
        </div>
      ) : (
        <div className="teine-lift-zones teine-course-zones nanae-status-list" id={`${idPrefix}-course-panel`} role="tabpanel">
          {data.notes?.length > 0 && <p className="live-status-note">{data.notes.join(" · ")}</p>}
          <ul aria-label={`${label}官方雪道開放狀況`}>
            {data.courses.map((course, index) => (
              <li className="is-course" key={`${course.officialName}-${index}`}>
                <b>{course.id ?? index + 1}</b>
                <div>
                  <strong>{course.officialName}</strong>
                  {(course.level || course.note) && <small>{[course.level, course.note].filter(Boolean).join(" · ")}</small>}
                </div>
                <span className={statusClass(course.status)}>{course.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Announcements items={data.announcements} />
      <StatusSourceToggle>
        <SourceTimes rows={[[updatedLabel, updatedAt], ...(updatedLabel === "最後檢查" ? [] : [["最後檢查", checkedAt(resort)]])]} />
        <a href={data.sourceUrl} target="_blank" rel="noreferrer">查看官方即時資訊 ↗</a>
      </StatusSourceToggle>
    </div>
  );
}

// 富良野官網有反爬蟲防護，無法同步狀態，改成直接開官方即時頁面的分頁。
// 旭川 Santa Present Park 官網沒有即時的纜車／雪道狀態（運行公告以圖片貼在最新消息和 Facebook），改放連結。
function KamoidakeStatusLinks() {
  return (
    <div className="teine-live-status nanae-live-status furano-status-links">
      <div className="teine-status-tabs">
        <a href="https://www.instagram.com/kamoidake_ski_unkai/" target="_blank" rel="noreferrer">Instagram 公告 ↗</a>
        <a href="https://www.facebook.com/profile.php?id=100087761655479" target="_blank" rel="noreferrer">Facebook 公告 ↗</a>
      </div>
      <p>かもい岳官網沒有纜車／雪道狀態頁，營業與休止只在官方 Instagram、Facebook 公告。</p>
    </div>
  );
}

function FuranoStatusLinks() {
  const base = "https://www.princehotels.co.jp/ski/furano/winter/coursemap/";
  return (
    <div className="teine-live-status nanae-live-status furano-status-links">
      <div className="teine-status-tabs">
        <a href={`${base}?tab=lift`} target="_blank" rel="noreferrer">纜車運行狀況 ↗</a>
        <a href={`${base}?tab=course`} target="_blank" rel="noreferrer">雪道開放狀況 ↗</a>
      </div>
      <p>富良野官網不開放自動讀取，點上方按鈕查看官方即時狀況。</p>
    </div>
  );
}

function BankeiStatusTabs() {
  const [activeTab, setActiveTab] = useState("lifts");
  const isLiftTab = activeTab === "lifts";
  const items = isLiftTab ? liftsNow("bankei", bankeiStatus.lifts) : bankeiStatus.courses;

  return (
    <div className="bankei-live-status">
      <div className="bankei-status-tabs" role="tablist" aria-label="札幌盤溪營運資訊">
        <button
          className={isLiftTab ? "is-active" : ""}
          type="button"
          role="tab"
          aria-selected={isLiftTab}
          aria-controls="bankei-lift-panel"
          onClick={() => setActiveTab("lifts")}
        >
          纜車運行狀況
        </button>
        <button
          className={!isLiftTab ? "is-active" : ""}
          type="button"
          role="tab"
          aria-selected={!isLiftTab}
          aria-controls="bankei-course-panel"
          onClick={() => setActiveTab("courses")}
        >
          雪道開放狀況
        </button>
      </div>
      <div
        className={`bankei-status-panel ${isLiftTab ? "is-lifts" : "is-courses"}`}
        id={isLiftTab ? "bankei-lift-panel" : "bankei-course-panel"}
        role="tabpanel"
      >
        <div className="bankei-status-summary">
          <strong>{isLiftTab ? "纜車" : "雪道／設施"}官方狀態</strong>
        </div>
        <ul aria-label={isLiftTab ? "札幌盤溪纜車運行狀況" : "札幌盤溪雪道開放狀況"}>
          {items.map((item) => {
            const open = item.status === "運行中" || item.status === "開放";
            return (
              <li key={item.officialName}>
                <div>
                  <strong>{item.officialName}</strong>
                  {item.hours && <small>{isLiftTab ? "運行時間" : "開放時間"} · {item.hours}</small>}
                </div>
                <span className={open ? "is-open" : ""}>{item.status}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <StatusSourceToggle>
        <SourceTimes rows={[["官方更新", bankeiStatus.updatedAt], ["最後檢查", checkedAt("bankei")]]} />
        <a href={bankeiStatus.sourceUrl} target="_blank" rel="noreferrer">查看官方即時資訊 ↗</a>
      </StatusSourceToggle>
    </div>
  );
}

// 與官網圖例相同的纜車線：兩端白圓點，運行中綠色虛線、減速／待機／調查中橘色虛線、停駛灰線。
function ZaoLiftLine({ status }) {
  const kind = status === "運行中" ? "is-running" : status === "運休中" ? "is-stopped" : "is-waiting";
  return <i className={`zao-lift-line ${kind}`} aria-hidden="true" />;
}

function ZaoLiveMap() {
  // 營業時間外，官網圖上的綠色（運行中，_03）纜車換成灰色（停駛，_01）。
  const turning = anyLiftNow("zao");
  const layers = turning ? zaoMapLayers : zaoMapLayers.map((file) => file.replace(/^(lift\/.+)_03\.gif$/, "$1_01.gif"));
  return (
    <span className="zao-lift-map-canvas">
      {layers.map((file, index) => (
        <img
          key={file}
          src={mapImage(`${zaoMapBase}${file}`)}
          alt={index ? "" : "藏王溫泉滑雪場官方纜車與雪道運行地圖"}
          referrerPolicy="no-referrer"
        />
      ))}
    </span>
  );
}

const zaoLiftLabels = { 運休中: "停駛", 減速中: "減速運行", 調査中: "調查中" };
const zaoCourseLabels = { 営業中: "開放", 閉鎖中: "關閉", 見合わせ中: "暫停" };
const zaoStatusData = {
  lifts: zaoLiftStatuses.map((lift) => ({
    id: lift.number,
    name: lift.name,
    officialName: lift.name,
    status: zaoLiftLabels[lift.officialStatus] ?? lift.officialStatus,
    officialStatus: lift.officialStatus,
    hours: lift.openTime && `${lift.openTime}–${lift.closeTime}`,
  })),
  courses: zaoCourseStatuses.map((course, index) => ({
    id: index + 1,
    officialName: course.name,
    status: zaoCourseLabels[course.officialStatus] ?? course.officialStatus,
    note: course.comment === "一部滑走不可" ? "部分區域不可滑行" : course.comment,
  })),
  sourceUrl: zaoLiftStatusUrl,
};

const zaoLegend = (
  <div className="zao-status-legend">
    <p>
      <b>纜車</b>
      <span><ZaoLiftLine status="運行中" />運行中</span>
      <span><ZaoLiftLine status="待機中" />減速／待機／調查中</span>
      <span><ZaoLiftLine status="運休中" />停駛</span>
    </p>
    <p>
      <b>地圖雪道</b>
      <span><i className="zao-course-line" aria-hidden="true" />開放</span>
      <span><i className="zao-course-line is-hold" aria-hidden="true" />暫停</span>
      <span>沒畫線為關閉</span>
    </p>
  </div>
);

function ZaoOnsenLiftStatus({ tab, onTabChange }) {
  return (
    <LiveStatusTabs
      data={zaoStatusData}
      label="藏王溫泉滑雪場"
      idPrefix="zao"
      liftLegend={zaoLegend}
      renderLiftStatus={(lift) => (
        <span className="zao-lift-state">
          <ZaoLiftLine status={lift.officialStatus} />
          {lift.status}
        </span>
      )}
      tab={tab}
      onTabChange={onTabChange}
    />
  );
}

function AppiLiftStatus() {
  return (
    <div className="kamui-lift-status">
      <figure className="appi-lift-status-map">
        <a href={appiLiftStatusUrl} target="_blank" rel="noreferrer">
          <span className="appi-lift-status-map-canvas">
            <img
              className="appi-lift-status-map-base"
              src={appiLiftStatusMapUrl}
              alt="安比高原官方 Course 與 Lift 運行狀況圖"
              referrerPolicy="no-referrer"
            />
            <span className="appi-lift-status-map-date">
              7 月 26 日 雪道／纜車運行狀況
            </span>
            {appiCourseStatusLayers.map((layer) => (
              <img
                className="appi-course-status-layer"
                key={layer.file}
                src={`https://www.appi.co.jp/snow-mountain-resort/assets/img/info/course/${layer.file}`}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                style={{
                  left: layer.left,
                  top: layer.top,
                  width: layer.width,
                }}
              />
            ))}
            {appiLiftStatusLayers.map((layer) => (
              <img
                className="appi-lift-status-layer"
                key={layer.file}
                src={`https://www.appi.co.jp/snow-mountain-resort/assets/img/info/lift/${layer.file}`}
                alt={layer.name}
                referrerPolicy="no-referrer"
                style={{
                  left: layer.left,
                  top: layer.top,
                  width: layer.width,
                }}
              />
            ))}
          </span>
        </a>
      </figure>
      <ul aria-label="安比高原滑雪場官方纜車運行狀況">
        {appiLiftStatuses.map((lift) => (
          <li key={lift.officialName}>
            <div>
              <strong>{lift.name}</strong>
              <small>{lift.officialName}{lift.hours ? ` · ${lift.hours}` : ""}</small>
            </div>
            <span className={`kamui-lift-closed ${lift.isOpen ? "is-open" : ""}`}>
              {lift.status}
            </span>
          </li>
        ))}
      </ul>
      <p>
        上行纜車營運至 15:00，下行最終搭乘時間為 16:00；實際運行可能因天候調整，請以官方資訊為準。
      </p>
      <StatusSourceToggle>
        <a href={appiLiftStatusUrl} target="_blank" rel="noreferrer">查看官方完整 Course／Lift 狀態圖 ↗</a>
      </StatusSourceToggle>
    </div>
  );
}

function ResortDetail() {
  const { townId, resortIndex } = useParams();
  // Set when the page was opened from the zoomed map, to go back to that view.
  const mapSearch = useLocation().state?.mapSearch;
  const town = snowTowns.find((item) => item.id === townId);
  const index = Number(resortIndex);
  const resort = town?.resorts[index];
  const [forecast, setForecast] = useState(null);
  const [weatherState, setWeatherState] = useState("loading");
  const [snowSapporoResult, setSnowSapporoResult] = useState(null);
  const [isHeroCompact, setIsHeroCompact] = useState(false);
  // 有動態纜車圖的雪場：纜車分頁顯示會動的官網圖，雪道分頁顯示原本的雪道圖。
  const [statusTab, setStatusTab] = useState("lifts");
  const heroRef = useRef(null);

  // Notes are keyed by a resort's position in its town; when resorts were
  // removed from a town, the ones left keep their old position here.
  useEffect(() => { setStatusTab("lifts"); }, [resort]);
  const noteIndex = legacyNoteIndex[townId]?.[Number(resortIndex)] ?? resortIndex;
  const noteStorageKey = `resort-experience:${townId}:${noteIndex}`;
  const isOfficialMoiwa = resort === "Niseko Moiwa";
  const isOfficialOnze = resort === "Snow Cruise Onze";
  const isAomoriSpring = resort === "青森 Spring 滑雪度假村";
  const isZaoOnsen = resort === "藏王溫泉滑雪場";
  const isZaoSarukura = resort === "藏王猿倉滑雪場";
  const isKamuiSkiLinks = resort === "Kamui Ski Links";
  const isKurodake = resort === "大雪山層雲峽黑岳滑雪場";
  const isSantaPresent = resort === "Santa Present Park";
  const isFurano = resort === "富良野滑雪場";
  const isCanmore = resort === "Canmore Ski Village";
  const isHorotachi = resort === "幌立滑雪場";
  const isOwani = resort === "大鰐溫泉滑雪場";
  const isShokanbetsu = resort === "暑寒別岳滑雪場";
  const isKamoidake = resort === "かもい岳国際スキー場";
  const isUsujiri = resort === "臼尻滑雪場";
  const isTohma = resort === "當麻山滑雪場";
  // Mashike posts only openings, delays and closures as town notices.
  const mashikeStatusNote = `${mashikeStatus.notice ? `增毛町 ${mashikeStatus.notice.date.slice(5).replace("-", "/")} 公告「${mashikeStatus.notice.title}」` : "增毛町官網"}${mashikeStatus.reason ? `：${mashikeStatus.reason}` : ""}。官網只公布開幕、延期、停止營業等消息，沒有逐條纜車與雪道的狀態。`;
  // The official site only says whether the whole area is open today.
  const owaniStatusNote = `官方 ${owaniStatus.updatedAt.slice(5).replace(".", "/")} 報告：${[owaniStatus.reason, owaniStatus.summary].filter(Boolean).join(" · ")}。官網只公布全場是否營業，沒有逐條纜車與雪道的狀態。`;
  const isAppiKogen = resort === "安比高原滑雪場";
  const isAsari = resort === "朝里川溫泉滑雪場";
  const isTeine = resort === "札幌手稻滑雪場";
  const isSapporoKokusai = resort === "札幌國際滑雪場";
  const isBankei = resort === "札幌盤溪滑雪場";
  const isSapporoMoiwa = resort === "札幌藻岩山滑雪場";
  const isPippu = resort === "比布滑雪場";
  // Resorts whose 3D view and official map are both set in ski3d-resorts.json.
  const ski3dKey = Object.keys(ski3dResorts).find((key) => ski3dResorts[key].name === resort && ski3dResorts[key].map);
  const isHakodateNanae = resort === "Hakodate Nanae Snow Park";
  const isGreenpiaOnuma = resort === "グリーンピア大沼スキー場";
  const liveCamera = liveCameras[resort];
  // Resorts read by scripts/sync-resort-status.mjs.
  const syncedKey = Object.keys(resortStatus).find((key) => resortStatus[key].resort === resort);
  const synced = resortStatus[syncedKey];
  const hasStatusTabs = Boolean(synced) || isZaoOnsen || isAomoriSpring || isOfficialOnze || isKamoidake || isUsujiri || isTohma || isShokanbetsu || isOwani || isPippu || isKurodake || isSantaPresent || isKamuiSkiLinks || isCanmore || isFurano || isHakodateNanae || isGreenpiaOnuma || isTeine || isBankei || isSapporoMoiwa || isSapporoKokusai;
  const snowSapporoConfig = snowSapporoResorts[resort];
  const usesSnowSapporo = Boolean(snowSapporoConfig);
  // Current weather and snowfall come from Snow-Forecast's 6day/mid page for
  // every resort that has one (user's choice); the older per-resort sources
  // (Teine's own sync, Snow Sapporo, Onze's site, …) only fill in otherwise.
  // 積雪量 from the resort's own site wherever it publishes one (user's
  // choice): scripts/sync-snow-depths.mjs plus the status syncs that already
  // read it. Other resorts fall back to Snow-Forecast's reported depth.
  const officialSnowDepth = (() => {
    const synced = snowDepths.depths?.[`${townId}/${resortIndex}`];
    if (synced && (synced.top != null || synced.bottom != null)) {
      const value = synced.top != null && synced.bottom != null && synced.top !== synced.bottom
        ? `山頂 ${synced.top} / 山腳 ${synced.bottom} cm`
        : `${synced.top ?? synced.bottom} cm`;
      return { value, note: `${synced.source} 官網${synced.updatedAt ? ` ${synced.updatedAt}（日本時間）` : ""}`, url: synced.url };
    }
    const fromText = (text) => text?.match(/積雪[：:\s]*(\d+)\s*(?:cm|ｃｍ)/)?.[1];
    if (isOfficialOnze && onzeStatus.weather?.snowDepth) {
      return { value: onzeStatus.weather.snowDepth.replace(/\s*cm$/, " cm"), note: `Snow Cruise Onze 官網 ${onzeStatus.updatedAt}（日本時間）`, url: onzeStatus.sourceUrl };
    }
    if (isKurodake && fromText(kurodakeStatus.snow)) {
      return { value: `${fromText(kurodakeStatus.snow)} cm`, note: `黑岳官網 ${kurodakeStatus.updatedAt}`, url: kurodakeStatus.sourceUrl };
    }
    if (isOwani && fromText(owaniStatus.summary ?? owaniStatus.report)) {
      return { value: `${fromText(owaniStatus.summary ?? owaniStatus.report)} cm`, note: `大鰐溫泉滑雪場官網 ${owaniStatus.updatedAt}`, url: owaniStatus.sourceUrl };
    }
    return null;
  })();
  const hasSnowForecast = Boolean(snowForecasts.resorts?.[`${townId}/${resortIndex}`]);
  const wxTeine = isTeine && !hasSnowForecast;
  const wxOnze = isOfficialOnze && !hasSnowForecast;
  const wxZaoSarukura = isZaoSarukura && !hasSnowForecast;
  const wxAppi = isAppiKogen && !hasSnowForecast;
  const wxSnowSapporo = usesSnowSapporo && !hasSnowForecast;
  const snowSapporoState = !usesSnowSapporo
    ? "idle"
    : snowSapporoResult?.sourceName === snowSapporoConfig.sourceName
      ? snowSapporoResult.status
      : "loading";
  const snowSapporoWeather =
    snowSapporoState === "ready" ? snowSapporoResult.weather : null;

  useEffect(() => {
    const updateCompactHero = () => {
      const heroBottom = heroRef.current?.getBoundingClientRect().bottom ?? Infinity;
      setIsHeroCompact(heroBottom <= 88);
    };
    updateCompactHero();
    window.addEventListener("scroll", updateCompactHero, { passive: true });
    return () => window.removeEventListener("scroll", updateCompactHero);
  }, []);

  useEffect(() => {
    if (!town || !resort) return undefined;
    const controller = new AbortController();
    // Snow-Forecast first, then Open-Meteo, then MET Norway (see the service).
    fetchResortForecast(town.latitude, town.longitude, controller.signal, `${townId}/${resortIndex}`)
      .then((data) => {
        setForecast(data);
        setWeatherState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setWeatherState("error");
      });

    return () => controller.abort();
  }, [town, resort, isOfficialMoiwa, townId, resortIndex]);

  useEffect(() => {
    if (!snowSapporoConfig) return undefined;
    const controller = new AbortController();
    fetch(SNOW_SAPPORO_WEATHER_API, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Snow Sapporo request failed");
        return response.json();
      })
      .then((page) => {
        const weather = parseSnowSapporoWeather(
          page.content?.rendered ?? "",
          snowSapporoConfig.sourceName,
        );
        if (!weather || !Number.isFinite(weather.temperature))
          throw new Error("Snow Sapporo resort data missing");
        setSnowSapporoResult({
          sourceName: snowSapporoConfig.sourceName,
          status: "ready",
          weather,
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError")
          setSnowSapporoResult({
            sourceName: snowSapporoConfig.sourceName,
            status: "error",
            weather: null,
          });
      });
    return () => controller.abort();
  }, [snowSapporoConfig]);

  if (!town || !resort) {
    return (
      <section className="resort-not-found">
        <p>找不到這座雪場。</p>
        <Link to="/japan">返回雪鄉地圖</Link>
      </section>
    );
  }

  // Where the snowfall chart's numbers come from, for the note under it.
  const forecastSourceNote =
    forecast?.source === "snow-forecast"
      ? `降雪預報由 Snow-Forecast 的山腰${forecast.elevation ? ` ${forecast.elevation} m ` : ""}預報提供（發布：${forecast.issuedAt}）。`
      : "降雪預報由 Open-Meteo 提供。";
  const daily = forecast?.daily?.time?.map((date, dayIndex) => ({
    date,
    code: forecast.daily.weather_code[dayIndex],
    max: forecast.daily.temperature_2m_max[dayIndex],
    min: forecast.daily.temperature_2m_min[dayIndex],
    snowfall: forecast.daily.snowfall_sum[dayIndex],
    wind: forecast.daily.wind_speed_10m_max?.[dayIndex] ?? 0,
  })) ?? [];
  const maxSnow = Math.max(...daily.map((day) => day.snowfall), 1);

  return (
    <div className="resort-detail-page">
      <section className="resort-detail-hero" ref={heroRef}>
        <div>
          {town?.prefecture === "北海道"
            ? <Link className="back-to-map" to={mapSearch ? `/japan${mapSearch}` : `/japan?region=hokkaido&town=${town.id}`}>← 返回北海道</Link>
            : town
              ? <Link className="back-to-map" to={mapSearch ? `/japan${mapSearch}` : `/japan?region=honshu&town=${town.id}`}>← 返回本州</Link>
              : <Link className="back-to-map" to="/japan">← 返回地圖</Link>}
          <p className="resort-location">{town.prefecture} · {town.name}</p>
          <h1 className="fit-title" style={{ "--title-em": titleEm(resort) }}>{resort}</h1>
        </div>
        <div className="resort-hero-motif" aria-hidden="true"><HandDrawnMotif type={town.motif} /></div>
      </section>
      {isHeroCompact && (
        <section className="compact-resort-hero" aria-label={`${resort} resort heading`}>
          <div>
            <p className="resort-location">{town.prefecture} · {town.name}</p>
            <h1 className="fit-title" style={{ "--title-em": titleEm(resort) }}>{resort}</h1>
          </div>
          <div className="resort-hero-motif" aria-hidden="true"><HandDrawnMotif type={town.motif} /></div>
        </section>
      )}

      <section className="resort-info-grid" aria-label={`${resort}雪場資訊`}>
        <article className={`trail-card resort-info-card${hasStatusTabs ? " is-tight" : ""}`}>
          {liveCamera ? (
            liveCamera.photo ? (
              <DailyPhoto key={liveCamera.photo.url} resort={resort} photo={liveCamera.photo} source={liveCamera.source} sourceUrl={liveCamera.sourceUrl} />
            ) : liveCamera.link ? (
              <LiveCameraLink url={liveCamera.link} source={liveCamera.source} />
            ) : liveCamera.image ? (
              <LiveCameraImage key={resort} resort={resort} url={liveCamera.image} source={liveCamera.source} sourceUrl={liveCamera.sourceUrl} />
            ) : liveCamera.youtube ? (
              <LiveCameraYouTube resort={resort} streams={liveCamera.youtube} source={liveCamera.source} sourceUrl={liveCamera.sourceUrl} />
            ) : skidayCameras[resort] ? (
              <LiveCameraSkiday resort={resort} frames={skidayCameras[resort].frames} aspect={liveCamera.aspect} source={liveCamera.source} sourceUrl={liveCamera.sourceUrl} />
            ) : liveCamera.embed ? (
              <LiveCameraEmbed resort={resort} url={liveCamera.embed} source={liveCamera.source} sourceUrl={liveCamera.sourceUrl} />
            ) : (
              <LiveCamera key={resort} resort={resort} camId={liveCamera.id} spot={liveCamera.spot} />
            )
          ) : null}
          {isSapporoMoiwa ? (
            <>
              <Trail3DMap tab={statusTab} resort="sapporomoiwa" name="札幌藻岩山滑雪場" courses={ski3dCourses("sapporomoiwa")}>
              <figure className="official-trail-map sapporo-moiwa-official-map">
                <a href={sapporoMoiwaSkiAreaUrl} target="_blank" rel="noreferrer">
                  <span className="moiwa-live-map">
                    {["pc", "sp"].map((device) => (
                      <span key={device} className={`moiwa-live-map-${device}`}>
                        <img loading="lazy" src={mapImage(moiwaLiftStatus.map[device].background)} alt="札幌藻岩山滑雪場官方北斜面雪道圖（即時雪道與纜車狀態）" />
                        {moiwaLayersNow(moiwaLiftStatus.map[device].layers).map((layer) => <img loading="lazy" key={layer} src={layer} alt="" aria-hidden="true" />)}
                      </span>
                    ))}
                  </span>
                </a>
              </figure>
              </Trail3DMap>
              <section className="sapporo-moiwa-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {sapporoMoiwaCourseGuide.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length === null ? "—" : `${course.length.toLocaleString()} m`}</dd></div>
                        <div><dt>平均坡度</dt><dd>{course.average === null ? "—" : `${course.average}°`}</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum === null ? "—" : `${course.maximum}°`}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
              </section>
            </>
          ) : isSapporoKokusai ? (
            <Trail3DMap tab={statusTab} resort="kokusai" name="札幌國際滑雪場" courses={ski3dCourses("kokusai")}>
              <div className="swap-map-frame" style={{ "--map-ratio": "1861 / 1278" }}>
                <a href={sapporoKokusaiSlopesUrl} target="_blank" rel="noreferrer">
                  {kokusaiLiftStatus.map && <span className="swap-map-layer" hidden={statusTab !== "lifts"}><KokusaiLiveMap /></span>}
                  <img
                    className="swap-map-layer is-cover"
                    hidden={Boolean(kokusaiLiftStatus.map) && statusTab === "lifts"}
                    fetchPriority={statusTab === "lifts" ? "low" : "auto"}
                    src={sapporoKokusaiCourseMapImage}
                    alt="札幌國際滑雪場官方 Course Map"
                  />
                </a>
              </div>
            </Trail3DMap>
          ) : isTeine ? (
            <Trail3DMap
              resort="teine"
              name="札幌手稻滑雪場"
              courses={ski3dCourses("teine")}
              officialMapUrl={teineCourseMapUrl}
              officialMapImage={teineCourseMapImage}
            />
          ) : isAomoriSpring ? (
            <>
              <Trail3DMap
                resort="aomori"
                name="青森スプリング・スキーリゾート"
                courses={ski3dCourses("aomori")}
                officialMapUrl={aomoriSpringMapPdfUrl}
                officialMapImage={aomoriSpringCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide canmore-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>全場 22 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {aomoriSpringCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length}</dd></div>
                        <div><dt>平均坡度</dt><dd>{course.average}</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">以上是官網列出長度與坡度的主要雪道。另有アスペン雙人吊椅（1,007 m），只在舉辦活動時運行。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={aomoriSpringGuideUrl} target="_blank" rel="noreferrer">青森スプリング コース情報 ↗</a>
                    {" · "}
                    <a href={aomoriSpringMapPdfUrl} target="_blank" rel="noreferrer">ゲレンデマップ PDF ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isOfficialOnze ? (
            <>
              <Trail3DMap
                resort="onze"
                name="Snow Cruise Onze"
                courses={onzeCourses.map((course) => ({ ...course, length: parseInt(course.length, 10), maximum: parseInt(course.maximum, 10) }))}
                officialMapUrl={onzeCourseMapImage}
                officialMapImage={onzeCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide canmore-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {onzeCourses.length} 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {onzeCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length}</dd></div>
                        <div><dt>平均坡度</dt><dd>{course.average}</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">纜車：④パノラマ四人座吊椅、②サンシャイン雙人座吊椅。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={onzeGuideUrl} target="_blank" rel="noreferrer">スノークルーズオーンズ コースガイド ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isAppiKogen ? (
            <figure className="official-trail-map">
              <a href={appiTrailMapUrl} target="_blank" rel="noreferrer">
                <img
                  src={appiTrailMapUrl}
                  alt="安比高原滑雪場 2025–26 雪道圖"
                />
              </a>
            </figure>
          ) : isHakodateNanae ? (
            <Trail3DMap
              resort="nanae"
              name="函館七飯滑雪場"
              courses={hakodateNanaeCourses.map((course) => ({
                ...course,
                status: nanaeLiftStatus.courses.find((item) => item.officialName === course.name)?.status,
              }))}
              officialMapUrl={hakodateNanaeCourseMapImage}
              officialMapImage={hakodateNanaeCourseMapImage}
              officialNote={<FuranoCourseTable tables={hakodateNanaeCourseTables} levelColors={hakodateNanaeLevelColors} />}
            />
          ) : isGreenpiaOnuma ? (
            <>
              <Trail3DMap
                resort="greenpia"
                name="グリーンピア大沼スキー場"
                courses={greenpiaOnumaCourses.map((course) => ({
                  ...course,
                  status: greenpiaStatus.courses.find((item) => item.id === greenpiaStatusId(course.name))?.status,
                }))}
                officialMapUrl={greenpiaOnumaCourseMapUrl}
                officialMapImage={greenpiaOnumaCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {greenpiaOnumaCourses.length} 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {greenpiaOnumaCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length.toLocaleString()} m</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum}°</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">另有兒童專用的キッズゲレンデ與そりゲレンデ。3D 圖的超上級者コース（虛線）與設施位置依官方雪道圖推估。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={greenpiaOnumaCourseUrl} target="_blank" rel="noreferrer">グリーンピア大沼 コースのご紹介 ↗</a>、<a href={greenpiaOnumaCourseMapUrl} target="_blank" rel="noreferrer">本季雪道圖 ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isKamoidake ? (
            <>
              <Trail3DMap
                resort="kamoidake"
                name="かもい岳国際スキー場"
                courses={kamoidakeCourses.map((course) => ({ ...course, length: parseInt(course.length.replace(",", ""), 10) || null, maximum: parseInt(course.slope.split("–").at(-1).replace(/\D/g, ""), 10) || null }))}
                officialMapUrl={kamoidakeCourseMapImage}
                officialMapImage={kamoidakeCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {kamoidakeCourses.length} 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {kamoidakeCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length}</dd></div>
                        <div><dt>坡度</dt><dd>{course.slope}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">纜車：a 第 1 吊椅（全長 1,002 m）、b 第 2 吊椅（全長 584 m）。營業時間 9:00–15:30。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={kamoidakeUrl} target="_blank" rel="noreferrer">かもい岳国際スキー場官網 ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isUsujiri ? (
            <>
              <Trail3DMap
                resort="usujiri"
                name="臼尻滑雪場"
                courses={usujiriRuns}
                officialLabel="官網照片"
                officialMapUrl={usujiriGelandeImage}
                officialMapImage={usujiriGelandeImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {usujiriTows.length} 條拖繩</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {usujiriTows.map((tow) => (
                    <article key={tow.id}>
                      <b>{tow.id}</b>
                      <div><strong>{tow.name}</strong><small>{tow.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{tow.length}</dd></div>
                        <div><dt>雪道面積</dt><dd>{tow.area}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <dl className="usujiri-facts">
                  {usujiriFacts.map(([term, value]) => (
                    <div key={term}><dt>{term}</dt><dd>{value}</dd></div>
                  ))}
                </dl>
                <p className="zao-sarukura-course-note">官方沒有雪道圖：3D 圖依國土地理院空拍圖與官網照片描繪，拖繩位置是照片推測；「官網照片」分頁是官網的ゲレンデ照片。沒有吊椅，只有拉著繩子上坡的ロープ塔，第一次搭工作人員會教。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={usujiriCityUrl} target="_blank" rel="noreferrer">函館市官網 臼尻スキー場 ↗</a>、<a href={usujiriUrl} target="_blank" rel="noreferrer">指定管理者 セントラル ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isShokanbetsu ? (
            <>
              <Trail3DMap
                resort="shokanbetsu"
                name="暑寒別岳スキー場"
                courses={shokanbetsuCourses}
                officialMapUrl={shokanbetsuCourseMapImage}
                officialMapImage={shokanbetsuCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {shokanbetsuCourses.length} 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {shokanbetsuCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length.toLocaleString()} m</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum}°</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">纜車為第 1、第 2 雙人吊椅（ペアリフト）；雪道以外為禁止進入區域。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={shokanbetsuGuideUrl} target="_blank" rel="noreferrer">増毛町 暑寒別岳スキー場 ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isCanmore ? (
            <>
              <Trail3DMap
                resort="canmore"
                name="キャンモアスキービレッジ"
                courses={canmoreCourses}
                officialMapUrl={canmoreCourseMapImage}
                officialMapImage={canmoreCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide canmore-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {canmoreCourses.length} 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {canmoreCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length.toLocaleString()} m</dd></div>
                        <div><dt>平均坡度</dt><dd>{course.average}°</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum}°</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">另有 FIS／SAJ 公認越野滑雪道與兒童用的ちびっこ広場。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={canmoreGuideUrl} target="_blank" rel="noreferrer">キャンモア ゲレンデガイド ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isOwani ? (
            <>
              <Trail3DMap
                resort="owani"
                name="大鰐温泉スキー場"
                courses={[...owaniCourses, { name: "チャンピオン" }, { name: "馬の背" }]}
                officialMapUrl={owaniMapPdfUrl}
                officialMapImage={owaniCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide canmore-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {owaniCourses.length} 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {owaniCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length.toLocaleString()} m</dd></div>
                        <div><dt>平均坡度</dt><dd>{course.average}°</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum}°</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">另有オフピステコース（山頂到中間降り場）與越野滑雪道。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={owaniGuideUrl} target="_blank" rel="noreferrer">大鰐温泉スキー場 ゲレンデ情報 ↗</a>
                    {" · "}
                    <a href={owaniMapPdfUrl} target="_blank" rel="noreferrer">ゲレンデマップ PDF ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isHorotachi ? (
            <>
              <Trail3DMap
                resort="horotachi"
                name="ほろたちスキー場"
                courses={horotachiCourses}
                officialMapUrl={horotachiCourseMapImage}
                officialMapImage={horotachiCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide greenpia-course-guide canmore-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 {horotachiCourses.length} 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {horotachiCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length.toLocaleString()} m</dd></div>
                        <div><dt>平均坡度</dt><dd>{course.average}°</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum}°</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">纜車為ロマンス雙人吊椅，全長 635 m，搭乘約 4 分 40 秒。</p>
                <details className="weather-source">
                  <summary aria-label="資料來源">i</summary>
                  <p>
                    資料來源：<a href={horotachiGuideUrl} target="_blank" rel="noreferrer">ほろたちスキー場 ゲレンデ案内 ↗</a>
                  </p>
                </details>
              </section>
            </>
          ) : isZaoOnsen ? (
            <Trail3DMap tab={statusTab} resort="zao" name="藏王溫泉滑雪場" courses={ski3dCourses("zao")}>
            <figure className="official-trail-map swap-map-frame" style={{ "--map-ratio": "2560 / 1810" }}>
              <a href={statusTab === "lifts" ? zaoLiftStatusUrl : zaoTrailMapUrl} target="_blank" rel="noreferrer">
                <span className="swap-map-layer zao-live-layer" hidden={statusTab !== "lifts"}><ZaoLiveMap /></span>
                <img className="swap-map-layer is-cover" hidden={statusTab === "lifts"} fetchPriority={statusTab === "lifts" ? "low" : "auto"} src={zaoTrailMapImage} alt="藏王溫泉滑雪場雪道圖" />
              </a>
            </figure>
            </Trail3DMap>
          ) : isZaoSarukura ? (
            <>
              <Trail3DMap
                resort="sarukura"
                name="藏王猿倉滑雪場"
                courses={ski3dCourses("sarukura")}
                officialMapUrl={zaoSarukuraGelandeUrl}
                officialMapImage={zaoSarukuraCourseMapImage}
              />
              <section className="sapporo-moiwa-course-guide zao-sarukura-course-guide" aria-label="雪道資訊">
                <div className="sapporo-moiwa-course-guide-heading">
                  <div>
                  </div>
                  <small>共 6 條雪道</small>
                </div>
                <div className="sapporo-moiwa-course-guide-grid">
                  {zaoSarukuraCourses.map((course) => (
                    <article key={course.id}>
                      <b>{course.id}</b>
                      <div><strong>{course.name}</strong><small>{course.level}</small></div>
                      <dl>
                        <div><dt>全長</dt><dd>{course.length.toLocaleString()} m</dd></div>
                        <div><dt>平均坡度</dt><dd>{course.average}°</dd></div>
                        <div><dt>最大坡度</dt><dd>{course.maximum === null ? "—" : `${course.maximum}°`}</dd></div>
                      </dl>
                    </article>
                  ))}
                </div>
                <p className="zao-sarukura-course-note">另有「新連結コース（計画中）」規劃路線，尚非現行開放雪道。</p>
              </section>
            </>
          ) : isKurodake ? (
            <Trail3DMap
              resort="kurodake"
              name="大雪山黑岳滑雪場"
              courses={kurodakeCourses}
              officialMapUrl={kurodakeCourseMapImage}
              officialMapImage={kurodakeCourseMapImage}
            />
          ) : isSantaPresent ? (
            <Trail3DMap
              resort="santa"
              name="旭川 Santa Present Park"
              courses={santaCourses}
              officialMapUrl={santaPresentCourseMapImage}
              officialMapImage={santaPresentCourseMapImage}
            />
          ) : isFurano ? (
            <Trail3DMap
              resort="furano"
              officialNote={<FuranoCourseTable />}
              name="富良野滑雪場"
              courses={ski3dCourses("furano")}
              officialMapUrl={furanoCourseMapImage}
              officialMapImage={furanoCourseMapImage}
            />
          ) : isKamuiSkiLinks ? (
            <Trail3DMap tab={statusTab} resort="kamui" name="Kamui Ski Links" courses={ski3dCourses("kamui")}>
            <div className="swap-map-frame" style={{ "--map-ratio": "1518.93 / 965.8" }}>
              <a href={kamuiCourseMapUrl} target="_blank" rel="noreferrer">
                {kamuiStatus.map && <span className="swap-map-layer" hidden={statusTab !== "lifts"}><KamuiLiveMap /></span>}
                <img
                  className="swap-map-layer is-cover"
                  hidden={Boolean(kamuiStatus.map) && statusTab === "lifts"}
                  fetchPriority={statusTab === "lifts" ? "low" : "auto"}
                  src={kamuiCourseMapImage}
                  alt="Kamui Ski Links 官方 Course Map"
                />
              </a>
            </div>
            </Trail3DMap>
          ) : (
            isAsari || isBankei ? (
              <Trail3DMap
                resort={isAsari ? "asari" : "bankei"}
                name={isAsari ? "朝里川溫泉滑雪場" : "札幌盤溪滑雪場"}
                courses={ski3dCourses(isAsari ? "asari" : "bankei")}
                officialMapUrl={isAsari ? asariCourseMapImage : bankeiCourseMapImage}
                officialMapImage={isAsari ? asariCourseMapImage : bankeiCourseMapImage}
              />
            ) : (
              ski3dKey ? (
                <>
                <Trail3DMap
                  key={ski3dKey}
                  resort={ski3dKey}
                  name={resort}
                  courses={ski3dCourses(ski3dKey)}
                  officialMapUrl={assetUrl(ski3dResorts[ski3dKey].map)}
                  officialMapImage={assetUrl(ski3dResorts[ski3dKey].map)}
                />
                {ski3dKey === "hakkoda" && <HakkodaCourseGuide />}
                </>
              ) : resort === "町營中山滑雪場" ? (
                <Trail3DMap
                  resort="nakayama"
                  name={resort}
                  courses={nakayamaRuns}
                  officialLabel="手繪示意圖"
                  sketch
                  officialNote={<p className="zao-sarukura-course-note">官方沒有雪道圖：這張是本站手繪的示意圖。3D 圖依國土地理院空拍圖、OpenStreetMap 拖繩路線與雪場影片描繪。</p>}
                >
                  <div className="trail-sketch"><CartoonTrailMap resort={resort} /></div>
                </Trail3DMap>
              ) : isTohma ? (
                <Trail3DMap
                  resort="tohma"
                  name={resort}
                  courses={tohmaRuns}
                  officialLabel="手繪示意圖"
                  sketch
                  officialNote={<p className="zao-sarukura-course-note">官方沒有雪道圖：這張是本站手繪的示意圖。3D 圖依國土地理院空拍圖、OpenStreetMap 拖繩路線、町公所照片與雪場影片描繪。</p>}
                >
                  <div className="trail-sketch"><CartoonTrailMap resort={resort} /></div>
                </Trail3DMap>
              ) : (
                <div className="trail-sketch"><CartoonTrailMap resort={resort} /></div>
              )
            )
          )}
          <div className="lift-route-section">
            {!hasStatusTabs && <div className="lift-route-heading"><h3><span className="brush-title">纜車運行狀況</span></h3></div>}
            {synced ? (
              <LiveStatusTabs
                key={syncedKey}
                data={synced}
                label={resort}
                idPrefix={syncedKey}
                updatedAt={synced.updatedAt}
                liftNote={synced.note}
              />
            ) : isCanmore ? (
              <LiveStatusTabs
                data={canmoreStatus}
                label="キャンモアスキービレッジ"
                idPrefix="canmore"
                liftNote="官網沒有逐條纜車的即時狀態，以上依官方開放雪道推算，並以當天的纜車公告修正。"
                updatedAt={canmoreStatus.updatedAt}
              />
            ) : isAomoriSpring ? (
              <LiveStatusTabs
                data={aomoriSpringStatus}
                label="青森スプリング・スキーリゾート"
                idPrefix="aomori-spring"
                updatedAt={aomoriSpringStatus.updatedAt}
              />
            ) : isOfficialOnze ? (
              <LiveStatusTabs
                data={{ ...onzeStatus, notes: [onzeStatus.summary].filter(Boolean) }}
                label="スノークルーズオーンズ"
                idPrefix="onze"
                updatedAt={onzeStatus.updatedAt}
                liftNote={onzeStatus.comment}
              />
            ) : isKamoidake ? (
              <KamoidakeStatusLinks />
            ) : isUsujiri ? (
              <>
                <LiveStatusTabs
                  data={usujiriStatus}
                  label="臼尻スキー場"
                  idPrefix="usujiri"
                  liftTabLabel="拖繩運行狀況"
                  updatedLabel="最後檢查"
                  updatedAt={usujiriStatus.checkedAt}
                  liftNote={`${usujiriStatus.reason}。官網只貼一則開放／休止公告，當天是否開放請洽官方。${usujiriStatus.pageModifiedAt ? `官網這一頁最後修改：${usujiriStatus.pageModifiedAt}。` : ""}`}
                />
              </>
            ) : isTohma ? (
              <>
                <LiveStatusTabs
                  data={tohmaLiftInfo}
                  label="当麻山スキー場"
                  idPrefix="tohma"
                  liftTabLabel="纜車資訊"
                  updatedLabel="資料查閱"
                  updatedAt="2026-12-24"
                  liftNote="共 1 條繩索纜車。官網沒有公布當天是否運行，出發前請向官方確認。"
                />
                <dl className="usujiri-facts">
                  {tohmaFacts.map(([term, value]) => (
                    <div key={term}><dt>{term}</dt><dd>{value}</dd></div>
                  ))}
                </dl>
              </>
            ) : isFurano ? (
              <FuranoStatusLinks />
            ) : isGreenpiaOnuma ? (
              <LiveStatusTabs
                data={greenpiaStatus}
                label="グリーンピア大沼スキー場"
                idPrefix="greenpia"
                updatedLabel="最後檢查"
                updatedAt={greenpiaStatus.syncedAt}
                liftNote={greenpiaStatus.night && `夜滑：${greenpiaStatus.night}`}
              />
            ) : isHakodateNanae ? (
              <LiveStatusTabs data={nanaeLiftStatus} label="函館七飯滑雪場" idPrefix="nanae" updatedAt={nanaeLiftStatus.updatedAt} />
            ) : isKurodake ? (
              <>
                <figure className="kurodake-route-intro">
                  <img src={`${import.meta.env.BASE_URL}assets/kurodake-ropeway-intro.svg`} alt="黒岳ロープウェイ（約 7 分，層雲峽 670 m → 5 合目 1,300 m）與リフト（約 15 分，→ 7 合目 1,520 m）路線示意圖" />
                </figure>
                <LiveStatusTabs data={kurodakeStatus} label="黒岳ロープウェイ" idPrefix="kurodake" updatedAt={kurodakeStatus.updatedAt} liftNote={kurodakeStatus.snow} />
              </>
            ) : isShokanbetsu ? (
              <LiveStatusTabs
                data={{ ...mashikeStatus, notes: [mashikeStatusNote] }}
                label="暑寒別岳スキー場"
                idPrefix="mashike"
                updatedLabel="增毛町公告"
                updatedAt={mashikeStatus.updatedAt}
                liftNote={mashikeStatusNote}
              />
            ) : isOwani ? (
              <LiveStatusTabs
                data={{ ...owaniStatus, notes: [owaniStatusNote] }}
                label="大鰐温泉スキー場"
                idPrefix="owani"
                updatedAt={owaniStatus.updatedAt}
                liftNote={owaniStatusNote}
              />
            ) : isPippu ? (
              <LiveStatusTabs data={pippuStatus} label="ぴっぷスキー場" idPrefix="pippu" updatedAt={pippuStatus.updatedAt} />
            ) : isKamuiSkiLinks ? (
              <LiveStatusTabs data={kamuiStatus} label="カムイスキーリンクス" idPrefix="kamui" updatedAt={kamuiStatus.updatedAt} tab={statusTab} onTabChange={setStatusTab} />
            ) : isSapporoKokusai ? (
              <SapporoKokusaiLiftStatus tab={statusTab} onTabChange={setStatusTab} />
            ) : isTeine ? (
              <TeineLiftStatus />
            ) : isBankei ? (
              <BankeiStatusTabs />
            ) : isSapporoMoiwa ? (
              <MoiwaLiftStatus tab={statusTab} onTabChange={setStatusTab} />
            ) : isAsari ? (
              <AsariLiftStatus />
            ) : isZaoOnsen ? (
              <ZaoOnsenLiftStatus tab={statusTab} onTabChange={setStatusTab} />
            ) : isAppiKogen ? (
              <AppiLiftStatus />
            ) : (
              <div className="lift-route-sketch"><LiftRouteMap resort={resort} /></div>
            )}
          </div>
        </article>

        <div className="resort-weather-column">
          <article className="current-weather-card resort-info-card">
          <h2><span className="brush-title">目前天氣</span></h2>
          {!wxTeine && !wxOnze && !wxZaoSarukura && !wxAppi && (wxSnowSapporo ? snowSapporoState === "loading" : weatherState === "loading") && <p className="weather-message">正在取得最新預報…</p>}
          {!wxTeine && !wxOnze && !wxZaoSarukura && !wxAppi && (wxSnowSapporo ? snowSapporoState === "error" : weatherState === "error") && <p className="weather-message">暫時無法取得天氣資料，請稍後再試。</p>}
          {wxTeine ? (
            <>
              <div className="current-weather-main">
                <span><WeatherIcon kind={snowSapporoWeatherKind(teineSnowForecast.current.weather)} /></span>
                <strong>{Math.round(teineSnowForecast.current.temperature)}°</strong>
                <p>{teineSnowForecast.current.weather}</p>
              </div>
              <dl className="weather-metrics">
                <div><dt>預報高度</dt><dd>{teineSnowForecast.elevation} m</dd></div>
                <div><dt>風速</dt><dd>{teineSnowForecast.current.wind} km/h</dd></div>
                <div><dt>積雪量</dt><dd><SnowDepth depth={snowForecasts.forecasts?.TeineHighland?.snowDepth} /></dd></div>
              </dl>
              <StatusSourceToggle>
                Snow-Forecast 發布：{teineSnowForecast.issuedAt}（當地時間）<br />
                <a href={teineSnowForecast.sourceUrl} target="_blank" rel="noreferrer">查看 Sapporo Teine 即時雪況 ↗</a>
              </StatusSourceToggle>
            </>
          ) : wxAppi ? (
            <>
              <div className="current-weather-main">
                <span aria-hidden="true">雲</span>
                <strong>16°</strong>
                <p>陰天</p>
              </div>
              <dl className="weather-metrics">
                <div><dt>官方天氣</dt><dd>曇</dd></div>
                <div><dt>目前季節</dt><dd>2026 綠季</dd></div>
                <div><dt>官方更新</dt><dd>7/26 20:00</dd></div>
              </dl>
              <StatusSourceToggle>
                目前天氣由安比高原官方網站提供；資料以官方更新時間為準。<br />
                <a href={appiWeatherUrl} target="_blank" rel="noreferrer">查看安比高原官方即時天氣 ↗</a>
              </StatusSourceToggle>
            </>
          ) : wxZaoSarukura ? (
            <>
              <div className="official-moiwa-status">
                <span aria-hidden="true">⏸</span>
                <div>
                  <strong>2025–26 SEASON CLOSED</strong>
                  <p>官方公告：2026 年 3 月 8 日已結束本季營業。</p>
                </div>
              </div>
              <div className="current-weather-main zao-sarukura-current-weather">
                <span aria-hidden="true">—</span>
                <strong>—</strong>
                <p>官方目前未發布觀測值</p>
              </div>
              <dl className="weather-metrics">
                <div><dt>天氣／氣溫</dt><dd>未提供</dd></div>
                <div><dt>雪質／積雪</dt><dd>未提供</dd></div>
                <div><dt>官方表格時間</dt><dd>3/10 05:11</dd></div>
              </dl>
              <StatusSourceToggle>
                目前天氣以藏王猿倉官方頁面為準；休季期間未提供氣象觀測值。<br />
                <a href={zaoSarukuraWinterUrl} target="_blank" rel="noreferrer">查看藏王猿倉官方雪況 ↗</a>
              </StatusSourceToggle>
            </>
          ) : wxOnze ? (
            <>
              <div className="current-weather-main">
                <span><WeatherIcon kind={onzeStatus.weather?.kind ?? "cloud"} /></span>
                <strong>{(onzeStatus.weather?.temperature ?? "").replace(/℃|°C/, "")}°</strong>
                <p>{onzeStatus.weather?.label}</p>
              </div>
              <dl className="weather-metrics">
                <div><dt>營運狀態</dt><dd>{onzeStatus.open ? "營業中" : "休業"}</dd></div>
                <div><dt>風速</dt><dd>{(onzeStatus.weather?.wind ?? "").replace(/m$/, " m/s")}</dd></div>
                <div><dt>積雪</dt><dd>{(onzeStatus.weather?.snowDepth ?? "").replace(/cm$/, " cm")}</dd></div>
                {onzeStatus.weather?.snowQuality && <div><dt>雪質</dt><dd>{onzeStatus.weather.snowQuality}</dd></div>}
              </dl>
              <StatusSourceToggle>
                官方更新 · {onzeStatus.updatedAt}（日本時間）<br />
                <a href={onzeStatus.sourceUrl} target="_blank" rel="noreferrer">查看 Snow Cruise Onze 官方雪況公告 ↗</a>
              </StatusSourceToggle>
            </>
          ) : wxSnowSapporo && snowSapporoState === "ready" && snowSapporoWeather ? (
            <>
              <div className="current-weather-main">
                <span><WeatherIcon kind={snowSapporoWeatherKind(snowSapporoWeather.weather)} /></span>
                <strong>{Math.round(snowSapporoWeather.temperature)}°</strong>
                <p>{snowSapporoWeatherLabel(snowSapporoWeather.weather)}</p>
              </div>
              <dl className="weather-metrics">
                <div><dt>資料來源</dt><dd>Snow Sapporo</dd></div>
                <div><dt>積雪量</dt><dd>{snowSapporoWeather.snow}</dd></div>
                <div><dt>更新時間</dt><dd>{snowSapporoWeather.updatedAt || "最新"}</dd></div>
              </dl>
              <StatusSourceToggle>
                <a href={snowSapporoConfig.detailUrl} target="_blank" rel="noreferrer">
                查看 {resort} Snow Sapporo 天氣 ↗
              </a>
              </StatusSourceToggle>
            </>
          ) : weatherState === "ready" && forecast?.current && (
            <>
              <div className="current-weather-main">
                <span><WeatherIcon kind={weatherKind(forecast.current.weather_code)} /></span>
                <strong>{Math.round(forecast.current.temperature_2m)}°</strong>
                <p>{forecast.current.label ?? weatherLabels[forecast.current.weather_code] ?? "天氣變化"}</p>
              </div>
              <dl className="weather-metrics">
                <div><dt>體感</dt><dd>{Math.round(forecast.current.apparent_temperature)}°C</dd></div>
                <div><dt>風速</dt><dd>{Math.round(forecast.current.wind_speed_10m)} km/h</dd></div>
                <div><dt>積雪量</dt><dd>{officialSnowDepth ? officialSnowDepth.value : <SnowDepth depth={forecast.snowDepth} />}</dd></div>
              </dl>
              {forecast.source === "snow-forecast" && (
                <StatusSourceToggle>
                  Snow-Forecast 山腰{forecast.elevation ? ` ${forecast.elevation} m ` : ""}預報 · 發布：{forecast.issuedAt}（當地時間）<br />
                  <a href={forecast.sourceUrl} target="_blank" rel="noreferrer">查看 Snow-Forecast 預報 ↗</a>
                  {officialSnowDepth && <><br />積雪量：{officialSnowDepth.note} <a href={officialSnowDepth.url} target="_blank" rel="noreferrer">官網 ↗</a></>}
                </StatusSourceToggle>
              )}
            </>
          )}
          </article>

          <section className="snow-forecast-card">
            <div className="forecast-heading">
              <div><h2><span className="brush-title">未來 {wxTeine ? 7 : daily?.length || 7} 天降雪量</span></h2></div>
              <small>單位：cm</small>
            </div>
            {!wxTeine && weatherState === "loading" && <p className="weather-message">正在載入 7 天降雪預報…</p>}
            {!wxTeine && weatherState === "error" && <p className="weather-message">降雪預報暫時無法顯示。</p>}
            {wxTeine && (
              <div className="snowfall-chart">
                {teineSnowForecast.days.map((day) => {
                  const label = forecastDayLabel(day.date);
                  const snowfall = day.snowfall;
                  return (
                    <div className="snowfall-day" key={day.date}>
                      <span>{label.replace("(", "\n(")}</span>
                      <div className="snowfall-track"><i style={{ height: snowfall === null ? "2%" : `${Math.max((snowfall / Math.max(...teineSnowForecast.days.map((item) => item.snowfall ?? 0), 1)) * 100, snowfall > 0 ? 8 : 2)}%` }} /></div>
                      <strong>{snowfall === null ? "—" : snowfall.toFixed(1)}</strong>
                      <small>{day.min === null ? "未公開" : `${Math.round(day.min)}°/${Math.round(day.max)}°`}</small>
                    </div>
                  );
                })}
              </div>
            )}
            {isOfficialMoiwa && weatherState === "ready" && <div className="official-forecast"><div className="moiwa-forecast-grid">{daily.slice(0, 5).map((day) => <div className="moiwa-forecast-day" key={day.date}><strong>{forecastDayLabel(day.date)}</strong><span className="moiwa-weather-icon"><WeatherIcon kind={weatherKind(day.code)} /></span><p><b>{Math.round(day.max)}°</b> <i>{Math.round(day.min)}°</i></p><small>風速 {Math.round(day.wind)} km/h</small><em>{day.snowfall.toFixed(1)} cm</em></div>)}</div><StatusSourceToggle><a href="https://niseko-moiwa.jp/slope/" target="_blank" rel="noreferrer">查看 Niseko Moiwa 官方 Snow Forecast ↗</a></StatusSourceToggle></div>}
            {!wxTeine && !isOfficialMoiwa && weatherState === "ready" && (
              <div className="snowfall-chart">
                {daily.map((day) => {
                  const label = forecastDayLabel(day.date);
                  return (
                    <div className="snowfall-day" key={day.date}>
                      <span>{label.replace("(", "\n(")}</span>
                      <div className="snowfall-track"><i style={{ height: `${Math.max((day.snowfall / maxSnow) * 100, day.snowfall > 0 ? 8 : 2)}%` }} /></div>
                      <strong>{day.snowfall.toFixed(1)}</strong>
                      <small>{Math.round(day.min)}°/{Math.round(day.max)}°</small>
                    </div>
                  );
                })}
              </div>
            )}
            {/* The source note folds into an ⓘ in the corner, like the map's credits. */}
            <details className="weather-source">
              <summary aria-label="資料來源">i</summary>
              <p>
                {wxTeine
                  ? "降雪資料由 Snow-Forecast 的 Sapporo Teine 682 m 預報提供。"
                  : wxAppi
                  ? `目前天氣由安比高原官方網站提供；${forecastSourceNote}`
                  : wxZaoSarukura
                  ? `目前天氣與雪場狀態由藏王猿倉官方網站提供；${forecastSourceNote}`
                  : wxSnowSapporo
                  ? `目前天氣由 Snow Sapporo 提供；${forecastSourceNote}`
                  : forecastSourceNote}
              </p>
            </details>
          </section>
        </div>

        <ResortExperienceNote
          key={noteStorageKey}
          resort={resort}
          storageKey={noteStorageKey}
        />
      </section>
    </div>
  );
}

export default ResortDetail;
