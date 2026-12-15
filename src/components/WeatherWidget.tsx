import { useEffect, useRef, useState } from "react";
import { safeFetchJson } from "../utils/http";

type Language = "en" | "hi";

type CityConfig = {
  id: string;
  nameEn: string;
  nameHi: string;
  country?: string;
  lat: number;
  lon: number;
  isCustom?: boolean;
};

type DailyForecast = {
  date: string;
  code: number;
  tempMax: number;
  tempMin: number;
};

type CityWeather = {
  cityId: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  weatherCode: number;
  daily: DailyForecast[];
};

type GeocodeResult = {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
};

const INDIAN_CITIES: CityConfig[] = [
  { id: "delhi", nameEn: "New Delhi", nameHi: "नई दिल्ली", country: "India", lat: 28.6139, lon: 77.209 },
  { id: "mumbai", nameEn: "Mumbai", nameHi: "मुंबई", country: "India", lat: 19.076, lon: 72.8777 },
  { id: "bengaluru", nameEn: "Bengaluru", nameHi: "बेंगलुरु", country: "India", lat: 12.9716, lon: 77.5946 },
  { id: "kolkata", nameEn: "Kolkata", nameHi: "कोलकाता", country: "India", lat: 22.5726, lon: 88.3639 },
  { id: "chennai", nameEn: "Chennai", nameHi: "चेन्नई", country: "India", lat: 13.0827, lon: 80.2707 },
  { id: "hyderabad", nameEn: "Hyderabad", nameHi: "हैदराबाद", country: "India", lat: 17.385, lon: 78.4867 },
  { id: "jaipur", nameEn: "Jaipur", nameHi: "जयपुर", country: "India", lat: 26.9124, lon: 75.7873 },
  { id: "lucknow", nameEn: "Lucknow", nameHi: "लखनऊ", country: "India", lat: 26.8467, lon: 80.9462 },
];

function describeWeather(code: number, hi: boolean): { icon: string; label: string } {
  if (code === 0) return { icon: "☀️", label: hi ? "साफ आसमान" : "Clear Sky" };
  if (code === 1 || code === 2) return { icon: "⛅", label: hi ? "हल्के बादल" : "Partly Cloudy" };
  if (code === 3) return { icon: "☁️", label: hi ? "बादल छाए" : "Overcast" };
  if (code === 45 || code === 48) return { icon: "🌫️", label: hi ? "कोहरा" : "Foggy" };
  if (code >= 51 && code <= 57) return { icon: "🌦️", label: hi ? "हल्की बूंदाबांदी" : "Drizzle" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { icon: "🌧️", label: hi ? "बारिश" : "Rain" };
  }
  if (code >= 71 && code <= 77) return { icon: "❄️", label: hi ? "बर्फबारी" : "Snow" };
  if (code >= 95) return { icon: "⛈️", label: hi ? "आंधी-तूफान" : "Thunderstorm" };
  return { icon: "🌤️", label: hi ? "सुहावना मौसम" : "Fair" };
}

function formatDay(dateStr: string, index: number, hi: boolean): string {
  if (index === 0) return hi ? "आज" : "Today";
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const parsed = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return new Intl.DateTimeFormat(hi ? "hi-IN" : "en-IN", {
    weekday: "short",
    timeZone: "UTC",
  }).format(parsed);
}

type WeatherWidgetProps = {
  language: Language;
};

export default function WeatherWidget({ language }: WeatherWidgetProps) {
  const hi = language === "hi";
  const [selectedCityId, setSelectedCityId] = useState<string>("delhi");
  const [customCity, setCustomCity] = useState<CityConfig | null>(null);
  const [weatherMap, setWeatherMap] = useState<Record<string, CityWeather>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingCustom, setLoadingCustom] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  const parseForecastEntry = (cityId: string, entry: any): CityWeather | null => {
    if (!entry?.current || !entry?.daily) return null;
    const daily: DailyForecast[] = (entry.daily.time || []).map(
      (date: string, dayIdx: number) => ({
        date,
        code: Number(entry.daily.weather_code?.[dayIdx] ?? 0),
        tempMax: Math.round(Number(entry.daily.temperature_2m_max?.[dayIdx] ?? 0)),
        tempMin: Math.round(Number(entry.daily.temperature_2m_min?.[dayIdx] ?? 0)),
      })
    );
    return {
      cityId,
      temperature: Math.round(Number(entry.current.temperature_2m)),
      apparentTemperature: Math.round(Number(entry.current.apparent_temperature)),
      humidity: Math.round(Number(entry.current.relative_humidity_2m)),
      windSpeed: Math.round(Number(entry.current.wind_speed_10m)),
      weatherCode: Number(entry.current.weather_code),
      daily,
    };
  };

  const fetchCustomCityWeather = async (city: CityConfig) => {
    setLoadingCustom(true);
    setError(false);
    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
        `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`;
      const res = await safeFetchJson<unknown>(url);
      if (!res.ok) throw new Error(res.errorText || `HTTP ${res.status}`);
      const parsed = parseForecastEntry(city.id, res.data);
      if (parsed) {
        setWeatherMap((prev) => ({ ...prev, [city.id]: parsed }));
      }
    } catch (err) {
      console.error("Failed to fetch custom global city weather:", err);
      setError(true);
    } finally {
      setLoadingCustom(false);
    }
  };

  const fetchAllCitiesWeather = async () => {
    setLoading(true);
    setError(false);
    try {
      const lats = INDIAN_CITIES.map((c) => c.lat).join(",");
      const lons = INDIAN_CITIES.map((c) => c.lon).join(",");
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
        `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FKolkata&forecast_days=5`;

      const res = await safeFetchJson<unknown>(url);
      if (!res.ok) throw new Error(res.errorText || `HTTP ${res.status}`);
      const payload = res.data;
      const list = Array.isArray(payload) ? payload : [payload];
      const nextMap: Record<string, CityWeather> = {};

      INDIAN_CITIES.forEach((city, idx) => {
        const parsed = parseForecastEntry(city.id, list[idx]);
        if (parsed) nextMap[city.id] = parsed;
      });

      setWeatherMap((prev) => ({ ...prev, ...nextMap }));

      if (customCity && selectedCityId === customCity.id) {
        await fetchCustomCityWeather(customCity);
      }
    } catch (err) {
      console.error("Failed to fetch live weather:", err);
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAllCitiesWeather();
    const interval = window.setInterval(() => {
      void fetchAllCitiesWeather();
    }, 10 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          q
        )}&count=6&language=en&format=json`;
        const res = await safeFetchJson<{ results?: GeocodeResult[] }>(url);
        if (!res.ok) throw new Error(res.errorText || `HTTP ${res.status}`);
        if (!cancelled) {
          setSearchResults(Array.isArray(res.data.results) ? res.data.results : []);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
          setSearchError(
            hi ? "स्थान खोजने में समस्या आई। पुनः प्रयास करें।" : "Location search failed. Try again."
          );
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, hi]);

  const handleSelectGlobalLocation = async (item: GeocodeResult) => {
    const cityId = `global-${item.id}`;
    const newCity: CityConfig = {
      id: cityId,
      nameEn: item.name,
      nameHi: item.name,
      country: item.country,
      lat: item.latitude,
      lon: item.longitude,
      isCustom: true,
    };
    setCustomCity(newCity);
    setSelectedCityId(cityId);
    setSearchQuery("");
    setSearchResults([]);
    await fetchCustomCityWeather(newCity);
  };

  const activeCity =
    (customCity && selectedCityId === customCity.id ? customCity : null) ||
    INDIAN_CITIES.find((c) => c.id === selectedCityId) ||
    INDIAN_CITIES[0];

  const activeWeather = weatherMap[activeCity.id];
  const activeDesc = activeWeather
    ? describeWeather(activeWeather.weatherCode, hi)
    : { icon: "🌤️", label: hi ? "लोड हो रहा है" : "Loading" };

  return (
    <div className="weather-widget" ref={containerRef}>
      <button
        type="button"
        className="weather-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={hi ? "भारत और विश्व के मौसम का हाल देखें" : "View live Indian and global weather forecast"}
      >
        <span className="weather-icon" aria-hidden="true">
          {activeDesc.icon}
        </span>
        <span className="weather-trigger-text">
          <strong>{hi ? activeCity.nameHi : activeCity.nameEn}</strong>
          <small>
            {(loading || loadingCustom) && !activeWeather
              ? hi
                ? "लोड..."
                : "Loading..."
              : error && !activeWeather
              ? hi
                ? "ऑफलाइन"
                : "Unavailable"
              : `${activeWeather?.temperature ?? "--"}°C · ${activeDesc.label}`}
          </small>
        </span>
        <span className="weather-caret" aria-hidden="true">
          {open ? "▲" : "▼"}
        </span>
      </button>

      {open && (
        <div className="weather-popover" role="region" aria-label={hi ? "मौसम पूर्वानुमान" : "Weather Forecast"}>
          <div className="weather-popover-header">
            <div>
              <span className="eyebrow">
                {activeCity.isCustom
                  ? hi
                    ? "विश्व मौसम खोज"
                    : "GLOBAL LIVE WEATHER"
                  : hi
                  ? "लाइव भारतीय मौसम"
                  : "LIVE INDIA WEATHER"}
              </span>
              <h3>
                {activeDesc.icon} {hi ? activeCity.nameHi : activeCity.nameEn}
                {activeCity.country && activeCity.isCustom ? (
                  <small className="weather-country-subtitle"> · {activeCity.country}</small>
                ) : null}
              </h3>
            </div>
            <button
              type="button"
              className="weather-refresh-btn"
              onClick={() => void fetchAllCitiesWeather()}
              title={hi ? "ताज़ा करें" : "Refresh"}
            >
              ↻ {hi ? "रिफ्रेश" : "Refresh"}
            </button>
          </div>

          <div className="weather-search-wrap">
            <div className="weather-search-input-row">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  hi
                    ? "कोई भी देश या शहर खोजें (London, Tokyo, Dubai)..."
                    : "Search any country or city worldwide..."
                }
                aria-label={hi ? "देश या शहर खोजें" : "Search country or city"}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="weather-search-clear"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchResults([]);
                  }}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            {(searching || searchError || searchQuery.trim().length >= 2) && (
              <div className="weather-search-results">
                {searching && (
                  <div className="weather-search-status">
                    {hi ? "शहर खोजे जा रहे हैं..." : "Searching global locations..."}
                  </div>
                )}
                {!searching && searchError && (
                  <div className="weather-search-status error">{searchError}</div>
                )}
                {!searching && !searchError && searchResults.length === 0 && (
                  <div className="weather-search-status">
                    {hi ? "कोई शहर या देश नहीं मिला।" : "No matching city or country found."}
                  </div>
                )}
                {!searching &&
                  searchResults.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className="weather-search-item"
                      onClick={() => void handleSelectGlobalLocation(item)}
                    >
                      <strong>{item.name}</strong>
                      <span>
                        {[item.admin1, item.country].filter(Boolean).join(", ")}
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {error && !activeWeather ? (
            <div className="weather-error">
              <p>
                {hi
                  ? "लाइव मौसम डेटा लोड नहीं हो सका। कृपया पुनः प्रयास करें।"
                  : "Could not load live weather right now."}
              </p>
              <button
                type="button"
                className="primary-btn"
                onClick={() => void fetchAllCitiesWeather()}
              >
                {hi ? "पुनः प्रयास करें" : "Retry"}
              </button>
            </div>
          ) : (
            <>
              {activeWeather && (
                <div className="weather-current-card">
                  <div className="weather-temp-main">
                    <span className="weather-big-temp">{activeWeather.temperature}°C</span>
                    <span>{activeDesc.label}</span>
                  </div>
                  <div className="weather-metrics">
                    <span>
                      {hi ? "महसूस" : "Feels"}: <strong>{activeWeather.apparentTemperature}°C</strong>
                    </span>
                    <span>
                      {hi ? "नमी" : "Humidity"}: <strong>{activeWeather.humidity}%</strong>
                    </span>
                    <span>
                      {hi ? "हवा" : "Wind"}: <strong>{activeWeather.windSpeed} km/h</strong>
                    </span>
                  </div>
                </div>
              )}

              {activeWeather?.daily && activeWeather.daily.length > 0 && (
                <div className="weather-forecast-section">
                  <div className="weather-section-label">
                    {hi ? "5-दिन का पूर्वानुमान" : "5-Day Forecast"}
                  </div>
                  <div className="weather-forecast-grid">
                    {activeWeather.daily.map((day, idx) => {
                      const info = describeWeather(day.code, hi);
                      return (
                        <div className="weather-forecast-day" key={day.date}>
                          <span className="forecast-day-name">{formatDay(day.date, idx, hi)}</span>
                          <span className="forecast-day-icon" title={info.label}>
                            {info.icon}
                          </span>
                          <span className="forecast-temps">
                            <strong>{day.tempMax}°</strong> / {day.tempMin}°
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="weather-cities-section">
                <div className="weather-section-label">
                  {hi ? "प्रमुख भारतीय शहर" : "Major Indian Cities"}
                </div>
                <div className="weather-cities-grid">
                  {customCity && (
                    <button
                      type="button"
                      className={
                        selectedCityId === customCity.id
                          ? "weather-city-chip active weather-city-chip-wide"
                          : "weather-city-chip weather-city-chip-wide"
                      }
                      onClick={() => setSelectedCityId(customCity.id)}
                    >
                      <span className="city-chip-name">
                        🌐 {customCity.nameEn}
                        {customCity.country ? `, ${customCity.country}` : ""}
                      </span>
                      <span className="city-chip-temp">
                        {weatherMap[customCity.id] ? `${weatherMap[customCity.id].temperature}°C` : "--"}
                      </span>
                    </button>
                  )}
                  {INDIAN_CITIES.map((city) => {
                    const cw = weatherMap[city.id];
                    const desc = cw ? describeWeather(cw.weatherCode, hi) : null;
                    const isSelected = city.id === activeCity.id;
                    return (
                      <button
                        type="button"
                        key={city.id}
                        className={isSelected ? "weather-city-chip active" : "weather-city-chip"}
                        onClick={() => setSelectedCityId(city.id)}
                      >
                        <span className="city-chip-name">
                          {desc ? `${desc.icon} ` : ""}
                          {hi ? city.nameHi : city.nameEn}
                        </span>
                        <span className="city-chip-temp">
                          {cw ? `${cw.temperature}°C` : "--"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
