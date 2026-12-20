import { snowForecasts } from "../data/snowForecasts";

// The forecast for a resort page, in Open-Meteo's shape
// ({ current: {...}, daily: {...} }). Snow-Forecast's mountain forecast, synced
// into the site by scripts/sync-snow-forecasts.mjs, comes first; a resort
// without one asks Open-Meteo, and MET Norway when Open-Meteo does not answer.

const OPEN_METEO_TIMEOUT = 8000;
const MET_NO_TIMEOUT = 12000;

const withTimeout = (signal, ms) => AbortSignal.any([signal, AbortSignal.timeout(ms)]);

async function fetchOpenMeteo(latitude, longitude, signal) {
  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,snowfall",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,wind_speed_10m_max",
    timezone: "Asia/Tokyo",
    forecast_days: "7",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, {
    signal: withTimeout(signal, OPEN_METEO_TIMEOUT),
  });
  if (!response.ok) throw new Error("Open-Meteo request failed");
  return response.json();
}

// MET Norway symbol codes → the WMO weather codes Open-Meteo uses.
const symbolToCode = (symbol = "") => {
  const name = symbol.replace(/_(day|night|polartwilight)$/u, "");
  if (name.includes("thunder")) return 95;
  if (name.includes("snowshowers")) return name.startsWith("heavy") ? 86 : 85;
  if (name.includes("snow") || name.includes("sleet")) {
    if (name.startsWith("heavy")) return 75;
    return name.startsWith("light") ? 71 : 73;
  }
  if (name.includes("rainshowers")) return name.startsWith("heavy") ? 82 : 80;
  if (name.includes("rain")) {
    if (name.startsWith("heavy")) return 65;
    return name.startsWith("light") ? 61 : 63;
  }
  if (name === "fog") return 45;
  if (name === "cloudy") return 3;
  if (name === "partlycloudy") return 2;
  if (name === "fair") return 1;
  return 0;
};

// Rain and snow codes outrank cloud codes when picking a day's weather.
const codeWeight = (code) => (code >= 95 ? 5 : code >= 71 ? 4 : code >= 51 ? 3 : code);

// Precipitation counts as snow at or below 1°C; 1 mm of water ≈ 1 cm of snow.
const snowCm = (mm, temperature) => (temperature <= 1 ? mm : 0);

// Wind chill (°C, km/h), the "feels like" Open-Meteo would give in the cold.
const feelsLike = (temperature, windKmh) =>
  temperature <= 10 && windKmh > 4.8
    ? 13.12 + 0.6215 * temperature - 11.37 * windKmh ** 0.16 + 0.3965 * temperature * windKmh ** 0.16
    : temperature;

// The calendar day of a time in a time zone (Japan unless told otherwise).
const localDate = (iso, timeZone = "Asia/Tokyo") =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));

async function fetchMetNo(latitude, longitude, signal, timeZone = "Asia/Tokyo") {
  const query = new URLSearchParams({
    lat: Number(latitude).toFixed(4),
    lon: Number(longitude).toFixed(4),
  });
  const response = await fetch(
    `https://api.met.no/weatherapi/locationforecast/2.0/compact?${query}`,
    { signal: withTimeout(signal, MET_NO_TIMEOUT) },
  );
  if (!response.ok) throw new Error("MET Norway request failed");
  const series = (await response.json())?.properties?.timeseries ?? [];
  if (!series.length) throw new Error("MET Norway sent no forecast");

  const days = new Map();
  series.forEach((entry, index) => {
    const details = entry.data?.instant?.details ?? {};
    const temperature = details.air_temperature;
    if (!Number.isFinite(temperature)) return;
    const date = localDate(entry.time, timeZone);
    const day = days.get(date) ?? { max: -Infinity, min: Infinity, snow: 0, wind: 0, code: 0 };
    day.max = Math.max(day.max, temperature);
    day.min = Math.min(day.min, temperature);
    day.wind = Math.max(day.wind, (details.wind_speed ?? 0) * 3.6);
    // Hourly steps carry next_1_hours; further out the steps are 6 hours apart.
    const next = entry.data.next_1_hours ?? entry.data.next_6_hours;
    const nextTime = series[index + 1]?.time;
    const stepHours = nextTime ? (new Date(nextTime) - new Date(entry.time)) / 3600000 : 1;
    const covered = entry.data.next_1_hours ? 1 : 6;
    const precipitation = (next?.details?.precipitation_amount ?? 0) * Math.min(stepHours / covered, 1);
    day.snow += snowCm(precipitation, temperature);
    const code = symbolToCode(next?.summary?.symbol_code);
    if (codeWeight(code) > codeWeight(day.code)) day.code = code;
    days.set(date, day);
  });

  const dates = [...days.keys()].sort().slice(0, 7);
  const first = series[0];
  const now = first.data.instant.details;
  const windKmh = (now.wind_speed ?? 0) * 3.6;
  const nextHour = first.data.next_1_hours;
  return {
    current: {
      temperature_2m: now.air_temperature,
      apparent_temperature: feelsLike(now.air_temperature, windKmh),
      weather_code: symbolToCode(nextHour?.summary?.symbol_code),
      wind_speed_10m: windKmh,
      snowfall: snowCm(nextHour?.details?.precipitation_amount ?? 0, now.air_temperature),
      relative_humidity_2m: now.relative_humidity,
    },
    daily: {
      time: dates,
      weather_code: dates.map((date) => days.get(date).code),
      temperature_2m_max: dates.map((date) => days.get(date).max),
      temperature_2m_min: dates.map((date) => days.get(date).min),
      snowfall_sum: dates.map((date) => Math.round(days.get(date).snow * 10) / 10),
      wind_speed_10m_max: dates.map((date) => days.get(date).wind),
    },
  };
}

// Snow-Forecast's Japanese phrases → WMO weather codes.
const phraseToCode = (phrase = "") => {
  if (/雷/u.test(phrase)) return 95;
  if (/大雪|豪雪|吹雪/u.test(phrase)) return 75;
  if (/にわか雪/u.test(phrase)) return 85;
  if (/小雪|弱い雪/u.test(phrase)) return 71;
  if (/雪|みぞれ/u.test(phrase)) return 73;
  if (/大雨|豪雨/u.test(phrase)) return 65;
  if (/にわか雨/u.test(phrase)) return 80;
  if (/小雨|霧雨/u.test(phrase)) return 61;
  if (/雨/u.test(phrase)) return 63;
  if (/霧/u.test(phrase)) return 45;
  if (/一部曇り|晴れ時々曇り/u.test(phrase)) return 2;
  if (/曇/u.test(phrase)) return 3;
  return phrase ? 0 : 1;
};

// Snow-Forecast words some phrases plainly; these read better in Chinese.
const PHRASE_LABELS = { 晴れる: "晴朗", 晴れ: "晴朗", 一部曇り: "局部多雲", 曇り: "陰天", 小雪: "小雪", 小雨: "小雨", にわか雨: "陣雨", にわか雪: "陣雪", 大雪: "大雪", 大雨: "大雨", 霧: "有霧" };

// The date and forecast slot (0 morning, 1 afternoon, 2 night) in Japan now.
const japanNow = () => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date())
      .map(({ type, value }) => [type, value]),
  );
  const hour = Number(parts.hour);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, part: hour < 12 ? 0 : hour < 18 ? 1 : 2 };
};

export function snowForecastFor(resortKey) {
  const slug = snowForecasts.resorts[resortKey];
  const data = slug && snowForecasts.forecasts[slug];
  if (!data?.days?.length) return null;
  const now = japanNow();
  // Days already over are dropped; the current weather is the slot for now.
  const days = data.days.filter((day) => day.date >= now.date);
  if (!days.length) return null;
  const period =
    data.periods?.find((item) => item.date === now.date && item.part === now.part) ??
    data.periods?.find((item) => item.date > now.date || (item.date === now.date && item.part > now.part));
  const current = period
    ? { weather: period.weather, temperature: period.temperature, wind: period.wind, snowfall: period.snowfall }
    : data.current;
  const windKmh = current.wind ?? 0;
  return {
    source: "snow-forecast",
    sourceUrl: data.sourceUrl,
    elevation: data.elevation,
    issuedAt: data.issuedAt,
    snowDepth: data.snowDepth ?? null,
    current: {
      temperature_2m: current.temperature,
      apparent_temperature: feelsLike(current.temperature, windKmh),
      weather_code: phraseToCode(current.weather),
      label: PHRASE_LABELS[current.weather] ?? current.weather,
      wind_speed_10m: windKmh,
      snowfall: current.snowfall ?? 0,
    },
    daily: {
      time: days.map((day) => day.date),
      weather_code: days.map((day) => phraseToCode(day.weather)),
      temperature_2m_max: days.map((day) => day.max),
      temperature_2m_min: days.map((day) => day.min),
      snowfall_sum: days.map((day) => day.snowfall ?? 0),
      wind_speed_10m_max: days.map((day) => day.wind ?? 0),
    },
  };
}

export async function fetchResortForecast(latitude, longitude, signal, resortKey) {
  const synced = resortKey && snowForecastFor(resortKey);
  if (synced) return synced;
  try {
    return await fetchOpenMeteo(latitude, longitude, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return fetchMetNo(latitude, longitude, signal);
  }
}

// The weather for a sight on a country map (SpotDetail.jsx): Open-Meteo for
// the place's coordinates in its own time zone, today and the next six days;
// MET Norway when Open-Meteo does not answer.
export async function fetchPlaceForecast(latitude, longitude, signal, timeZone) {
  try {
    return await fetchPlaceOpenMeteo(latitude, longitude, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return fetchMetNo(latitude, longitude, signal, timeZone);
  }
}

async function fetchPlaceOpenMeteo(latitude, longitude, signal) {
  const query = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,precipitation",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max",
    timezone: "auto",
    forecast_days: "7",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, {
    signal: withTimeout(signal, OPEN_METEO_TIMEOUT),
  });
  if (!response.ok) throw new Error("Open-Meteo request failed");
  return response.json();
}
