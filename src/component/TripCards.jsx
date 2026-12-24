import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { isFirebaseConfigured, loadPlannerCloud, loadTripCodes, savePastTrip, subscribePastTrips } from "../services/firebase";
import { directoryIdFor, spaceIdFor, storageKeyFor } from "../services/syncCode";
import { countryBase, countryById, globeCountries } from "../data/countries";
import PlannerDatePicker from "./PlannerDatePicker";

// The planner keeps the current trip's days here when there is no cloud.
const LOCAL_DAYS_KEY = "yuki-tabi-planner-days-v2";

// eslint-disable-next-line react-refresh/only-export-components
export const todayKey = () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const DAY_MS = 24 * 60 * 60 * 1000;
// eslint-disable-next-line react-refresh/only-export-components
export const daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / DAY_MS);
const formatDate = (key) => {
  const [year, month, day] = key.split("-").map(Number);
  return `${year}/${month}/${day}`;
};

// 「2026/2/24 – 3/2」: the end drops its year when it is the same as the start's.
// eslint-disable-next-line react-refresh/only-export-components
export const formatRange = (start, end) => {
  if (!end || end === start) return formatDate(start);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${formatDate(start)} – ${sameYear ? formatDate(end).slice(5) : formatDate(end)}`;
};

// The first and last dated day of a trip's plan.
const summarise = (days) => {
  const dates = (Array.isArray(days) ? days : [])
    .map((day) => day?.date)
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date ?? ""))
    .sort();
  return { start: dates[0] ?? null, end: dates.at(-1) ?? null, dayCount: Array.isArray(days) ? days.length : 0 };
};

const readLocalDays = () => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_DAYS_KEY) ?? "[]");
  } catch {
    return [];
  }
};

// Every saved trip with its dates. Each country has its own trips: its own
// list on this device and in its cloud trip directory, and its own copy of
// each trip's plan. With the cloud, every country's list is read; without
// it, only Japan's current trip, whose plan is the one kept on this device.
const hasPlan = (days) =>
  Array.isArray(days) && days.some((day) => day?.date || day?.items?.length);

const readJson = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
};

// One country's trips: codes and names from this device and the cloud.
async function countryTrips(country) {
  const localCodes = readJson(storageKeyFor("travel-map-sync-code-history", country), []);
  const current = localStorage.getItem(storageKeyFor("travel-map-sync-code", country));
  const localNames = readJson(storageKeyFor("travel-map-trip-names", country), {});
  let shared = { codes: [], names: {} };
  try {
    shared = await loadTripCodes(await directoryIdFor(country));
  } catch {
    // This device's list still shows.
  }
  const codes = [...new Set([current, ...localCodes, ...shared.codes].filter((code) => code?.length >= 8))];
  return { codes, names: { ...localNames, ...shared.names } };
}

// The dates last read for each trip, so a slow or dropped connection (a phone
// waking up) still shows them instead of 「尚未排定日期」.
const SUMMARY_CACHE_KEY = "travel-map-trip-summaries";
const readSummaryCache = () => readJson(SUMMARY_CACHE_KEY, {});
const writeSummaryCache = (cache) => {
  try {
    localStorage.setItem(SUMMARY_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // The dates are read again next time.
  }
};

// A trip whose plan could not be read is read again this many times.
const RETRY_LIMIT = 3;
const RETRY_MS = 4000;

// Also read by the home page's trip card and passport (HomePanel.jsx).
// eslint-disable-next-line react-refresh/only-export-components
export function useTripSummaries() {
  const { user, syncCode, tripNames, syncVersion } = useAuth();
  // Kept with where it was read from, so this device's stand-in list is not
  // shown as the answer while the cloud is still being read.
  const [summaries, setSummaries] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const cloud = Boolean(user && isFirebaseConfigured);

  // A plan that could not be read is tried again when the page comes back.
  useEffect(() => {
    const retry = () => {
      if (document.visibilityState === "visible") setAttempt((count) => count + 1);
    };
    document.addEventListener("visibilitychange", retry);
    window.addEventListener("online", retry);
    return () => {
      document.removeEventListener("visibilitychange", retry);
      window.removeEventListener("online", retry);
    };
  }, []);

  useEffect(() => {
    let live = true;
    let timer;
    const cache = readSummaryCache();
    const load = cloud
      ? Promise.all(
          globeCountries.map(async ({ id: country }) => {
            const { codes, names } = await countryTrips(country);
            return Promise.all(
              codes.map(async (code) => {
                try {
                  const data = await loadPlannerCloud(await spaceIdFor(country, code));
                  // Another country's untouched starter trip is not listed.
                  if (country !== "japan" && !hasPlan(data?.days)) return null;
                  const summary = summarise(data?.days);
                  cache[`${country}:${code}`] = summary;
                  return { code, country, name: names[code] || code, ...summary };
                } catch {
                  const saved = cache[`${country}:${code}`];
                  if (country !== "japan" && !saved) return null;
                  return { code, country, name: names[code] || code, ...summarise([]), ...saved, failed: true };
                }
              }),
            );
          }),
        ).then((found) => found.flat().filter(Boolean))
      : Promise.resolve([{ code: syncCode, country: "japan", name: tripNames[syncCode] || syncCode, ...summarise(readLocalDays()) }]);
    load.then((result) => {
      if (!live) return;
      if (cloud) writeSummaryCache(cache);
      // Keep what an earlier read found for a trip that failed this time.
      setSummaries((previous) => ({
        cloud,
        list: result.map((trip) => {
          if (!trip.failed) return trip;
          const earlier = previous?.list.find((other) => other.code === trip.code && other.country === trip.country && !other.failed);
          return earlier ?? trip;
        }),
      }));
      if (result.some((trip) => trip.failed) && attempt < RETRY_LIMIT) {
        timer = window.setTimeout(() => setAttempt((count) => count + 1), RETRY_MS);
      }
    });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // syncVersion: reload after a trip is added, switched or renamed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud, syncVersion, attempt]);

  return summaries?.cloud === cloud ? summaries.list : null;
}

const PAST_TRIPS_KEY = "travel-map-past-trips";

const readLocalPastTrips = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(PAST_TRIPS_KEY) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
};

// Trips added by hand to 已完成行程: shared through the cloud when connected,
// otherwise kept on this device.
// Sent when a trip is added or removed on this device without the cloud, so
// the menu and the home page's passport stay in step.
const PAST_TRIPS_EVENT = "travel-map-past-trips-changed";

// eslint-disable-next-line react-refresh/only-export-components
export function usePastTrips() {
  const { user, tripDirectoryId } = useAuth();
  const cloud = Boolean(user && tripDirectoryId);
  const [cloudTrips, setCloudTrips] = useState(null);
  const [localTrips, setLocalTrips] = useState(readLocalPastTrips);

  useEffect(() => {
    const reload = () => setLocalTrips(readLocalPastTrips());
    window.addEventListener(PAST_TRIPS_EVENT, reload);
    return () => window.removeEventListener(PAST_TRIPS_EVENT, reload);
  }, []);

  useEffect(() => {
    if (!cloud) return undefined;
    return subscribePastTrips(tripDirectoryId, setCloudTrips, (error) => {
      console.error("無法讀取已完成行程", error);
      setCloudTrips({});
    });
  }, [cloud, tripDirectoryId]);

  const trips = cloud ? cloudTrips : localTrips;
  const save = (id, trip) => {
    if (cloud) return savePastTrip(tripDirectoryId, id, trip);
    const next = { ...readLocalPastTrips() };
    if (trip) next[id] = trip;
    else delete next[id];
    localStorage.setItem(PAST_TRIPS_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(PAST_TRIPS_EVENT));
    return Promise.resolve();
  };

  const list = trips
    ? Object.entries(trips).map(([id, trip]) => ({
        id,
        manual: true,
        name: trip.name,
        // Trips added before countries existed were all to Japan.
        country: trip.country ?? "japan",
        start: trip.start,
        end: trip.end || trip.start,
        dayCount: daysBetween(trip.start, trip.end || trip.start) + 1,
      }))
    : null;
  return { trips: list, save };
}

const newTripId = () => `trip-${Date.now().toString(36)}`;

function TripRow({ trip, today, kind, onPick, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  let badge;
  if (!trip.start) badge = "尚未排定日期";
  else if (kind === "done") badge = `${daysBetween(trip.end, today)} 天前`;
  else if (trip.start <= today) badge = "旅行中";
  else badge = `還有 ${daysBetween(today, trip.start)} 天`;

  const body = (
    <>
      <span className="trip-card-name">{trip.name}</span>
      {(trip.start || trip.country) && (
        <span className="trip-card-dates">
          {trip.country && <span className="trip-card-country">{countryById(trip.country)?.name}</span>}
          {trip.start && formatRange(trip.start, trip.end)}
        </span>
      )}
      <span className={`trip-card-badge is-${kind}${trip.start && trip.start <= today && kind === "upcoming" ? " is-now" : ""}`}>{badge}</span>
    </>
  );

  // A hand-added trip has no plan to open; it can be removed instead.
  if (trip.manual) {
    return (
      <li className="is-manual">
        <div className="trip-card-row">{body}</div>
        <button
          type="button"
          className={`trip-card-remove${confirming ? " is-confirming" : ""}`}
          aria-label={confirming ? `確定刪除${trip.name}` : `刪除${trip.name}`}
          onClick={() => (confirming ? onRemove(trip.id) : setConfirming(true))}
          onBlur={() => setConfirming(false)}
        >
          {confirming ? "刪除" : "×"}
        </button>
      </li>
    );
  }

  return (
    <li>
      <button type="button" className="trip-card-row" onClick={() => onPick(trip.code, trip.country)}>
        {body}
      </button>
    </li>
  );
}

export function PastTripForm({ today, onSave, onCancel, initialCountry = "japan" }) {
  const [name, setName] = useState("");
  const [country, setCountry] = useState(initialCountry);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("請輸入行程名稱");
    if (!start) return setError("請選擇出發日期");
    if (end && end < start) return setError("回程日期不能早於出發日期");
    if ((end || start) >= today) return setError("已完成的行程要在今天以前結束");
    setSaving(true);
    try {
      await onSave({ name: trimmed.slice(0, 24), country, start, end: end || start });
    } catch {
      setError("儲存失敗，請稍後再試一次");
      setSaving(false);
    }
  };

  return (
    <form className="trip-card-form" onSubmit={submit}>
      <input
        value={name}
        maxLength="24"
        placeholder="行程名稱，例如：2025 冰島極光"
        aria-label="行程名稱"
        autoFocus
        onChange={(event) => {
          setName(event.target.value);
          setError("");
        }}
      />
      <label className="trip-card-form-country">
        <span>國家</span>
        <select value={country} onChange={(event) => setCountry(event.target.value)}>
          {globeCountries.map((item) => (
            <option key={item.id} value={item.id}>{item.name}</option>
          ))}
        </select>
      </label>
      <div className="trip-card-form-dates">
        <div className="trip-card-form-field">
          <span>出發</span>
          <PlannerDatePicker value={start} onChange={(date) => { setStart(date); setError(""); }} />
        </div>
        <div className="trip-card-form-field">
          <span>回程</span>
          <PlannerDatePicker value={end} placeholder="同出發日" onChange={(date) => { setEnd(date); setError(""); }} />
        </div>
      </div>
      {error && <p className="trip-card-form-error" role="alert">{error}</p>}
      <div className="trip-card-form-actions">
        <button type="button" onClick={onCancel}>取消</button>
        <button type="submit" className="is-primary" disabled={saving}>{saving ? "儲存中…" : "加入"}</button>
      </div>
    </form>
  );
}

// Makes a trip its country's current one and opens one of that country's pages.
// eslint-disable-next-line react-refresh/only-export-components
export function useOpenTrip() {
  const navigate = useNavigate();
  const { setSyncCode } = useAuth();
  return (code, country = "japan", page = "planner") => {
    // The home page is Japan's; another country's trip becomes that country's
    // current trip, which it opens with once its page is shown.
    if (country === "japan") setSyncCode(code);
    else localStorage.setItem(storageKeyFor("travel-map-sync-code", country), code);
    // Render the page right away: the spinning globe updates every frame,
    // and would otherwise keep interrupting the router's deferred page change.
    navigate(`${countryBase(country)}/${page}`, { flushSync: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  };
}

// The home page menu: one card of finished trips and one of trips to come.
// Finished trips come from the plans whose dates have passed plus any added
// by hand; a planned trip opens in 行程規劃.
function TripCards({ onDone, top }) {
  const trips = useTripSummaries();
  const past = usePastTrips();
  const [adding, setAdding] = useState(false);
  const today = todayKey();

  const loaded = Boolean(trips && past.trips);
  const done = [...(trips ?? []).filter((trip) => trip.end && trip.end < today), ...(past.trips ?? [])]
    .sort((a, b) => b.end.localeCompare(a.end));
  const upcoming = (trips ?? [])
    .filter((trip) => !trip.end || trip.end >= today)
    // Dated trips soonest first, then the ones without dates.
    .sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999"));

  const openTrip = useOpenTrip();
  const pick = (code, country) => {
    onDone?.();
    openTrip(code, country);
  };

  const addPast = (trip) => past.save(newTripId(), trip);

  const card = (kind, title, icon, list, empty, extra) => (
    <section className={`trip-card is-${kind}`} aria-label={title}>
      <header className="trip-card-head">
        <span className="trip-card-icon" aria-hidden="true">{icon}</span>
        <h2>{title}</h2>
        <span className="trip-card-count">{loaded ? list.length : "…"}</span>
        {extra}
      </header>
      {kind === "done" && adding && (
        <PastTripForm
          today={today}
          onCancel={() => setAdding(false)}
          onSave={async (trip) => {
            await addPast(trip);
            setAdding(false);
          }}
        />
      )}
      {!loaded ? (
        <p className="trip-card-empty">讀取行程中…</p>
      ) : list.length ? (
        <ul>
          {list.map((trip) => (
            <TripRow
              key={trip.id ?? `${trip.country}-${trip.code}`}
              trip={trip}
              today={today}
              kind={kind}
              onPick={pick}
              onRemove={(id) => past.save(id, null)}
            />
          ))}
        </ul>
      ) : (
        !adding && <p className="trip-card-empty">{empty}</p>
      )}
    </section>
  );

  return (
    <div className="trip-cards">
      {/* The passport, drawn from the same two lists as the cards. */}
      {top?.({
        finished: done,
        loaded,
        today,
        onOpenTrip: pick,
        onAdd: addPast,
      })}
      {card(
        "done",
        "已完成行程",
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" /><path d="m8 12.3 2.7 2.7L16.2 9.5" /></svg>,
        done,
        "還沒有完成的行程，按「＋」把去過的旅行加進來",
        <button
          type="button"
          className="trip-card-add"
          aria-label="新增已完成行程"
          aria-expanded={adding}
          onClick={() => setAdding((open) => !open)}
        >
          {adding ? "×" : "＋"}
        </button>,
      )}
      {card(
        "upcoming",
        "即將到來行程",
        <svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></svg>,
        upcoming,
        "還沒有排定的行程",
      )}
    </div>
  );
}

export default TripCards;
