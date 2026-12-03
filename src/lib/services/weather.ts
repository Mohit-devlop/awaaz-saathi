import { WeatherForecastDay, WeatherResult } from "@/types";

const WEATHER_CODE_LABELS: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
};

function describeWeatherCode(code: number): string {
  return WEATHER_CODE_LABELS[code] ?? "Variable weather";
}

function buildFarmingTip(
  today: WeatherForecastDay | undefined,
  humidity: number
): string {
  if (!today) {
    return "Check soil moisture before morning irrigation.";
  }
  if (today.precipitationProb >= 60) {
    return "High rain chance ahead — postpone pesticide spraying and ensure field drainage channels are clear.";
  }
  if (today.tempMax >= 38) {
    return "High heat expected — schedule irrigation early morning or late evening to minimize evaporation.";
  }
  if (humidity >= 80) {
    return "High humidity increases fungal risk — inspect crop leaves for spots and maintain airflow.";
  }
  return "Favorable field conditions — suitable for routine weeding, fertilizer application, or harvesting.";
}

export async function fetchLiveIndianWeather(cityQuery: string): Promise<WeatherResult> {
  const query = cityQuery.trim() || "Ahmedabad";

  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      query
    )}&count=5&language=en&format=json`,
    { next: { revalidate: 1800 }, signal: AbortSignal.timeout(6000) }
  );

  if (!geoRes.ok) {
    throw new Error(`Weather geocoding failed (${geoRes.status})`);
  }

  const geoData = (await geoRes.json()) as {
    results?: {
      name: string;
      admin1?: string;
      country?: string;
      country_code?: string;
      latitude: number;
      longitude: number;
    }[];
  };

  const results = geoData.results ?? [];
  const preferred =
    results.find((r) => r.country_code === "IN") ?? results[0];

  if (!preferred) {
    throw new Error(`Could not find location "${query}". Try a nearby district or city name.`);
  }

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${preferred.latitude}&longitude=${preferred.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max` +
    `&timezone=Asia%2FKolkata&forecast_days=5`;

  const wxRes = await fetch(forecastUrl, {
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(6000),
  });
  if (!wxRes.ok) {
    throw new Error(`Open-Meteo forecast failed (${wxRes.status})`);
  }

  const wxData = (await wxRes.json()) as {
    current: {
      time: string;
      temperature_2m: number;
      relative_humidity_2m: number;
      weather_code: number;
      wind_speed_10m: number;
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
      wind_speed_10m_max: number[];
    };
  };

  const daily: WeatherForecastDay[] = wxData.daily.time.map((date, idx) => ({
    date,
    tempMax: Math.round(wxData.daily.temperature_2m_max[idx]),
    tempMin: Math.round(wxData.daily.temperature_2m_min[idx]),
    precipitationProb: wxData.daily.precipitation_probability_max[idx] ?? 0,
    windSpeedMax: Math.round(wxData.daily.wind_speed_10m_max[idx] ?? 0),
    weatherCode: wxData.daily.weather_code[idx] ?? 0,
    condition: describeWeatherCode(wxData.daily.weather_code[idx] ?? 0),
  }));

  return {
    configured: true,
    source: "open-meteo-live",
    locationName: preferred.name,
    adminRegion: [preferred.admin1, preferred.country].filter(Boolean).join(", "),
    latitude: preferred.latitude,
    longitude: preferred.longitude,
    current: {
      temperature: Math.round(wxData.current.temperature_2m),
      humidity: Math.round(wxData.current.relative_humidity_2m),
      windSpeed: Math.round(wxData.current.wind_speed_10m),
      condition: describeWeatherCode(wxData.current.weather_code),
      weatherCode: wxData.current.weather_code,
      observedAt: wxData.current.time,
    },
    daily,
    farmingTip: buildFarmingTip(daily[0], wxData.current.relative_humidity_2m),
  };
}
