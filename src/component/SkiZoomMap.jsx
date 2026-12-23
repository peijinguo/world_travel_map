import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import maplibregl from "maplibre-gl";
import mlcontour from "maplibre-contour";
import "maplibre-gl/dist/maplibre-gl.css";
import resortLocations from "../data/resortLocations.json";

// The Japan map zoomed in: a real terrain map with every resort, and closer
// up its runs (green / red / black by difficulty) and lifts from
// OpenStreetMap (scripts/build-ski-map-data.mjs).
const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const SKI_DATA_URL = `${import.meta.env.BASE_URL}ski-map/japan-ski.geojson`;
const FONT = ["Noto Sans Regular"];
// Zooming out past this goes back to the drawn map of Japan.
const EXIT_ZOOM = 4.6;
const PISTE_COLORS = [
  "match", ["get", "type"],
  ["novice", "easy"], "#2e9e4f",
  "intermediate", "#e0352f",
  ["advanced", "expert", "freeride"], "#1d1d1f",
  "#8795a3",
];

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
// Blue square with a skier, like the resort sign on trail maps.
const resortIcon = () => drawIcon(52, (c) => {
  c.fillStyle = "#fff";
  c.beginPath(); c.roundRect(0, 0, 52, 52, 12); c.fill();
  c.fillStyle = "#35679f";
  c.beginPath(); c.roundRect(3, 3, 46, 46, 9); c.fill();
  c.fillStyle = c.strokeStyle = "#fff";
  c.beginPath(); c.arc(31, 14, 5, 0, Math.PI * 2); c.fill();
  c.lineWidth = 4.5; c.lineCap = c.lineJoin = "round";
  c.beginPath(); c.moveTo(27, 21); c.lineTo(20, 28); c.lineTo(29, 32); c.lineTo(25, 39); c.stroke();
  c.beginPath(); c.moveTo(27, 21); c.lineTo(36, 27); c.stroke();
  c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(11, 35); c.lineTo(40, 44); c.stroke();
});
// A person on a chair, hung from the lift line.
const chairIcon = () => drawIcon(44, (c) => {
  c.lineCap = c.lineJoin = "round";
  const figure = (color, width) => {
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = width;
    c.beginPath(); c.moveTo(27, 5); c.lineTo(27, 29); c.lineTo(10, 34); c.stroke();
    c.beginPath(); c.moveTo(18, 17); c.lineTo(19, 27); c.lineTo(10, 27); c.lineTo(8, 37); c.stroke();
    c.beginPath(); c.arc(17, 10, width > 5 ? 6 : 4, 0, Math.PI * 2); c.fill();
  };
  figure("#fff", 9);
  figure("#222", 3.5);
});
const tickIcon = () => drawIcon(20, (c) => {
  c.fillStyle = "#333";
  c.fillRect(8.5, 3, 3, 14);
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
  const firstLabel = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
  map.addSource("ski-dem", { type: "raster-dem", tiles: [dem.sharedDemProtocolUrl], encoding: "terrarium", tileSize: 256, maxzoom: 13, attribution: "地形 Terrain Tiles (AWS)" });
  map.addLayer({ id: "ski-hillshade", type: "hillshade", source: "ski-dem", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#66707a" } }, firstLabel);
  map.addSource("ski-contours", {
    type: "vector",
    tiles: [dem.contourProtocolUrl({ thresholds: { 11: [100, 500], 12: [50, 200], 14: [20, 100] }, elevationKey: "ele", levelKey: "level", contourLayer: "contours" })],
    maxzoom: 15,
  });
  map.addLayer({ id: "ski-contour-lines", type: "line", source: "ski-contours", "source-layer": "contours", minzoom: 11, paint: { "line-color": "#8d969e", "line-opacity": 0.5, "line-width": ["match", ["get", "level"], 1, 1.2, 0.5] } }, firstLabel);
  map.addLayer({ id: "ski-contour-labels", type: "symbol", source: "ski-contours", "source-layer": "contours", minzoom: 12, filter: ["==", ["get", "level"], 1], layout: { "symbol-placement": "line", "text-field": ["to-string", ["get", "ele"]], "text-font": FONT, "text-size": 10 }, paint: { "text-color": "#66707a", "text-halo-color": "#fff", "text-halo-width": 1.2 } });

  map.addImage("ski-resort", resortIcon(), { pixelRatio: 2 });
  map.addImage("ski-chair", chairIcon(), { pixelRatio: 2 });
  map.addImage("ski-tick", tickIcon(), { pixelRatio: 2 });
  map.addSource("ski", { type: "geojson", data: SKI_DATA_URL, attribution: "雪道・纜車 © OpenStreetMap contributors" });
  const isRun = ["==", ["get", "kind"], "run"];
  const isLift = ["==", ["get", "kind"], "lift"];
  const round = { "line-cap": "round", "line-join": "round" };
  map.addLayer({ id: "ski-run-areas", type: "fill", source: "ski", minzoom: 10, filter: ["all", isRun, ["==", ["geometry-type"], "Polygon"]], paint: { "fill-color": PISTE_COLORS, "fill-opacity": 0.22 } });
  map.addLayer({ id: "ski-run-casing", type: "line", source: "ski", minzoom: 10, filter: isRun, layout: round, paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 13, 6, 16, 12] } });
  map.addLayer({ id: "ski-runs", type: "line", source: "ski", minzoom: 10, filter: isRun, layout: round, paint: { "line-color": PISTE_COLORS, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.2, 13, 3.5, 16, 7] } });
  map.addLayer({ id: "ski-lifts", type: "line", source: "ski", minzoom: 10, filter: isLift, paint: { "line-color": "#333", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.8, 14, 1.8] } });
  map.addLayer({ id: "ski-lift-ticks", type: "symbol", source: "ski", minzoom: 12.5, filter: isLift, layout: { "symbol-placement": "line", "symbol-spacing": 45, "icon-image": "ski-tick", "icon-allow-overlap": true } });
  map.addLayer({ id: "ski-lift-chairs", type: "symbol", source: "ski", minzoom: 12, filter: isLift, layout: { "symbol-placement": "line-center", "icon-image": "ski-chair", "icon-rotation-alignment": "viewport" } });
  map.addLayer({ id: "ski-run-names", type: "symbol", source: "ski", minzoom: 13.5, filter: ["all", isRun, ["!=", ["get", "name"], ""]], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 11 }, paint: { "text-color": PISTE_COLORS, "text-halo-color": "#fff", "text-halo-width": 2 } });
  map.addLayer({ id: "ski-lift-names", type: "symbol", source: "ski", minzoom: 14, filter: ["all", isLift, ["!=", ["get", "name"], ""]], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 10, "text-offset": [0, 1] }, paint: { "text-color": "#333", "text-halo-color": "#fff", "text-halo-width": 2 } });

  map.addSource("ski-resorts", { type: "geojson", data: resortPoints(resorts) });
  map.addLayer({
    id: "ski-resorts",
    type: "symbol",
    source: "ski-resorts",
    layout: {
      "icon-image": "ski-resort",
      "icon-size": ["interpolate", ["linear"], ["zoom"], 6, 0.75, 10, 1],
      "icon-allow-overlap": true,
      "text-field": ["get", "name"],
      "text-font": FONT,
      "text-size": 12,
      "text-variable-anchor": ["top", "bottom", "left", "right"],
      "text-radial-offset": 1.3,
      "text-optional": true,
    },
    paint: { "text-color": "#16324f", "text-halo-color": "#fff", "text-halo-width": 2 },
  });
};

// resorts: [{ key, name, place, to }]. view: { center: [lng, lat], zoom }.
export default function SkiZoomMap({ resorts, view, onViewChange, onClose }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const callbacks = useRef({});
  const [picked, setPicked] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    callbacks.current = { onViewChange, onClose };
  });

  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URL,
      center: view.center,
      zoom: Math.max(view.zoom - 1.2, EXIT_ZOOM + 0.2),
      minZoom: 4,
      maxZoom: 16.5,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.on("load", () => {
      // Start with the credits folded behind ⓘ, so they cover nothing.
      containerRef.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      addSkiLayers(map, resorts);
      map.easeTo({ zoom: view.zoom, duration: 500 });
    });
    map.on("error", () => { if (!map.isStyleLoaded() && !map.getSource("ski")) setFailed(true); });
    map.on("click", "ski-resorts", (event) => {
      const key = event.features[0].properties.key;
      setPicked(resorts.find((resort) => resort.key === key) ?? null);
    });
    map.on("click", (event) => {
      if (map.getLayer("ski-resorts") && !map.queryRenderedFeatures(event.point, { layers: ["ski-resorts"] }).length) setPicked(null);
    });
    map.on("moveend", (event) => {
      if (!event.originalEvent) return;
      if (map.getZoom() < EXIT_ZOOM) {
        callbacks.current.onClose();
        return;
      }
      const { lng, lat } = map.getCenter();
      callbacks.current.onViewChange({ center: [lng, lat], zoom: map.getZoom() });
    });
    // The map is built once; later view changes come from the map itself.
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showRuns = () => {
    mapRef.current?.flyTo({ center: resortLocations[picked.name], zoom: 13.3, duration: 1400 });
    callbacks.current.onViewChange({ center: resortLocations[picked.name], zoom: 13.3 });
  };

  return (
    <div className="ski-zoom" role="dialog" aria-label="雪場地圖">
      <div className="ski-zoom-map" ref={containerRef} />
      <button type="button" className="ski-zoom-back" onClick={onClose}>‹ 日本全圖</button>
      <ul className="ski-zoom-legend" aria-label="雪道難度">
        <li className="is-easy">初級</li>
        <li className="is-intermediate">中級</li>
        <li className="is-advanced">上級</li>
        <li className="is-unknown">未標示</li>
        <li className="is-lift">纜車</li>
      </ul>
      {failed && <p className="ski-zoom-error">地圖暫時載不到，請稍後再試。</p>}
      {picked && (
        <div className="ski-zoom-card">
          <div>
            <strong>{picked.name}</strong>
            <small>{picked.place}</small>
          </div>
          <button type="button" onClick={showRuns}>看雪道</button>
          <Link to={picked.to}>雪場資訊</Link>
        </div>
      )}
    </div>
  );
}
