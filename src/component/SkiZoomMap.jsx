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
// Each run is an edge in its difficulty's colour around a pale middle.
const PISTE_EDGE = difficulty("#3f9e4c", "#d8413b", "#2b2b2d", "#5d86b8");
const PISTE_FILL = difficulty("#d9efd4", "#f7d9d6", "#b9b9bd", "#d5e2f2");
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
const chairIcon = () => drawIcon(52, (c) => {
  c.lineCap = c.lineJoin = "round";
  const figure = (color, extra) => {
    c.strokeStyle = c.fillStyle = color;
    // The hanger, the seat's back and bench.
    c.lineWidth = 3 + extra;
    c.beginPath(); c.moveTo(32, 4); c.lineTo(32, 33); c.lineTo(17, 34); c.stroke();
    // The rider: body, legs, head, and the skis under them.
    c.lineWidth = 6.5 + extra;
    c.beginPath(); c.moveTo(24, 19); c.lineTo(24, 29); c.lineTo(14, 29); c.lineTo(12, 39); c.stroke();
    c.beginPath(); c.arc(23, 10, 4.5 + extra / 2, 0, Math.PI * 2); c.fill();
    c.lineWidth = 3 + extra;
    c.beginPath(); c.moveTo(4, 46); c.lineTo(34, 37); c.stroke();
  };
  figure("#fff", 6);
  figure("#1b1b1d", 0);
});
const tickIcon = () => drawIcon(20, (c) => {
  c.fillStyle = "#333";
  c.fillRect(8.5, 3, 3, 14);
});

// A dark pill that holds the number of resorts gathered there.
const pillIcon = () => drawIcon(64, (c) => {
  c.fillStyle = "#fff";
  c.beginPath(); c.roundRect(0, 10, 64, 44, 22); c.fill();
  c.fillStyle = "#1e2329";
  c.beginPath(); c.roundRect(4, 14, 56, 36, 18); c.fill();
});
const ringIcon = (color) => drawIcon(36, (c) => {
  c.fillStyle = "#fff";
  c.beginPath(); c.arc(18, 18, 17, 0, Math.PI * 2); c.fill();
  c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 3.5;
  c.beginPath(); c.arc(18, 18, 13, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(18, 18, 6, 0, Math.PI * 2); c.fill();
});
const gondolaIcon = () => drawIcon(44, (c) => {
  c.lineJoin = c.lineCap = "round";
  c.strokeStyle = "#fff"; c.lineWidth = 9;
  c.beginPath(); c.moveTo(22, 5); c.lineTo(22, 14); c.stroke();
  c.beginPath(); c.roundRect(8, 14, 28, 26, 8); c.stroke();
  c.strokeStyle = "#222"; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(22, 5); c.lineTo(22, 14); c.stroke();
  c.fillStyle = "#fff";
  c.beginPath(); c.roundRect(8, 14, 28, 26, 8); c.fill(); c.stroke();
  c.fillStyle = "#222";
  c.fillRect(14, 21, 16, 8);
});

const resortPoints = (resorts) => ({
  type: "FeatureCollection",
  features: resorts.map((resort) => ({
    type: "Feature",
    properties: { key: resort.key, name: resort.name },
    geometry: { type: "Point", coordinates: resortLocations[resort.name] },
  })),
});

// The base map's own colours, warmed up to read like a snow map.
const tintBaseMap = (map) => {
  const paint = (layer, property, value) => map.getLayer(layer) && map.setPaintProperty(layer, property, value);
  paint("background", "background-color", "#f6f5f2");
  paint("water", "fill-color", "#b9d0e8");
  paint("waterway", "line-color", "#a9c6e3");
  ["highway_major_inner", "highway_major_subtle", "highway_motorway_inner", "highway_motorway_subtle"]
    .forEach((layer) => paint(layer, "line-color", "#efd29a"));
};

const addSkiLayers = (map, resorts) => {
  const dem = contourSource();
  tintBaseMap(map);
  const firstLabel = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
  map.addSource("ski-dem", { type: "raster-dem", tiles: [dem.sharedDemProtocolUrl], encoding: "terrarium", tileSize: 256, maxzoom: 13, attribution: "地形 Terrain Tiles (AWS)" });
  map.addLayer({ id: "ski-hillshade", type: "hillshade", source: "ski-dem", paint: { "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 5, 0.55, 9, 0.4, 12.5, 0.2], "hillshade-shadow-color": "#66728a" } }, firstLabel);
  map.addSource("ski-contours", {
    type: "vector",
    tiles: [dem.contourProtocolUrl({ thresholds: { 11: [100, 500], 12: [50, 200], 14: [20, 100] }, elevationKey: "ele", levelKey: "level", contourLayer: "contours" })],
    maxzoom: 15,
  });
  map.addLayer({ id: "ski-contour-lines", type: "line", source: "ski-contours", "source-layer": "contours", minzoom: 11, paint: { "line-color": "#8d969e", "line-opacity": 0.55, "line-width": ["match", ["get", "level"], 1, 1.4, 0.5] } }, firstLabel);
  map.addLayer({ id: "ski-contour-labels", type: "symbol", source: "ski-contours", "source-layer": "contours", minzoom: 12, filter: ["==", ["get", "level"], 1], layout: { "symbol-placement": "line", "text-field": ["to-string", ["get", "ele"]], "text-font": FONT, "text-size": 10 }, paint: { "text-color": "#66707a", "text-halo-color": "#fff", "text-halo-width": 1.2 } });

  map.addImage("ski-resort", resortIcon(), { pixelRatio: 2 });
  map.addImage("ski-pill", pillIcon(), { pixelRatio: 2 });
  map.addImage("ski-ring", ringIcon("#1e2329"), { pixelRatio: 2 });
  map.addImage("ski-ring-other", ringIcon("#8b939c"), { pixelRatio: 2 });
  map.addImage("ski-chair", chairIcon(), { pixelRatio: 2 });
  map.addImage("ski-gondola", gondolaIcon(), { pixelRatio: 2 });
  map.addImage("ski-tick", tickIcon(), { pixelRatio: 2 });
  map.addSource("ski", { type: "geojson", data: SKI_DATA_URL, attribution: "雪道・纜車 © OpenStreetMap contributors" });
  const isRun = ["==", ["get", "kind"], "run"];
  const isLift = ["==", ["get", "kind"], "lift"];
  const isCabin = ["match", ["get", "type"], ["gondola", "cable_car", "mixed_lift"], true, false];
  const round = { "line-cap": "round", "line-join": "round" };
  map.addLayer({ id: "ski-run-areas", type: "fill", source: "ski", minzoom: DETAIL_ZOOM, filter: ["all", isRun, ["==", ["geometry-type"], "Polygon"]], paint: { "fill-color": PISTE_FILL, "fill-opacity": 0.55 } });
  map.addLayer({ id: "ski-run-edges", type: "line", source: "ski", minzoom: NAMES_ZOOM, filter: isRun, layout: round, paint: { "line-color": PISTE_EDGE, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.6, 11, 3, 13, 8, 16, 17] } });
  map.addLayer({ id: "ski-run-middles", type: "line", source: "ski", minzoom: DETAIL_ZOOM, filter: isRun, layout: round, paint: { "line-color": PISTE_FILL, "line-width": ["interpolate", ["linear"], ["zoom"], 11.5, 1.4, 13, 4.6, 16, 12] } });
  map.addLayer({ id: "ski-lifts", type: "line", source: "ski", minzoom: DETAIL_ZOOM - 1, filter: isLift, paint: { "line-color": "#2b2b2d", "line-width": ["interpolate", ["linear"], ["zoom"], 10.5, 0.7, 14, 1.6] } });
  map.addLayer({ id: "ski-lift-ticks", type: "symbol", source: "ski", minzoom: 12.5, filter: isLift, layout: { "symbol-placement": "line", "symbol-spacing": 45, "icon-image": "ski-tick", "icon-allow-overlap": true } });
  map.addLayer({ id: "ski-lift-icons", type: "symbol", source: "ski", minzoom: 12, filter: isLift, layout: { "symbol-placement": "line-center", "icon-image": ["case", isCabin, "ski-gondola", "ski-chair"], "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.85, 14, 1.25], "icon-rotation-alignment": "viewport", "icon-allow-overlap": true } });
  map.addLayer({ id: "ski-run-names", type: "symbol", source: "ski", minzoom: 13.5, filter: ["all", isRun, ["!=", ["get", "name"], ""]], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 11 }, paint: { "text-color": PISTE_EDGE, "text-halo-color": "#fff", "text-halo-width": 2 } });
  map.addLayer({ id: "ski-lift-names", type: "symbol", source: "ski", minzoom: 14, filter: ["all", isLift, ["!=", ["get", "name"], ""]], layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 10, "text-offset": [0, 1] }, paint: { "text-color": "#333", "text-halo-color": "#fff", "text-halo-width": 2 } });

  const names = {
    "text-field": ["step", ["zoom"], "", NAMES_ZOOM, ["get", "name"]],
    "text-font": BOLD,
    "text-size": 13,
    "text-variable-anchor": ["left", "right", "top", "bottom"],
    "text-radial-offset": 1.1,
    "text-justify": "auto",
    "text-optional": true,
  };
  const halo = { "text-color": "#1e2329", "text-halo-color": "#fff", "text-halo-width": 2 };
  map.addSource("ski-areas", { type: "geojson", data: AREA_DATA_URL });
  map.addLayer({ id: "ski-areas", type: "symbol", source: "ski-areas", layout: { ...names, "icon-image": "ski-ring-other", "icon-size": ["interpolate", ["linear"], ["zoom"], 5, 0.75, 9, 1], // Far out they thin themselves so the islands still show.
      "icon-allow-overlap": ["step", ["zoom"], false, 7, true], "icon-padding": ["step", ["zoom"], 12, 7, 2], "text-size": 12 }, paint: halo });
  // Our own resorts, gathered into a pill where they would sit on each other.
  map.addSource("ski-resorts", { type: "geojson", data: resortPoints(resorts), cluster: true, clusterRadius: 38, clusterMaxZoom: 7 });
  map.addLayer({
    id: "ski-resorts",
    type: "symbol",
    source: "ski-resorts",
    filter: ["!", ["has", "point_count"]],
    layout: {
      ...names,
      "icon-image": ["step", ["zoom"], "ski-ring", DETAIL_ZOOM, "ski-resort"],
      "icon-allow-overlap": true,
    },
    paint: halo,
  });
  map.addLayer({
    id: "ski-clusters",
    type: "symbol",
    source: "ski-resorts",
    filter: ["has", "point_count"],
    layout: { "icon-image": "ski-pill", "icon-allow-overlap": true, "text-field": ["get", "point_count_abbreviated"], "text-font": BOLD, "text-size": 14, "text-allow-overlap": true },
    paint: { "text-color": "#fff" },
  });
};

// resorts: [{ key, name, place, to }]. view: { center: [lng, lat], zoom }.
export default function SkiZoomMap({ resorts, view, onViewChange, onClose }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const callbacks = useRef({});
  const [picked, setPicked] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(view.zoom >= NAMES_ZOOM);
  useEffect(() => {
    callbacks.current = { onViewChange, onClose };
  });

  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URL,
      center: view.center,
      zoom: Math.max(view.zoom - 1.2, EXIT_ZOOM + 0.2),
      minZoom: 3.8,
      maxZoom: 16.5,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 90 }), "bottom-left");
    map.on("zoom", () => setZoomed(map.getZoom() >= NAMES_ZOOM));
    map.on("load", () => {
      // Start with the credits folded behind ⓘ, so they cover nothing.
      containerRef.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      addSkiLayers(map, resorts);
      map.easeTo({ zoom: view.zoom, duration: 500 });
    });
    map.on("error", () => { if (!map.isStyleLoaded() && !map.getSource("ski")) setFailed(true); });
    const spots = ["ski-resorts", "ski-clusters", "ski-areas"];
    map.on("click", async (event) => {
      if (!map.getLayer("ski-clusters")) return;
      // A finger is wider than a ring, so look around the tap.
      const { x, y } = event.point;
      const [hit] = map.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: spots });
      if (!hit) {
        setPicked(null);
      } else if (hit.properties.cluster) {
        setPicked(null);
        const zoom = await map.getSource("ski-resorts").getClusterExpansionZoom(hit.properties.cluster_id);
        const [lng, lat] = hit.geometry.coordinates;
        map.easeTo({ center: [lng, lat], zoom: Math.max(zoom, NAMES_ZOOM + 0.4) });
        callbacks.current.onViewChange({ center: [lng, lat], zoom: Math.max(zoom, NAMES_ZOOM + 0.4) });
      } else {
        const ours = resorts.find((resort) => resort.key === hit.properties.key);
        setPicked(ours
          ? { ...ours, center: resortLocations[ours.name] }
          : { name: hit.properties.name, center: hit.geometry.coordinates.slice() });
      }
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
    mapRef.current?.flyTo({ center: picked.center, zoom: 13.3, duration: 1400 });
    callbacks.current.onViewChange({ center: picked.center, zoom: 13.3 });
  };

  return (
    <div className="ski-zoom" role="dialog" aria-label="雪場地圖">
      <div className="ski-zoom-map" ref={containerRef} />
      <button type="button" className="ski-zoom-back" onClick={onClose}>‹ 日本全圖</button>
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
          <button type="button" onClick={showRuns}>看雪道</button>
          {picked.to && <Link to={picked.to}>雪場資訊</Link>}
        </div>
      )}
    </div>
  );
}
