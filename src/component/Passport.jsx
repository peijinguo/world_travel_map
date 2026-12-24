import { useId, useState } from "react";
import { countryById, globeCountries } from "../data/countries";
import CountryEmblem from "./CountryEmblem";
import { PastTripForm, daysBetween, formatRange } from "./TripCards";

// An unnamed trip is listed under its sync code, which is no title.
// eslint-disable-next-line react-refresh/only-export-components
export const tripTitle = (trip) =>
  trip.name === trip.code ? `${countryById(trip.country)?.name}之旅` : trip.name;

export function Emblem({ type }) {
  return (
    <svg viewBox="-27 -27 54 54" aria-hidden="true">
      <CountryEmblem type={type} />
    </svg>
  );
}

// A visited country's round postmark: its name and the month of the first
// trip that ended there, around the emblem, with cancellation waves.
function Postmark({ country, date }) {
  const id = useId();
  return (
    <svg className="passport-postmark" viewBox="-66 -66 132 132" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="3.5">
        <circle r="62" />
        <circle r="40" strokeWidth="2" />
        {[-13, 0, 13].map((y) => (
          <path key={y} d={`M32 ${y}q8 -7 16 0t16 0`} />
        ))}
      </g>
      <path id={`${id}-top`} d="M-46 0A46 46 0 0 1 46 0" fill="none" />
      <path id={`${id}-bottom`} d="M-56 0A56 56 0 0 0 56 0" fill="none" />
      <text fill="currentColor" fontSize={country.en.length > 8 ? 13 : 16} fontWeight="800" letterSpacing="1">
        <textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">{country.en}</textPath>
      </text>
      <text fill="currentColor" fontSize="16" fontWeight="800">
        <textPath href={`#${id}-bottom`} startOffset="50%" textAnchor="middle">{date}</textPath>
      </text>
      <g transform="scale(1.15)">
        <CountryEmblem type={country.id} />
      </g>
    </svg>
  );
}

// The finished trips to one country, newest first. A planned trip opens its
// plan; a hand-added one is only a record.
function CountryRecord({ country, trips, onOpenTrip, onRemove, onAdd, onShowMap }) {
  // A hand-added trip is deleted with a second tap, so one slip keeps it.
  const [confirmingId, setConfirmingId] = useState(null);

  return (
    <div className="passport-record" role="region" aria-label={`${country.name}的行程紀錄`}>
      <h3>{country.name}的行程紀錄</h3>
      {trips.length ? (
        <ul>
          {trips.map((trip) => {
            const body = (
              <>
                <b>{tripTitle(trip)}</b>
                <small>{formatRange(trip.start, trip.end)}・{daysBetween(trip.start, trip.end) + 1} 天</small>
              </>
            );
            return (
              <li key={trip.id ?? trip.code}>
                {trip.manual ? (
                  <div>
                    {body}
                    <button
                      type="button"
                      className={`passport-record-remove${confirmingId === trip.id ? " is-confirming" : ""}`}
                      aria-label={`${confirmingId === trip.id ? "確定刪除" : "刪除"}${tripTitle(trip)}`}
                      onClick={() => (confirmingId === trip.id ? onRemove(trip.id) : setConfirmingId(trip.id))}
                      onBlur={() => setConfirmingId(null)}
                    >
                      {confirmingId === trip.id ? "刪除" : "×"}
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => onOpenTrip(trip.code, trip.country)}>
                    {body}
                    <span aria-hidden="true">→</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>還沒有紀錄。</p>
      )}
      <div className="passport-record-actions">
        <button type="button" onClick={onAdd}>＋ 補登行程</button>
        <button type="button" onClick={onShowMap}>看{country.name}地圖</button>
      </div>
    </div>
  );
}

// One stamp per country: inked once a trip there has ended.
// It sits in the home page's book menu, fed by the trip lists there.
function Passport({ finished, loaded, today, onOpenTrip, onRemove, onShowMap, onAdd }) {
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  const open = globeCountries.find((country) => country.id === openId);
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
                aria-expanded={openId === country.id}
                onClick={() => {
                  setAdding(false);
                  setOpenId((id) => (id === country.id ? null : country.id));
                }}
              >
                <span className="passport-stamp">
                  {date ? <Postmark country={country} date={date.slice(0, 7).replace("-", ".")} /> : <Emblem type={country.id} />}
                </span>
                <b>{country.name}</b>
                {!date && <small>未蓋章</small>}
              </button>
            </li>
          );
        })}
      </ul>
      {open && !adding && (
        <CountryRecord
          key={open.id}
          country={open}
          trips={finished.filter((trip) => trip.country === open.id).sort((a, b) => b.end.localeCompare(a.end))}
          onAdd={() => setAdding(true)}
          onOpenTrip={onOpenTrip}
          onRemove={onRemove}
          onShowMap={() => onShowMap(open.id)}
        />
      )}
      {adding ? (
        <PastTripForm
          today={today}
          initialCountry={openId ?? "japan"}
          onCancel={() => setAdding(false)}
          onSave={async (trip) => {
            await onAdd(trip);
            setOpenId(trip.country);
            setAdding(false);
          }}
        />
      ) : !open && (
        <button type="button" className="passport-add" onClick={() => setAdding(true)}>
          ＋ 補登去過的旅行來蓋章
        </button>
      )}
    </section>
  );
}

export default Passport;
