import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import HandDrawnMotif from "../../component/HandDrawnMotif";
import HomeWaves from "../../component/HomeWaves";
import resortLocations from "../../data/resortLocations.json";
import { snowForecasts } from "../../data/snowForecasts";
import { snowTowns } from "../../data/snowTowns";
import { japanPrefecturePaths, municipalityPaths } from "../../municipalityPaths";
import { saveMapMarkerOffsets, subscribeMapMarkerOffsets } from "../../services/firebase";

// Calibrated to the geographic extent of the source SVG. Town anchors are
// derived from real latitude/longitude instead of hand-positioned pixels.
const projectLocation = (latitude, longitude) => ({
  x: 1090 + (longitude - 129) * 25.1,
  y: 1320 + (45.52 - latitude) * 34,
});


// Marker art and labels occupy more room than the geographic point beneath
// them. Resolve the final visual positions once so nearby municipalities stay
// individually selectable instead of overlapping each other.
const separateMarkerPositions = (towns, minimumDistance = 102) => {
  const positions = towns.map((town) => {
    const location = projectLocation(town.latitude, town.longitude);
    return {
      id: town.id,
      pinned: Boolean(town.pinVisual),
      anchorX: location.x,
      anchorY: location.y,
      x: location.x + (town.visualX ?? 0),
      y: location.y + (town.visualY ?? 0),
    };
  });

  for (let iteration = 0; iteration < 120; iteration += 1) {
    let moved = false;
    for (let first = 0; first < positions.length; first += 1) {
      for (let second = first + 1; second < positions.length; second += 1) {
        const a = positions[first];
        const b = positions[second];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 1;
        if (distance >= minimumDistance || (a.pinned && b.pinned)) continue;

        // Pinned markers were hand-placed in open water; push their
        // neighbours the whole way instead of nudging them back onto land.
        const shift = minimumDistance - distance;
        const shareA = a.pinned ? 0 : b.pinned ? 1 : 0.5;
        const unitX = dx / distance;
        const unitY = dy / distance;
        a.x -= unitX * shift * shareA;
        a.y -= unitY * shift * shareA;
        b.x += unitX * shift * (1 - shareA);
        b.y += unitY * shift * (1 - shareA);
        moved = true;
      }
    }
    if (!moved) break;
  }

  return new Map(positions.map((position) => [position.id, {
    x: position.x - position.anchorX,
    y: position.y - position.anchorY,
  }]));
};

const markerPositions = separateMarkerPositions(snowTowns);

// Wide screens show the map's own area and let the icons spill out of the svg
// box. Phones size the svg to hold every icon (where it stands on every
// screen) and its name tag instead: Safari only answers taps inside an svg's
// box, so icons outside it could not be tapped.
const DESKTOP_VIEWBOX = "1005.5 1288 570 755";
// Japan's outline, grown to take in every icon (half an icon around it) and
// the name tag under it.
// With no icons shown (the bare map), it is just Japan, so the map fills the screen.
// Land bounds of the whole of Japan and of each island the map can zoom to.
const JAPAN_BOUNDS = [1104, 1320, 1512, 1814];
const regionBounds = {
  hokkaido: [1360, 1320, 1512, 1460],
  honshu: [1137, 1455, 1418, 1731],
};
// How each island's view is placed, tuned on the user's phone:
// landPull 0 centres land + icons as one group, 1 centres the land alone;
// topRoom adds map units above the group, moving it down.
const regionView = {
  hokkaido: { landPull: 0.5, topRoom: 0 },
  honshu: { landPull: 0, topRoom: 14 },
};
// Zoomed to one island on a phone, icons shrink and pull in by this much, so
// the island itself gets most of the screen.
const ISLAND_ICON_SCALE = 0.5;
// Icons themselves shrink less than their offsets, so they stay easy to see.
const ISLAND_ICON_SIZE = 0.68;
// Inside an island on a phone, every icon is this many screen pixels on its
// longer side, whichever island it is (their boxes differ in size).
const ISLAND_ICON_PX = 35;
// Every map icon is drawn so its longer side is this many map units, whatever
// the motif's own drawing size, so all icons look equally big.
const MARKER_ICON_SIZE = 40;
function FittedMotif({ type }) {
  const ref = useRef(null);
  const [fit, setFit] = useState(null);
  useLayoutEffect(() => {
    const art = ref.current?.querySelector(".hand-motif > g");
    if (!art?.getBBox) return;
    const box = art.getBBox();
    if (!box.width || !box.height) return;
    // The motif's 48-unit drawing is centred on 0,0 (x = y = -24).
    setFit({
      k: MARKER_ICON_SIZE / Math.max(box.width, box.height),
      cx: box.x + box.width / 2 - 24,
      cy: box.y + box.height / 2 - 24,
    });
  }, [type]);
  return (
    <g transform={fit ? `scale(${fit.k}) translate(${-fit.cx} ${-fit.cy})` : undefined} ref={ref}>
      <HandDrawnMotif type={type} className="marker-motif" />
    </g>
  );
}
const phoneViewBox = (offsetFor, towns, bounds = JAPAN_BOUNDS, scale = 1, size = 1, view = null) => {
  let [x0, y0, x1, y1] = bounds;
  if (!towns.length) return [x0 - 8, y0 - 8, x1 - x0 + 16, y1 - y0 + 16].join(" ");
  towns.forEach((town) => {
    const anchor = projectLocation(town.latitude, town.longitude);
    const offset = offsetFor(town.id);
    const x = anchor.x + offset.x * scale;
    const y = anchor.y + offset.y * scale;
    x0 = Math.min(x0, x - 32 * size);
    x1 = Math.max(x1, x + 32 * size);
    y0 = Math.min(y0, y - 32 * size);
    y1 = Math.max(y1, y + 32 * size);
  });
  // On an island, the screen's middle sits between the middle of the whole
  // group (land and icons) and the middle of the land, by view.landPull.
  if (view) {
    const recentre = (lo, hi, landLo, landHi) => {
      const centre = (lo + hi) / 2 + ((landLo + landHi) / 2 - (lo + hi) / 2) * view.landPull;
      const half = Math.max(centre - lo, hi - centre);
      return [centre - half, centre + half];
    };
    [x0, x1] = recentre(x0, x1, bounds[0], bounds[2]);
    [y0, y1] = recentre(y0, y1, bounds[1], bounds[3]);
    y0 -= view.topRoom;
  }
  const pad = 3 * scale;
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad].map((n) => Math.round(n * 10) / 10).join(" ");
};
// Tapping the land lists every resort of that island under the map.
// Prefecture ids are JIS codes: 01 is Hokkaido, 02-35 are on Honshu.
const mapRegions = {
  hokkaido: { name: "北海道", kana: "HOKKAIDO", note: "粉雪與北國小鎮" },
  honshu: { name: "本州", kana: "HONSHU", note: "東北到信越的雪國" },
};
const regionOfPrefecture = (id) => {
  const code = Number(id);
  if (code === 1) return "hokkaido";
  if (code >= 2 && code <= 35) return "honshu";
  return null;
};
// 「今日推薦」: the map's resorts with the most snow forecast for the next
// 24 hours (the first three periods of snow-forecast.com's 6-day forecast).
const regionOfTown = (town) => (town.prefecture === "北海道" ? "hokkaido" : "honshu");
const todayPicks = (() => {
  const seen = new Set();
  const picks = [];
  snowTowns.forEach((town) => {
    town.resorts.forEach((resort, index) => {
      const slug = snowForecasts.resorts?.[`${town.id}/${index}`];
      const periods = slug && snowForecasts.forecasts?.[slug]?.periods;
      if (!periods || seen.has(slug)) return;
      seen.add(slug);
      const sum = (count) => periods.slice(0, count).reduce((total, period) => total + (Number(period.snowfall) || 0), 0);
      picks.push({ key: `${town.id}/${index}`, town, index, resort, snow: Math.round(sum(3)), later: sum(6) });
    });
  });
  // Ranked per island (user's choice), one resort per town, so each island's
  // three picks are three different places.
  const towns = new Set();
  const ranked = picks
    .sort((a, b) => b.snow - a.snow || b.later - a.later)
    .filter((pick) => !towns.has(pick.town.id) && towns.add(pick.town.id));
  return ["hokkaido", "honshu"].map((id) => ({
    id,
    picks: ranked.filter((pick) => regionOfTown(pick.town) === id).slice(0, 3),
  })).filter((group) => group.picks.length);
})();
// Two fingers spread on the drawn map (or a trackpad pinch) swap in the real
// terrain map with every resort, its runs and lifts.
const SkiZoomMap = lazy(() => import("../../component/SkiZoomMap"));
const zoomResorts = snowTowns.flatMap((town) => town.resorts
  .map((name, index) => ({
    key: `${town.id}/${index}`,
    name,
    place: `${town.prefecture} · ${town.name}`,
    to: `/resorts/${town.id}/${index}`,
  }))
  .filter((resort) => resortLocations[resort.name]));
const PINCH_ZOOM = 5.7;
// Opens where the fingers were; over open sea, on the nearest resort instead.
const zoomViewAt = (svg, clientX, clientY) => {
  const matrix = svg?.getScreenCTM();
  if (!matrix) return { center: [141.35, 43.06], zoom: PINCH_ZOOM };
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  // projectLocation, backwards.
  const lng = 129 + (point.x - 1090) / 25.1;
  const lat = 45.52 - (point.y - 1320) / 34;
  const distance = ([x, y]) => Math.hypot((x - lng) * 0.75, y - lat);
  const nearest = zoomResorts
    .map((resort) => resortLocations[resort.name])
    .sort((a, b) => distance(a) - distance(b))[0];
  return { center: distance(nearest) < 2.5 ? [lng, lat] : nearest, zoom: PINCH_ZOOM };
};
// The bare map wears the zoomed map's hearts, as at its widest: resorts too
// close to tell apart gather into one 「♥ 4」, placed in their middle.
const HEART_REACH = 40; // map units, about the width of a tag
const homeHearts = (() => {
  const groups = [];
  zoomResorts.forEach((resort) => {
    const [lng, lat] = resortLocations[resort.name];
    const { x, y } = projectLocation(lat, lng);
    const distance = (group) => Math.hypot(group.x - x, group.y - y);
    const group = groups.filter((candidate) => distance(candidate) < HEART_REACH).sort((first, second) => distance(first) - distance(second))[0];
    if (!group) {
      groups.push({ key: resort.key, name: resort.name, count: 1, x, y, lng, lat });
      return;
    }
    group.count += 1;
    group.x += (x - group.x) / group.count;
    group.y += (y - group.y) / group.count;
    group.lng += (lng - group.lng) / group.count;
    group.lat += (lat - group.lat) / group.count;
  });
  return groups;
})();

// The zoomed map's view that lies exactly over the drawn map, for a seamless
// start: the same place at the window's middle, at the same size.
const drawnMapView = (svg) => {
  const matrix = svg?.getScreenCTM();
  if (!matrix) return null;
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-height")) || 72;
  const middle = new DOMPoint(window.innerWidth / 2, (top + window.innerHeight) / 2).matrixTransform(matrix.inverse());
  return {
    center: [129 + (middle.x - 1090) / 25.1, 45.52 - (middle.y - 1320) / 34],
    // The drawing is 25.1 units a degree; the web map 512 x 2^zoom px around.
    zoom: Math.log2((Math.abs(matrix.a) * 25.1 * 360) / 512),
  };
};
// The open view lives in the address, so 「返回」 from a resort page reopens it.
const readZoomView = (value) => {
  const [lng, lat, zoom] = (value ?? "").split(",").map(Number);
  return [lng, lat, zoom].every(Number.isFinite) && value ? { center: [lng, lat], zoom } : null;
};

// Icon positions the owner dragged in 「調整位置」 mode, kept on this device too
// so the map opens with them before the cloud answers.
const MARKER_OFFSETS_KEY = "japan-map-marker-offsets";
const readCachedOffsets = () => {
  try {
    return JSON.parse(window.localStorage.getItem(MARKER_OFFSETS_KEY)) ?? {};
  } catch {
    return {};
  }
};
const defaultOffset = (id) => markerPositions.get(id) ?? { x: 0, y: 0 };
const PHONE_QUERY = "(max-width: 760px)";

const usePhoneLayout = () => {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const update = () => setPhone(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
};

function Home() {
  // A resort page's 「返回北海道／本州」 opens the map on that island, with the
  // town the resort belongs to still picked (?region=…&town=…).
  const [searchParams, setSearchParams] = useSearchParams();
  const [openingTown] = useState(() => snowTowns.find((town) => town.id === searchParams.get("town")) ?? null);
  const [activeId, setActiveId] = useState(openingTown?.id ?? null);
  // A clicked town stays on the card while the mouse passes over other towns;
  // until one is clicked, hovering previews each town. Clicking the pinned
  // town again lets hovering take over again.
  const [pinnedId, setPinnedId] = useState(openingTown?.id ?? null);
  // While another town is pinned, the town under the mouse gets a copy drawn
  // on top of every marker. Moving the hovered marker itself in the DOM would
  // drop its :hover and pointer state, so it stays put and the copy shows.
  const [hoverId, setHoverId] = useState(null);
  const zoomView = readZoomView(searchParams.get("map"));
  // Opened straight on the zoomed map (back from a resort page, or a reload):
  // the drawn map must not show first while the zoomed one is still loading.
  const [arrivedZoomed] = useState(() => Boolean(zoomView));
  const saveZoomView = (view) => setSearchParams((params) => {
    if (view) params.set("map", [...view.center, view.zoom].map((n) => n.toFixed(4)).join(","));
    else params.delete("map");
    return params;
  }, { replace: true });
  const [regionId, setRegionId] = useState(() => {
    if (openingTown) return regionOfTown(openingTown);
    const region = searchParams.get("region");
    return mapRegions[region] ? region : null;
  });
  // The picked town stays in the address too, so the browser's own back (or an
  // iPhone swipe) from a resort page also returns to it.
  useEffect(() => {
    if ((searchParams.get("town") ?? null) === pinnedId) return;
    setSearchParams((params) => {
      if (pinnedId) {
        params.set("town", pinnedId);
        params.set("region", regionId);
      } else {
        params.delete("town");
        if (regionId) params.set("region", regionId);
        else params.delete("region");
      }
      return params;
    }, { replace: true });
    // Only a change of the picked town or island writes the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedId, regionId]);
  // The resort page may have been scrolled far down; come back to the map.
  useLayoutEffect(() => {
    if (openingTown) window.scrollTo({ top: 0, behavior: "instant" });
  }, [openingTown]);
  const pickRegion = (id) => {
    if (!id || editing) return;
    setActiveId(null);
    setPinnedId(null);
    setRegionId(id);
  };
  const preview = (id) => {
    if (!pinnedId && !editing) setActiveId(id);
  };
  // 「調整位置」 mode: drag icons, then save them for every device.
  const [savedOffsets, setSavedOffsets] = useState(readCachedOffsets);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [saveState, setSaveState] = useState("");
  const dragRef = useRef(null);
  const [draggingId, setDraggingId] = useState(null);
  const svgRef = useRef(null);
  useEffect(() => subscribeMapMarkerOffsets((offsets) => {
    setSavedOffsets(offsets);
    window.localStorage.setItem(MARKER_OFFSETS_KEY, JSON.stringify(offsets));
  }), []);
  const savedOffsetFor = (id) => savedOffsets[id] ?? defaultOffset(id);
  const offsetFor = (id) => (editing ? draft[id] : undefined) ?? savedOffsetFor(id);
  // The phone's view box follows the saved icons, not the ones being dragged,
  // so the map does not shift under the finger.
  const phoneBox = useMemo(
    () => phoneViewBox(
      (id) => savedOffsets[id] ?? defaultOffset(id),
      regionId ? snowTowns.filter((town) => regionOfTown(town) === regionId) : [],
      regionId ? regionBounds[regionId] : JAPAN_BOUNDS,
      regionId ? ISLAND_ICON_SCALE : 1,
      regionId ? ISLAND_ICON_SIZE : 1,
      regionId ? regionView[regionId] : null,
    ),
    [savedOffsets, editing, regionId],
  );
  const startEditing = () => {
    setDraft({});
    setSaveState("");
    setActiveId(null);
    setPinnedId(null);
    setHoverId(null);
    setEditing(true);
  };
  // Arranging happens inside one island, so only that island's icons reset.
  const resetAll = () => setDraft(Object.fromEntries(snowTowns.filter((town) => regionOfTown(town) === regionId).map((town) => [town.id, defaultOffset(town.id)])));
  const saveEditing = async () => {
    const merged = {};
    snowTowns.forEach((town) => {
      const offset = offsetFor(town.id);
      const fallback = defaultOffset(town.id);
      if (Math.round(offset.x) !== Math.round(fallback.x) || Math.round(offset.y) !== Math.round(fallback.y)) {
        merged[town.id] = { x: Math.round(offset.x), y: Math.round(offset.y) };
      }
    });
    setSaveState("saving");
    try {
      await saveMapMarkerOffsets(merged);
      setSavedOffsets(merged);
      window.localStorage.setItem(MARKER_OFFSETS_KEY, JSON.stringify(merged));
      setEditing(false);
      setSaveState("");
    } catch {
      setSaveState("failed");
    }
  };
  const startDrag = (event, id) => {
    if (!editing || !svgRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const svg = svgRef.current;
    const box = svg.viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    // Screen pixels per map unit ("meet" fits the view box inside the svg).
    // Icons are drawn smaller inside an island, so a drag moves the saved
    // offset by more map units than the finger travels.
    const scale = Math.min(rect.width / box.width, rect.height / box.height) * iconScale;
    dragRef.current = { id, startX: event.clientX, startY: event.clientY, origin: offsetFor(id), scale };
    svg.setPointerCapture?.(event.pointerId);
    setDraggingId(id);
  };
  const moveDrag = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    event.preventDefault();
    const x = drag.origin.x + (event.clientX - drag.startX) / drag.scale;
    const y = drag.origin.y + (event.clientY - drag.startY) / drag.scale;
    setDraft((current) => ({ ...current, [drag.id]: { x, y } }));
  };
  const endDrag = () => {
    dragRef.current = null;
    setDraggingId(null);
  };
  const showAllJapan = () => {
    setRegionId(null);
    setActiveId(null);
    setPinnedId(null);
  };
  const pick = (id) => {
    if (editing) return;
    const town = snowTowns.find((candidate) => candidate.id === id);
    if (town) setRegionId(regionOfTown(town));
    setActiveId(id);
    setPinnedId((pinned) => (pinned === id ? null : id));
  };
  const phone = usePhoneLayout();
  const sectionRef = useRef(null);
  // The zoomed map is built hidden once the page has settled, over the same
  // spot as the drawn map, so its tiles are already there when a pinch starts.
  const zoomControl = useRef(null);
  const [warmView, setWarmView] = useState(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setWarmView(drawnMapView(svgRef.current)), 800);
    return () => window.clearTimeout(timer);
  }, []);
  // A tapped heart glides into the zoomed map over its resorts.
  const openHeart = (heart) => {
    const landing = { center: [heart.lng, heart.lat], zoom: heart.count > 1 ? 8.2 : 9.5 };
    const from = drawnMapView(svgRef.current);
    if (from) zoomControl.current?.glide(from, landing);
    saveZoomView(landing);
  };
  const gestureRef = useRef(null);
  useEffect(() => { gestureRef.current = { isOpen: Boolean(zoomView), save: saveZoomView }; });
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || editing) return undefined;
    let start = null;
    let following = null;
    const spread = ([a, b]) => ({
      span: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      point: [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2],
    });
    const onStart = (event) => {
      start = !gestureRef.current.isOpen && event.touches.length === 2 ? spread(event.touches) : null;
    };
    const onMove = (event) => {
      if ((!start && !following) || event.touches.length !== 2) return;
      event.preventDefault();
      const now = spread(event.touches);
      if (following) {
        following.control.pinch(now.span / following.span, now.point);
        return;
      }
      if (now.span < start.span * 1.06) return;
      const control = zoomControl.current;
      const from = drawnMapView(svgRef.current);
      const target = zoomViewAt(svgRef.current, ...start.point);
      if (control && from) {
        control.begin(from, start.point);
        control.pinch(now.span / start.span, now.point);
        following = { control, span: start.span };
        gestureRef.current.save(from);
      } else {
        gestureRef.current.save(target);
      }
      start = null;
    };
    const onEnd = () => {
      start = null;
      if (!following) return;
      gestureRef.current.save(following.control.end(PINCH_ZOOM));
      following = null;
    };
    // A trackpad pinch arrives as ctrl + wheel.
    const onWheel = (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      if (event.deltaY < 0 && !gestureRef.current.isOpen) gestureRef.current.save(zoomViewAt(svgRef.current, event.clientX, event.clientY));
    };
    section.addEventListener("touchstart", onStart, { passive: true });
    section.addEventListener("touchmove", onMove, { passive: false });
    section.addEventListener("touchend", onEnd);
    section.addEventListener("touchcancel", onEnd);
    section.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      section.removeEventListener("touchstart", onStart);
      section.removeEventListener("touchmove", onMove);
      section.removeEventListener("touchend", onEnd);
      section.removeEventListener("touchcancel", onEnd);
      section.removeEventListener("wheel", onWheel);
    };
  }, [editing]);
  const [svgWidth, setSvgWidth] = useState(0);
  // Measured before the first paint: a map opened with a town already picked
  // must not draw its icons at one size and then another.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") return undefined;
    setSvgWidth(svg.clientWidth || svg.getBoundingClientRect().width);
    const observer = new ResizeObserver(() => setSvgWidth(svg.clientWidth || svg.getBoundingClientRect().width));
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  // Map units per screen pixel turn ISLAND_ICON_PX into a drawing scale
  // (.marker-pop adds its own 1.25).
  const boxWidth = Number(phoneBox.split(" ")[2]);
  const islandIconSize = svgWidth && boxWidth
    ? (ISLAND_ICON_PX * boxWidth) / svgWidth / (MARKER_ICON_SIZE * 1.25)
    : ISLAND_ICON_SIZE;
  // No town is picked when the map opens; the card appears once one is.
  const activeTown = snowTowns.find((town) => town.id === activeId) ?? null;
  const hoverTown = hoverId && !editing && hoverId !== activeTown?.id
    ? snowTowns.find((town) => town.id === hoverId)
    : null;
  const activeRegion = !activeTown && regionId ? mapRegions[regionId] : null;
  const regionTowns = activeRegion ? snowTowns.filter((town) => regionOfTown(town) === regionId) : [];
  // The map opens bare; an island's icons appear once it is tapped.
  // Arranging icons shows every town.
  const visibleTowns = snowTowns.filter((town) => regionId && regionOfTown(town) === regionId);
  const renderedTowns = [
    ...visibleTowns.filter((town) => town !== activeTown),
    ...(activeTown ? [activeTown] : []),
  ];
  const iconScale = phone && regionId ? ISLAND_ICON_SCALE : 1;
  const markerArt = (town) => {
    const markerPosition = offsetFor(town.id);
    const visualX = markerPosition.x * iconScale;
    const visualY = markerPosition.y * iconScale;
    const location = projectLocation(town.latitude, town.longitude);
    return (
      <>
        {(municipalityPaths[town.id] ?? []).map((path, index) => (
          <path className="municipality-shape" d={path} fillRule="evenodd" key={`${town.id}-boundary-${index}`} />
        ))}
        <g className="marker-position" transform={`translate(${location.x} ${location.y})`}>
          {(visualX !== 0 || visualY !== 0) && (
            <line className="marker-leader" x1="0" y1="0" x2={visualX} y2={visualY} />
          )}
          <g
            className="marker-visual"
            transform={`translate(${visualX} ${visualY})`}
            onPointerDown={editing ? (event) => startDrag(event, town.id) : undefined}
          >
            <g transform={iconScale === 1 ? undefined : `scale(${islandIconSize})`}>
              <g className="marker-pop">
                <FittedMotif type={town.motif} />
                <g className="marker-label" transform="translate(0 25)">
                  <rect x="-34" y="0" width="68" height="23" rx="11.5" />
                  <text x="0" y="15" textAnchor="middle">{town.name}</text>
                </g>
              </g>
            </g>
          </g>
        </g>
      </>
    );
  };

  return (
    <div className="home-page">
      <HomeWaves />
      <section ref={sectionRef} className={`map-hero ${!regionId && !editing ? "is-bare" : ""}`} aria-labelledby="map-title">
        <div className="hero-copy">
          <h1 id="map-title" className="visually-hidden">日本雪場地圖</h1>
        </div>

        <div className={`map-stage ${editing ? "is-editing" : ""}`}>
          <svg
            className="japan-map"
            ref={svgRef}
            viewBox={phone ? phoneBox : DESKTOP_VIEWBOX}
            role="img"
            aria-label="日本雪場互動地圖"
            onPointerMove={editing ? moveDrag : undefined}
            onContextMenu={(event) => event.preventDefault()}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <g className="japan-geography" aria-hidden="true">
              {japanPrefecturePaths
                // Once an island is tapped, only that island is drawn.
                .filter((prefecture) => !regionId || regionOfPrefecture(prefecture.id) === regionId)
                .flatMap((prefecture) =>
                prefecture.paths.map((path, index) => (
                  <path
                    className={`prefecture-shape ${regionOfPrefecture(prefecture.id) ? "is-region" : ""} ${activeRegion && regionOfPrefecture(prefecture.id) === regionId ? "is-selected" : ""}`}
                    onClick={() => pickRegion(regionOfPrefecture(prefecture.id))}
                    d={path}
                    fillRule="evenodd"
                    key={`${prefecture.id}-${index}`}
                  />
                )),
              )}
            </g>
            {renderedTowns.map((town) => {
              const selected = town.id === activeId || town.id === draggingId;
              return (
                <g
                  className={`town-marker town-marker-${town.id} ${selected ? "is-active" : ""} ${town === hoverTown ? "has-hover-copy" : ""}`}
                  key={town.id}
                  role="button"
                  tabIndex="0"
                  aria-label={`${town.prefecture}${town.name}，${town.resorts.length} 座雪場`}
                  aria-pressed={selected}
                  // Only a real mouse previews on hover; on a touch screen the
                  // tap itself picks the town.
                  onPointerEnter={(event) => {
                    if (event.pointerType !== "mouse") return;
                    setHoverId(town.id);
                    preview(town.id);
                  }}
                  onPointerLeave={() => setHoverId((id) => (id === town.id ? null : id))}
                  onFocus={() => preview(town.id)}
                  onClick={() => pick(town.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      pick(town.id);
                    }
                  }}
                >
                  {markerArt(town)}
                </g>
              );
            })}
            {!regionId && !editing && homeHearts.map((heart) => (
              <g
                className="home-heart"
                key={heart.key}
                transform={`translate(${heart.x} ${heart.y})`}
                role="button"
                tabIndex="0"
                aria-label={heart.count > 1 ? `${heart.count} 座雪場` : heart.name}
                onClick={() => openHeart(heart)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openHeart(heart);
                  }
                }}
              >
                {heart.count > 1 ? (
                  <>
                    <rect x="-22" y="-11" width="44" height="22" rx="11" />
                    <text x="0" y="4.5" textAnchor="middle">♥ {heart.count}</text>
                  </>
                ) : (
                  <>
                    <circle r="10" />
                    <path d="M0 5.5C-7 1-6.5-4.5-3-4.5C-1.3-4.5-.2-3.2 0-2.3C.2-3.2 1.3-4.5 3-4.5C6.5-4.5 7 1 0 5.5Z" />
                  </>
                )}
              </g>
            ))}
            {hoverTown && (
              <g className={`town-marker town-marker-${hoverTown.id} is-active is-hover-copy`} aria-hidden="true" key={`copy-${hoverTown.id}`}>
                {markerArt(hoverTown)}
              </g>
            )}
          </svg>
        </div>

        {!regionId && !editing && todayPicks.length > 0 && (
          <section className="today-picks" aria-label="今日推薦">
            <h2>今日推薦 <small>未來 24 小時新雪最多</small></h2>
            {todayPicks.map((group) => (
            <div className="today-picks-group" key={group.id}>
            <h3>{group.id === "hokkaido" ? "北海道" : "本州"}</h3>
            <ol>
              {group.picks.map((pick) => (
                <li key={pick.key}>
                  <Link to={`/resorts/${pick.town.id}/${pick.index}`}>
                    <span className="today-pick-motif"><HandDrawnMotif type={pick.town.motif} /></span>
                    <span className="today-pick-name">
                      {pick.resort}
                      <small>{pick.town.prefecture} · {pick.town.name}</small>
                    </span>
                    <strong>{pick.snow > 0 ? `+${pick.snow} cm` : "—"}</strong>
                  </Link>
                </li>
              ))}
            </ol>
            </div>
            ))}
          </section>
        )}

        <div className={`marker-editor ${editing ? "is-editing" : ""}`}>
          {editing ? (
            <>
              <span className="marker-editor-hint">
                {saveState === "failed" ? "儲存失敗，請再試一次" : "拖曳圖示調整位置"}
              </span>
              <button type="button" onClick={resetAll}>全部還原</button>
              <button type="button" onClick={() => { setEditing(false); setSaveState(""); }}>取消</button>
              <button type="button" className="is-primary" onClick={saveEditing} disabled={saveState === "saving"}>
                {saveState === "saving" ? "儲存中…" : "儲存"}
              </button>
            </>
          ) : regionId ? (
            <button type="button" onClick={startEditing}>調整圖示位置</button>
          ) : null}
        </div>

        {activeTown && !editing && (
        <aside className="resort-panel" aria-live="polite">
          <div className="panel-topline"><button type="button" className="map-back" onClick={showAllJapan}><svg className="map-back-arrow" viewBox="0 0 12 20" aria-hidden="true"><path d="M9 2 2 10l7 8" /></svg>日本全圖</button><span>{activeTown.prefecture} · {activeTown.kana}</span></div>
          <div className="town-heading">
            <div className="town-illustration"><HandDrawnMotif type={activeTown.motif} /></div>
            <div><h2><span className="brush-title">{activeTown.name}</span></h2><p>{activeTown.note}</p></div>
          </div>
          <ul className="resort-list">
            {activeTown.resorts.map((resort, index) => (
              <li key={resort}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <Link to={`/resorts/${activeTown.id}/${index}`}>{resort}</Link>
              </li>
            ))}
          </ul>
        </aside>
        )}
        {activeRegion && !editing && (
        <aside className="resort-panel region-panel" aria-live="polite">
          <div className="panel-topline"><button type="button" className="map-back" onClick={showAllJapan}><svg className="map-back-arrow" viewBox="0 0 12 20" aria-hidden="true"><path d="M9 2 2 10l7 8" /></svg>日本全圖</button><span>{activeRegion.kana}</span></div>
          <div className="town-heading">
            <div><h2><span className="brush-title">{activeRegion.name}</span></h2><p>{activeRegion.note} · {regionTowns.reduce((sum, town) => sum + town.resorts.length, 0)} 座雪場</p></div>
          </div>
          <ul className="resort-list region-resort-list">
            {regionTowns.flatMap((town) => town.resorts.map((resort, index) => (
              <li key={`${town.id}-${resort}`}>
                <span className="region-resort-motif"><HandDrawnMotif type={town.motif} /></span>
                <Link to={`/resorts/${town.id}/${index}`}>
                  {resort}
                  <small>{town.prefecture} · {town.name}</small>
                </Link>
              </li>
            )))}
          </ul>
        </aside>
        )}
      </section>

      {(zoomView || warmView) && (
        <Suspense fallback={zoomView ? <div className="ski-zoom is-open" /> : null}>
          <SkiZoomMap
            open={Boolean(zoomView)}
            coverAtOnce={arrivedZoomed}
            resorts={zoomResorts}
            view={zoomView ?? warmView}
            controlRef={zoomControl}
            onViewChange={saveZoomView}
            onClose={() => saveZoomView(null)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default Home;
