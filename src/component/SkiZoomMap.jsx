import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import maplibregl from "maplibre-gl";
import mlcontour from "maplibre-contour";
import "maplibre-gl/dist/maplibre-gl.css";
import resortLocations from "../data/resortLocations.json";

// The Japan map zoomed in: a real terrain map with every resort, and closer
// up its runs (green / red / black by difficulty) and lifts from
// OpenStreetMap (scripts/build-ski-map-data.mjs).
const TILES_URL = "https://tiles.openfreemap.org/planet";
const GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
// The drawn map's own colours, so zooming in stays on the same map.
const SEA = "#9aabbf";
const LAND = "#26473b";
const COAST = "#dcefe4";
const NAVY = "#16324f";
const DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const SKI_DATA_URL = `${import.meta.env.BASE_URL}ski-map/japan-ski.geojson`;
const AREA_DATA_URL = `${import.meta.env.BASE_URL}ski-map/japan-areas.geojson`;
const FONT = ["Noto Sans Regular"];
const BOLD = ["Noto Sans Bold"];
// Zooming out past this goes back to the drawn map of Japan.
const EXIT_ZOOM = 4.2;
// Three levels, like a piste-map app. Far: rings, and our resorts gathered
// into numbered pills. From NAMES_ZOOM: names and the runs as small coloured
// lines. From DETAIL_ZOOM: each resort's runs, lifts, chairs and gondolas.
const NAMES_ZOOM = 7.6;
const DETAIL_ZOOM = 11.5;
const difficulty = (easy, intermediate, advanced, unknown) => [
  "match", ["get", "type"],
  ["novice", "easy"], easy,
  "intermediate", intermediate,
  ["advanced", "expert", "freeride"], advanced,
  unknown,
];
// Bright runs with a white rim, to stand out on the dark green land.
const PISTE_COLORS = difficulty("#45d16a", "#ff554a", "#0d0f12", "#78b4ff");

// The base map: dark green land, grey-blue sea, pale coast and prefecture
// lines, like the drawn map of Japan. Terrain goes under the water layer.
const BASE_STYLE = {
  version: 8,
  glyphs: GLYPHS_URL,
  sources: { base: { type: "vector", url: TILES_URL } },
  layers: [
    { id: "land", type: "background", paint: { "background-color": LAND } },
    { id: "water", type: "fill", source: "base", "source-layer": "water", paint: { "fill-color": SEA } },
    { id: "coast", type: "line", source: "base", "source-layer": "water", paint: { "line-color": COAST, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 10, 1.2] } },
    { id: "rivers", type: "line", source: "base", "source-layer": "waterway", minzoom: 10, paint: { "line-color": SEA, "line-opacity": 0.7, "line-width": 1 } },
    { id: "roads", type: "line", source: "base", "source-layer": "transportation", minzoom: 9, filter: ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary"], true, false], paint: { "line-color": COAST, "line-opacity": 0.22, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.6, 15, 3] } },
    { id: "prefectures", type: "line", source: "base", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], paint: { "line-color": COAST, "line-opacity": 0.75, "line-width": 1 } },
    { id: "towns", type: "symbol", source: "base", "source-layer": "place", minzoom: 5, filter: ["match", ["get", "class"], ["city", "town"], true, false], layout: { "text-field": ["coalesce", ["get", "name:ja"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 11 }, paint: { "text-color": "#c5dbd0", "text-halo-color": LAND, "text-halo-width": 1.4 } },
  ],
};
let demSource;
const contourSource = () => {
  if (!demSource) {
    demSource = new mlcontour.DemSource({ url: DEM_URL, encoding: "terrarium", maxzoom: 13, worker: true });
    demSource.setupMaplibre(maplibregl);
  }
  return demSource;
};

const drawIcon = (size, draw) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  draw(context);
  return context.getImageData(0, 0, size, size);
};
// Every resort of ours (each has a drawing on the map of Japan) wears a heart,
// in the same white, navy-rimmed badge as the tags.
const heartIcon = () => drawIcon(52, (c) => {
  c.fillStyle = "#fff";
  c.strokeStyle = NAVY;
  c.lineWidth = 3;
  c.beginPath(); c.arc(26, 26, 23, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = NAVY;
  c.beginPath();
  c.moveTo(26, 39);
  c.bezierCurveTo(10, 28, 11, 15, 19, 15);
  c.bezierCurveTo(23, 15, 25.5, 18, 26, 20);
  c.bezierCurveTo(26.5, 18, 29, 15, 33, 15);
  c.bezierCurveTo(41, 15, 42, 28, 26, 39);
  c.fill();
});
// The white, navy-rimmed pill of the drawn map's 「北海道 30 座雪場」 tags,
// stretched around each name.
const addTagImage = (map) => map.addImage("ski-tag", drawIcon(48, (c) => {
  c.fillStyle = "#fff";
  c.strokeStyle = NAVY;
  c.lineWidth = 2.5;
  c.beginPath(); c.roundRect(2, 2, 44, 44, 22); c.fill(); c.stroke();
}), { pixelRatio: 2, stretchX: [[23, 25]], stretchY: [[23, 25]], content: [14, 8, 34, 40] });
// Lift icons sit in the same kind of badge.
const badge = (c) => {
  c.fillStyle = "#fff";
  c.strokeStyle = NAVY;
  c.lineWidth = 3;
  c.beginPath(); c.arc(32, 32, 29, 0, Math.PI * 2); c.fill(); c.stroke();
  c.translate(8, 6);
};
// A person on a chair, hung from the lift line.
const chairIcon = () => drawIcon(64, (c) => {
  badge(c);
  c.lineCap = c.lineJoin = "round";
  c.strokeStyle = c.fillStyle = NAVY;
  // The hanger, the seat's bench.
  c.lineWidth = 3;
  c.beginPath(); c.moveTo(32, 6); c.lineTo(32, 33); c.lineTo(17, 34); c.stroke();
  // The rider: body, legs, head, and the skis under them.
  c.lineWidth = 6.5;
  c.beginPath(); c.moveTo(24, 20); c.lineTo(24, 29); c.lineTo(15, 29); c.lineTo(13, 39); c.stroke();
  c.beginPath(); c.arc(23, 11, 4.5, 0, Math.PI * 2); c.fill();
  c.lineWidth = 3;
  c.beginPath(); c.moveTo(7, 45); c.lineTo(34, 37); c.stroke();
});
const tickIcon = () => drawIcon(20, (c) => {
  c.fillStyle = "#f4f1e6";
  c.fillRect(8.5, 3, 3, 14);
});

const ringIcon = (size) => drawIcon(36, (c) => {
  c.fillStyle = "#fff";
  c.beginPath(); c.arc(18, 18, size, 0, Math.PI * 2); c.fill();
  c.fillStyle = NAVY;
  c.beginPath(); c.arc(18, 18, size - 5, 0, Math.PI * 2); c.fill();
});
const gondolaIcon = () => drawIcon(64, (c) => {
  badge(c);
  c.translate(2, 2);
  c.lineCap = "round";
  c.strokeStyle = c.fillStyle = NAVY;
  c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(22, 7); c.lineTo(22, 16); c.stroke();
  c.beginPath(); c.roundRect(9, 16, 26, 24, 7); c.stroke();
  c.fillRect(14, 22, 16, 8);
});

const resortPoints = (resorts) => ({
  type: "FeatureCollection",
  features: resorts.map((resort) => ({
    type: "Feature",
    properties: { key: resort.key, name: resort.name },
    geometry: { type: "Point", coordinates: resortLocations[resort.name] },
  })),
});

const addSkiLayers = (map, resorts) => {
  const dem = contourSource();
  map.addSource("ski-dem", { type: "raster-dem", tiles: [dem.sharedDemProtocolUrl], encoding: "terrarium", tileSize: 256, maxzoom: 13, attribution: "地形 Terrain Tiles (AWS)" });
  map.addLayer({ id: "ski-hillshade", type: "hillshade", source: "ski-dem", paint: { "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 4, 0.12, 9, 0.3], "hillshade-shadow-color": "#06140e", "hillshade-highlight-color": "#5d8a75", "hillshade-accent-color": LAND } }, "water");
  map.addSource("ski-contours", {
    type: "vector",
    tiles: [dem.contourProtocolUrl({ thresholds: { 11: [100, 500], 12: [50, 200], 14: [20, 100] }, elevationKey: "ele", levelKey: "level", contourLayer: "contours" })],
    maxzoom: 15,
  });
  map.addLayer({ id: "ski-contour-lines", type: "line", source: "ski-contours", "source-layer": "contours", minzoom: 11, paint: { "line-color": COAST, "line-opacity": 0.2, "line-width": ["match", ["get", "level"], 1, 1.3, 0.6] } }, "water");
  map.addLayer({ id: "ski-contour-labels", type: "symbol", source: "ski-contours", "source-layer": "contours", minzoom: 12, filter: ["==", ["get", "level"], 1], layout: { "symbol-placement": "line", "text-field": ["to-string", ["get", "ele"]], "text-font": FONT, "text-size": 10 }, paint: { "text-color": "#a9c6b8", "text-halo-color": LAND, "text-halo-width": 1.4 } });

  map.addImage("ski-resort", heartIcon(), { pixelRatio: 2 });
  addTagImage(map);
  map.addImage("ski-ring-other", ringIcon(11), { pixelRatio: 2 });
  map.addImage("ski-chair", chairIcon(), { pixelRatio: 2 });
  map.addImage("ski-gondola", gondolaIcon(), { pixelRatio: 2 });
  map.addImage("ski-tick", tickIcon(), { pixelRatio: 2 });
  map.addSource("ski", { type: "geojson", data: SKI_DATA_URL, attribution: "雪道・纜車 © OpenStreetMap contributors" });
  const isRun = ["==", ["get", "kind"], "run"];
  const isLift = ["==", ["get", "kind"], "lift"];
  const isCabin = ["match", ["get", "type"], ["gondola", "cable_car", "mixed_lift"], true, false];
  const round = { "line-cap": "round", "line-join": "round" };
  map.addLayer({ id: "ski-run-areas", type: "fill", source: "ski", minzoom: DETAIL_ZOOM, filter: ["all", isRun, ["==", ["geometry-type"], "Polygon"]], paint: { "fill-color": PISTE_COLORS, "fill-opacity": 0.45 } });
  map.addLayer({ id: "ski-run-rims", type: "line", source: "ski", minzoom: NAMES_ZOOM, filter: isRun, layout: round, paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 2.4, 11, 4, 13, 7.5, 16, 15] } });
  map.addLayer({ id: "ski-runs", type: "line", source: "ski", minzoom: NAMES_ZOOM, filter: isRun, layout: round, paint: { "line-color": PISTE_COLORS, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.3, 11, 2.4, 13, 4.5, 16, 10] } });
  map.addLayer({ id: "ski-lifts", type: "line", source: "ski", minzoom: DETAIL_ZOOM - 1, filter: isLift, paint: { "line-color": "#f4f1e6", "line-width": ["interpolate", ["linear"], ["zoom"], 10.5, 1, 14, 2.4] } });
  map.addLayer({ id: "ski-lift-ticks", type: "symbol", source: "ski", minzoom: 12.5, filter: isLift, layout: { "symbol-placement": "line", "symbol-spacing": 45, "icon-image": "ski-tick", "icon-allow-overlap": true } });
  map.addLayer({ id: "ski-lift-icons", type: "symbol", source: "ski", minzoom: 12, filter: isLift, layout: { "symbol-placement": "line-center", "icon-image": ["case", isCabin, "ski-gondola", "ski-chair"], "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.65, 14, 0.9], "icon-rotation-alignment": "viewport", "icon-allow-overlap": true } });
  map.addLayer({ id: "ski-run-names", type: "symbol", source: "ski", minzoom: 13.5, filter: ["all", isRun, ["!=", ["get", "name"], ""]], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 11 }, paint: { "text-color": difficulty("#157a33", "#c4261c", "#0d0f12", "#2a64ad"), "text-halo-color": "#fff", "text-halo-width": 2 } });
  map.addLayer({ id: "ski-lift-names", type: "symbol", source: "ski", minzoom: 14, filter: ["all", isLift, ["!=", ["get", "name"], ""]], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 10, "text-offset": [0, 1] }, paint: { "text-color": "#f4f1e6", "text-halo-color": LAND, "text-halo-width": 2 } });

  // Names wear the drawn map's tag; where two would collide, one waits for a
  // closer zoom.
  const tag = {
    "text-font": BOLD,
    "icon-image": "ski-tag",
    "icon-text-fit": "both",
    "icon-text-fit-padding": [1, 4, 1, 4],
  };
  const names = {
    ...tag,
    "text-field": ["get", "name"],
    "text-size": 12,
    "text-variable-anchor": ["left", "right", "top", "bottom"],
    "text-radial-offset": 1.4,
    "text-justify": "auto",
  };
  const ink = { "text-color": NAVY };
  map.addSource("ski-areas", { type: "geojson", data: AREA_DATA_URL });
  // Far out the other areas' dots thin themselves so the islands still show.
  map.addLayer({ id: "ski-areas", type: "symbol", source: "ski-areas", layout: { "icon-image": "ski-ring-other", "icon-allow-overlap": ["step", ["zoom"], false, 7, true], "icon-padding": ["step", ["zoom"], 12, 7, 2] } });
  map.addLayer({ id: "ski-area-names", type: "symbol", source: "ski-areas", minzoom: NAMES_ZOOM + 1, layout: { ...names, "text-size": 11 }, paint: ink });
  // Our own resorts, gathered into one tag where they would sit on each other.
  map.addSource("ski-resorts", { type: "geojson", data: resortPoints(resorts), cluster: true, clusterRadius: 38, clusterMaxZoom: 7 });
  const single = ["!", ["has", "point_count"]];
  map.addLayer({ id: "ski-resorts", type: "symbol", source: "ski-resorts", filter: single, layout: { "icon-image": "ski-resort", "icon-size": ["interpolate", ["linear"], ["zoom"], 5, 0.8, 9, 1], "icon-allow-overlap": true } });
  map.addLayer({ id: "ski-resort-names", type: "symbol", source: "ski-resorts", filter: single, minzoom: NAMES_ZOOM, layout: names, paint: ink });
  map.addLayer({
    id: "ski-clusters",
    type: "symbol",
    source: "ski-resorts",
    filter: ["has", "point_count"],
    layout: { ...tag, "text-field": ["concat", "♥ ", ["to-string", ["get", "point_count"]]], "text-size": 13, "text-allow-overlap": true, "icon-allow-overlap": true },
    paint: ink,
  });
};

// The pinch that opens the map started on the drawn one, so it cannot reach
// this map by itself: Home passes the fingers on through these.
const gestureControl = (map) => {
  let from;
  let anchor;
  const local = ([x, y]) => {
    const box = map.getContainer().getBoundingClientRect();
    return [x - box.left, y - box.top];
  };
  return {
    // From the drawn map's place straight to a tapped spot.
    glide(view, landing) {
      map.stop();
      map.jumpTo(view);
      map.easeTo({ ...landing, duration: 900 });
    },
    // view lies over the drawn map; point is where the fingers are (client px).
    begin(view, point) {
      map.stop();
      map.jumpTo(view);
      from = view;
      anchor = map.unproject(local(point));
    },
    // Scale by the fingers' spread, keeping the spot they took hold of under them.
    pinch(scale, point) {
      map.jumpTo({ center: from.center, zoom: from.zoom + Math.log2(Math.max(scale, 1)) });
      const at = map.project(anchor);
      const [x, y] = local(point);
      map.panBy([at.x - x, at.y - y], { duration: 0 });
    },
    // Fingers lifted: glide on to at least zoom, and report where it lands.
    end(zoom) {
      const target = Math.max(map.getZoom(), zoom);
      const held = map.project(anchor);
      const middle = map.project(map.getCenter());
      const share = 1 - 2 ** (map.getZoom() - target);
      const center = map.unproject([middle.x + (held.x - middle.x) * share, middle.y + (held.y - middle.y) * share]);
      const landing = { center: [center.lng, center.lat], zoom: target };
      map.easeTo({ ...landing, duration: 350 });
      return landing;
    },
  };
};

// The built map outlives the page. Building a new one on the way back from a
// resort page takes a moment, and the small drawn map showed through meanwhile.
let kept = null;

const buildMap = (view, resorts) => {
  const node = document.createElement("div");
  node.className = "ski-zoom-map";
  // `page` is whichever mount of the component is showing the map now.
  return { node, view, resorts, map: null, page: null, ready: false, failed: false };
};

const createMap = (entry) => {
  const map = new maplibregl.Map({
    container: entry.node,
    style: BASE_STYLE,
    center: entry.view.center,
    zoom: entry.view.zoom,
    localIdeographFontFamily: '"Noto Sans TC", "Noto Sans JP", "Microsoft JhengHei", sans-serif',
    minZoom: 3.8,
    maxZoom: 16.5,
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: { compact: true },
  });
  entry.map = map;
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 90 }), "bottom-left");
  map.on("zoom", () => entry.page?.setZoomed(map.getZoom() >= NAMES_ZOOM));
  map.on("load", () => {
    // Start with the credits folded behind ⓘ, so they cover nothing.
    entry.node.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    addSkiLayers(map, entry.resorts);
    entry.ready = true;
    entry.page?.onReady();
  });
  map.on("error", () => { if (!map.isStyleLoaded() && !map.getSource("ski")) { entry.failed = true; entry.page?.setFailed(true); } });
  const spots = ["ski-resorts", "ski-resort-names", "ski-clusters", "ski-areas", "ski-area-names"];
  map.on("click", async (event) => {
    if (!map.getLayer("ski-clusters")) return;
    // A finger is wider than a ring, so look around the tap.
    const { x, y } = event.point;
    const [hit] = map.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: spots });
    if (!hit) {
      entry.page?.setPicked(null);
    } else if (hit.properties.cluster) {
      entry.page?.setPicked(null);
      const zoom = await map.getSource("ski-resorts").getClusterExpansionZoom(hit.properties.cluster_id);
      const [lng, lat] = hit.geometry.coordinates;
      map.easeTo({ center: [lng, lat], zoom: Math.max(zoom, NAMES_ZOOM + 0.4) });
      entry.page?.callbacks.onViewChange({ center: [lng, lat], zoom: Math.max(zoom, NAMES_ZOOM + 0.4) });
    } else {
      const ours = entry.resorts.find((resort) => resort.key === hit.properties.key);
      entry.page?.setPicked(ours
        ? { ...ours, center: resortLocations[ours.name] }
        : { name: hit.properties.name, center: hit.geometry.coordinates.slice() });
    }
  });
  map.on("moveend", (event) => {
    if (!event.originalEvent) return;
    if (map.getZoom() < EXIT_ZOOM) {
      entry.page?.setPicked(null);
      entry.page?.callbacks.onClose();
      return;
    }
    const { lng, lat } = map.getCenter();
    entry.page?.callbacks.onViewChange({ center: [lng, lat], zoom: map.getZoom() });
  });
};

// resorts: [{ key, name, place, to }]. view: { center: [lng, lat], zoom }.
// The map is built ahead of time and kept hidden until open, so that a pinch
// shows it at once.
export default function SkiZoomMap({ open, coverAtOnce, resorts, view, controlRef, onViewChange, onClose }) {
  const { search } = useLocation();
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const callbacks = useRef({});
  const [picked, setPicked] = useState(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef({ open, view });
  // Until the first tiles are in, the drawn map shows through, unless the page
  // opened straight on this map.
  const [ready, setReady] = useState(() => Boolean(kept?.ready));
  const [zoomed, setZoomed] = useState(view.zoom >= NAMES_ZOOM);
  useEffect(() => {
    callbacks.current = { onViewChange, onClose };
    latest.current = { open, view };
  });

  // Before the first paint, so a map already built is on screen at once.
  useLayoutEffect(() => {
    if (kept?.failed) {
      kept.map.remove();
      kept = null;
    }
    const entry = kept ?? (kept = buildMap(view, resorts));
    entry.resorts = resorts;
    const showControl = () => {
      // Opened before the map was ready: go where the pinch asked.
      if (latest.current.open) entry.map.jumpTo(latest.current.view);
      controlRef.current = gestureControl(entry.map);
      setReady(true);
    };
    entry.page = {
      setPicked,
      setFailed,
      setZoomed,
      onReady: showControl,
      callbacks: {
        onViewChange: (next) => callbacks.current.onViewChange(next),
        onClose: () => callbacks.current.onClose(),
      },
    };
    hostRef.current.prepend(entry.node);
    if (!entry.map) createMap(entry);
    mapRef.current = entry.map;
    if (entry.ready) {
      entry.map.resize();
      showControl();
      setZoomed(entry.map.getZoom() >= NAMES_ZOOM);
      entry.map.redraw();
    }
    // Leaving the page only takes the map off screen.
    return () => {
      controlRef.current = null;
      entry.page = null;
      entry.map.stop();
      entry.node.remove();
    };
    // Attached once; later view changes come from the map itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    setPicked(null);
    onClose();
  };
  // The dark style follows whichever of the card's two buttons was tapped.
  // 「雪場資訊」 leaves the page, so it waits a moment for the colour to show.
  const navigate = useNavigate();
  const [chosen, setChosen] = useState({ spot: null, button: "runs" });
  const chosenButton = chosen.spot === picked ? chosen.button : "runs";
  const leaving = useRef(0);
  useEffect(() => () => window.clearTimeout(leaving.current), [picked]);
  const showInfo = (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    setChosen({ spot: picked, button: "info" });
    window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => navigate(picked.to, { state: { mapSearch: search } }), 220);
  };
  const showRuns = () => {
    window.clearTimeout(leaving.current);
    setChosen({ spot: picked, button: "runs" });
    mapRef.current?.flyTo({ center: picked.center, zoom: 13.3, duration: 1400 });
    callbacks.current.onViewChange({ center: picked.center, zoom: 13.3 });
  };

  return (
    <div className={`ski-zoom ${open && (coverAtOnce || ready || failed) ? "is-open" : ""}`} role="dialog" aria-label="雪場地圖">
      <div className="ski-zoom-host" ref={hostRef} />
      <button type="button" className="ski-zoom-back" onClick={close}>‹ 日本全圖</button>
      {zoomed && <ul className="ski-zoom-legend" aria-label="雪道難度">
        <li className="is-easy">初級</li>
        <li className="is-intermediate">中級</li>
        <li className="is-advanced">上級</li>
        <li className="is-unknown">未標示</li>
        <li className="is-lift">纜車</li>
      </ul>}
      {failed && <p className="ski-zoom-error">地圖暫時載不到，請稍後再試。</p>}
      {picked && (
        <div className="ski-zoom-card">
          <div>
            <strong>{picked.name}</strong>
            {picked.place && <small>{picked.place}</small>}
          </div>
          <button type="button" className={chosenButton === "runs" ? "is-chosen" : undefined} onClick={showRuns}>看雪道</button>
          {picked.to && <Link to={picked.to} state={{ mapSearch: search }} className={chosenButton === "info" ? "is-chosen" : undefined} onClick={showInfo}>雪場資訊</Link>}
        </div>
      )}
    </div>
  );
}
