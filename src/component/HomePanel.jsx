import { useAuth } from "../context/AuthContext";
import { countryById, globeCountries } from "../data/countries";
import { Emblem, tripTitle } from "./Passport";
import { daysBetween, formatRange, todayKey, useOpenTrip, useTripSummaries } from "./TripCards";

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
  return (
    <section className="next-trip" aria-label="下一趟旅程">
      <div className="next-trip-top">
        <p className="next-trip-kicker">{travelling ? "旅行中" : "下一趟旅程"}</p>
        <p className="next-trip-count">
          <span>{travelling ? "第" : "還有"}</span>
          <strong>{travelling ? daysBetween(trip.start, today) + 1 : daysBetween(today, trip.start)}</strong>
          <span>天</span>
        </p>
      </div>
      <button type="button" className="next-trip-main" onClick={() => openTrip(trip.code, trip.country)}>
        <span className="next-trip-emblem"><Emblem type={trip.country} /></span>
        <span className="next-trip-title">{tripTitle(trip)}</span>
        <span className="next-trip-dates">
          {countryName}・{formatRange(trip.start, trip.end)}
        </span>
      </button>
    </section>
  );
}

// The globe home page's card while no country is chosen: a strip of countries
// to jump to, then the next trip.
function HomePanel({ onSelectCountry }) {
  const { authReady } = useAuth();
  const trips = useTripSummaries();

  return (
    <>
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
      <NextTrip trips={authReady ? trips : null} today={todayKey()} />
    </>
  );
}

export default HomePanel;
