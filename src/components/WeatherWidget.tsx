import { useEffect, useRef, useState } from "react";

type Language = "en" | "hi";

type CityConfig = {
  id: string;
  nameEn: string;
  nameHi: string;
  lat: number;
  lon: number;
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

const INDIAN_CITIES: CityConfig[] = [
  { id: "delhi", nameEn: "New Delhi", nameHi: "नई दिल्ली", lat: 28.6139, lon: 77.209 },
  { id: "mumbai", nameEn: "Mumbai", nameHi: "मुंबई", lat: 19.076, lon: 72.8777 },
  { id: "bengaluru", nameEn: "Bengaluru", nameHi: "बेंगलुरु", lat: 12.9716, lon: 77.5946 },
  { id: "kolkata", nameEn: "Kolkata", nameHi: "कोलकाता", lat: 22.5726, lon: 88.3639 },
  { id: "chennai", nameEn: "Chennai", nameHi: "चेन्नई", lat: 13.0827, lon: 80.2707 },
  { id: "hyderabad", nameEn: "Hyderabad", nameHi: "हैदराबाद", lat: 17.385, lon: 78.4867 },
  { id: "jaipur", nameEn: "Jaipur", nameHi: "जयपुर", lat: 26.9124, lon: 75.7873 },
  { id: "lucknow", nameEn: "Lucknow", nameHi: "लखनऊ", lat: 26.8467, lon: 80.9462 },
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
  const parsed = new Date(`${dateStr}T00:00:00+05:30`);
  return new Intl.DateTimeFormat(hi ? "hi-IN" : "en-IN", {
    weekday: "short",
  }).format(parsed);
}

type WeatherWidgetProps = {
  language: Language;
};

export default function WeatherWidget({ language }: WeatherWidgetProps) {
  const hi = language === "hi";
  const [selectedCityId, setSelectedCityId] = useState<string>("delhi");
  const [weatherMap, setWeatherMap] = useState<Record<string, CityWeather>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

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

      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      const list = Array.isArray(payload) ? payload : [payload];
      const nextMap: Record<string, CityWeather> = {};

      INDIAN_CITIES.forEach((city, idx) => {
        const entry = list[idx];
        if (!entry?.current || !entry?.daily) return;
        const daily: DailyForecast[] = (entry.daily.time || []).map(
          (date: string, dayIdx: number) => ({
            date,
            code: Number(entry.daily.weather_code?.[dayIdx] ?? 0),
            tempMax: Math.round(Number(entry.daily.temperature_2m_max?.[dayIdx] ?? 0)),
            tempMin: Math.round(Number(entry.daily.temperature_2m_min?.[dayIdx] ?? 0)),
          })
        );
        nextMap[city.id] = {
          cityId: city.id,
          temperature: Math.round(Number(entry.current.temperature_2m)),
          apparentTemperature: Math.round(Number(entry.current.apparent_temperature)),
          humidity: Math.round(Number(entry.current.relative_humidity_2m)),
          windSpeed: Math.round(Number(entry.current.wind_speed_10m)),
          weatherCode: Number(entry.current.weather_code),
          daily,
        };
      });

      setWeatherMap(nextMap);
    } catch (err) {
      console.error("Failed to fetch live Indian city weather:", err);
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

  const activeCity =
    INDIAN_CITIES.find((c) => c.id === selectedCityId) ?? INDIAN_CITIES[0];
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
        aria-label={hi ? "भारत के प्रमुख शहरों का मौसम देखें" : "View live Indian cities weather forecast"}
      >
        <span className="weather-icon" aria-hidden="true">
          {activeDesc.icon}
        </span>
        <span className="weather-trigger-text">
          <strong>{hi ? activeCity.nameHi : activeCity.nameEn}</strong>
          <small>
            {loading && !activeWeather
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
              <span className="eyebrow">{hi ? "लाइव भारतीय मौसम" : "LIVE INDIA WEATHER"}</span>
              <h3>
                {activeDesc.icon} {hi ? activeCity.nameHi : activeCity.nameEn}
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
