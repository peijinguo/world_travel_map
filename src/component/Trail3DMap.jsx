import { useEffect, lazy, Suspense, useState } from "react";

// three.js only loads when the 3D view is shown.
const SkiScene3D = lazy(() => import("./SkiScene3D"));

// A resort's trail map: our 3D model, or the resort's own drawing. Where the
// drawing carries live lift status (children), that view is the one shown first,
// unless it is only our own sketch.
export default function Trail3DMap({ resort, name, courses, officialMapUrl, officialMapImage, children, tab, officialNote, officialLabel = "官方雪道圖", sketch = false }) {
  const [view, setView] = useState(children && !sketch ? "official" : "3d");
  // Picking the lift status tab brings the live drawing back.
  const [lastTab, setLastTab] = useState(tab);
  if (tab !== lastTab) {
    setLastTab(tab);
    if (tab === "lifts") setView("official");
  }
  // Fetch a still official map ahead of the tap, behind everything else on the page.
  useEffect(() => {
    if (children || !officialMapImage) return undefined;
    const timer = setTimeout(() => {
      const image = new Image();
      image.fetchPriority = "low";
      image.src = officialMapImage;
    }, 800);
    return () => clearTimeout(timer);
  }, [children, officialMapImage]);
  return (
    <figure className="official-trail-map trail-3d-switch">
      <div className="trail-3d-tabs" role="group" aria-label="雪道圖樣式">
        <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D 雪道</button>
        <button type="button" aria-pressed={view === "official"} onClick={() => setView("official")}>{officialLabel}</button>
      </div>
      {view === "3d" ? (
        <Suspense fallback={<div className="ski3d is-loading">3D 雪道載入中…</div>}>
          <SkiScene3D key={resort} resort={resort} courses={courses} />
        </Suspense>
      ) : children ?? (
        <a href={officialMapUrl} target="_blank" rel="noreferrer">
          <img src={officialMapImage} alt={`${name}官方雪道圖`} />
        </a>
      )}
      {view === "official" && officialNote}
    </figure>
  );
}
