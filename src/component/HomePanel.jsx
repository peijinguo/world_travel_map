import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { countryById, globeCountries } from "../data/countries";
import CountryEmblem from "./CountryEmblem";
import { PastTripForm, daysBetween, formatRange, todayKey, useOpenTrip, usePastTrips, useTripSummaries } from "./TripCards";

function Emblem({ type }) {
  return (
    <svg viewBox="-27 -27 54 54" aria-hidden="true">
      <CountryEmblem type={type} />
    </svg>
  );
}

// The trip being travelled, or else the soonest one with a date.
function NextTrip({ trips, today }) {
  const openTrip = useOpenTrip();
  const trip = trips
    ?.filter((item) => item.start && item.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start))[0];

  if (!trip) {
    return (
      <section className="next-trip is-empty" aria-label="下一趟旅程">
        <p className="next-trip-kicker">下一趟旅程</p>
        <h2>{trips ? "還沒有排定日期" : "讀取行程中…"}</h2>
        {trips && (
          <>
            <p className="next-trip-dates">到行程規劃填上出發日，這裡就會開始倒數。</p>
            <div className="next-trip-actions">
              <button type="button" className="is-primary" onClick={() => openTrip(trips.find((item) => item.country === "japan")?.code, "japan")}>
                去排行程 →
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  const travelling = trip.start <= today;
  const countryName = countryById(trip.country)?.name;
  // An unnamed trip is listed under its sync code, which is no title.
  const title = trip.name === trip.code ? `${countryName}之旅` : trip.name;
  return (
    <section className="next-trip" aria-label="下一趟旅程">
      <p className="next-trip-kicker">{travelling ? "旅行中" : "下一趟旅程"}</p>
      <div className="next-trip-main">
        <span className="next-trip-emblem"><Emblem type={trip.country} /></span>
        <h2>{title}</h2>
        <p className="next-trip-count">
          <span>{travelling ? "第" : "還有"}</span>
          <strong>{travelling ? daysBetween(trip.start, today) + 1 : daysBetween(today, trip.start)}</strong>
          <span>天</span>
        </p>
        <p className="next-trip-dates">
          {countryName}・{formatRange(trip.start, trip.end)}
        </p>
      </div>
      <div className="next-trip-actions">
        <button type="button" className="is-primary" onClick={() => openTrip(trip.code, trip.country, "planner")}>行程規劃</button>
        <button type="button" onClick={() => openTrip(trip.code, trip.country, "prep")}>行前準備</button>
      </div>
    </section>
  );
}

// One stamp per country: inked once a trip there has ended.
function Passport({ finished, loaded, onSelectCountry, onAdd, today }) {
  const [adding, setAdding] = useState(false);
  const firstVisit = new Map();
  for (const trip of finished) {
    const earlier = firstVisit.get(trip.country);
    if (!earlier || trip.end < earlier) firstVisit.set(trip.country, trip.end);
  }
  const visited = globeCountries.filter((country) => firstVisit.has(country.id)).length;

  return (
    <section className="passport" aria-label="旅行護照">
      <header>
        <h2>旅行護照</h2>
        <span>{loaded ? `${visited} / ${globeCountries.length} 國` : "…"}</span>
      </header>
      <ul>
        {globeCountries.map((country) => {
          const date = firstVisit.get(country.id);
          return (
            <li key={country.id}>
              <button
                type="button"
                className={date ? "is-stamped" : ""}
                aria-label={`${country.name}：${date ? `${date.slice(0, 4)} 年去過` : "還沒去過"}`}
                onClick={() => onSelectCountry(country.id)}
              >
                <span className="passport-stamp">
                  <Emblem type={country.id} />
                </span>
                <b>{country.name}</b>
                <small>{date ? date.slice(0, 7).replace("-", ".") : "未蓋章"}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {adding ? (
        <PastTripForm
          today={today}
          onCancel={() => setAdding(false)}
          onSave={async (trip) => {
            await onAdd(trip);
            setAdding(false);
          }}
        />
      ) : (
        <button type="button" className="passport-add" onClick={() => setAdding(true)}>
          ＋ 補登去過的旅行來蓋章
        </button>
      )}
    </section>
  );
}

// The globe home page's card while no country is chosen: the next trip, a
// strip of countries to jump to, and the travel passport.
function HomePanel({ onSelectCountry }) {
  const { authReady } = useAuth();
  const trips = useTripSummaries();
  const past = usePastTrips();
  const today = todayKey();
  const ready = authReady ? trips : null;
  const finished = [...(ready ?? []).filter((trip) => trip.end && trip.end < today), ...(past.trips ?? [])];

  return (
    <>
      <NextTrip trips={ready} today={today} />
      <ul className="country-strip" aria-label="國家">
        {globeCountries.map((country) => (
          <li key={country.id}>
            <button type="button" onClick={() => onSelectCountry(country.id)}>
              <span><Emblem type={country.id} /></span>
              {country.name}
            </button>
          </li>
        ))}
      </ul>
      <Passport
        finished={finished}
        loaded={Boolean(ready && past.trips)}
        today={today}
        onSelectCountry={onSelectCountry}
        onAdd={(trip) => past.save(`trip-${Date.now().toString(36)}`, trip)}
      />
    </>
  );
}

export default HomePanel;
