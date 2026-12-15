"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CloudRain,
  Droplets,
  Info,
  MapPin,
  Mic,
  Search,
  Sprout,
  Sun,
  TrendingUp,
  Wind,
} from "lucide-react";
import { MandiResult, WeatherResult } from "@/types";

export function FarmerModule({
  defaultLocation,
  onAskVoiceAssistant,
}: {
  defaultLocation: string;
  onAskVoiceAssistant: (prompt: string) => void;
}) {
  const [city, setCity] = useState(defaultLocation || "Ahmedabad");
  const [weather, setWeather] = useState<WeatherResult | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [commodity, setCommodity] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [showDemoMandi, setShowDemoMandi] = useState(false);
  const [mandi, setMandi] = useState<MandiResult | null>(null);
  const [mandiLoading, setMandiLoading] = useState(false);

  const loadWeather = useCallback(async (targetCity: string) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await fetch(
        `/api/weather?location=${encodeURIComponent(targetCity)}`
      );
      const data = (await res.json()) as WeatherResult & { error?: string };
      if (!res.ok) {
        setWeatherError(data.error || "Could not load weather.");
      } else {
        setWeather(data);
      }
    } catch {
      setWeatherError("Network error while fetching live weather.");
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const loadMandi = useCallback(
    async (withDemo: boolean, commodityTerm = commodity, stateTerm = stateFilter) => {
      setMandiLoading(true);
      try {
        const params = new URLSearchParams();
        if (commodityTerm.trim()) params.set("commodity", commodityTerm.trim());
        if (stateTerm.trim()) params.set("state", stateTerm.trim());
        if (withDemo) params.set("demo", "true");
        const res = await fetch(`/api/mandi?${params.toString()}`);
        const data = (await res.json()) as MandiResult;
        setMandi(data);
      } catch {
        setMandi(null);
      } finally {
        setMandiLoading(false);
      }
    },
    [commodity, stateFilter]
  );

  useEffect(() => {
    const loc = defaultLocation || "Ahmedabad";
    setCity(loc);
    loadWeather(loc);
  }, [defaultLocation, loadWeather]);

  useEffect(() => {
    loadMandi(false, "", "");
    // Initial mandi load on mount only; filter changes submit via Search button/form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      {/* Live Weather Section */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                LIVE WEATHER API • OPEN-METEO
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
              Farmer Weather & Field Advisory
            </h2>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadWeather(city);
            }}
            className="flex w-full items-center gap-2 sm:w-auto"
          >
            <div className="relative min-w-0 flex-1 sm:flex-initial">
              <MapPin className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City / District"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-base sm:w-44 sm:text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={weatherLoading}
              className="min-h-[42px] shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:brightness-110"
            >
              {weatherLoading ? "Loading..." : "Check"}
            </button>
          </form>
        </div>

        {weatherError && (
          <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">
            {weatherError}
          </p>
        )}

        {weather && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="hero-aurora rounded-2xl p-4 text-white">
                <div className="text-xs text-slate-300">
                  {weather.locationName}, {weather.adminRegion}
                </div>
                <div className="mt-2 flex items-end justify-between">
                  <div>
                    <div className="text-4xl font-bold">
                      {weather.current.temperature}°C
                    </div>
                    <div className="mt-1 text-sm text-cyan-300">
                      {weather.current.condition}
                    </div>
                  </div>
                  <Sun className="h-10 w-10 text-cyan-300" />
                </div>
                <div className="mt-4 flex items-center gap-4 text-xs text-slate-200">
                  <span className="flex items-center gap-1">
                    <Droplets className="h-3.5 w-3.5 text-sky-300" />
                    {weather.current.humidity}% humidity
                  </span>
                  <span className="flex items-center gap-1">
                    <Wind className="h-3.5 w-3.5 text-emerald-300" />
                    {weather.current.windSpeed} km/h
                  </span>
                </div>
              </div>

              <div className="md:col-span-2 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {weather.daily.map((day) => (
                  <div
                    key={day.date}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center dark:border-white/10 dark:bg-[#0C0A18]"
                  >
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {new Date(day.date).toLocaleDateString("en-IN", {
                        weekday: "short",
                        day: "numeric",
                      })}
                    </span>
                    <div className="my-2 flex justify-center">
                      {day.precipitationProb >= 40 ? (
                        <CloudRain className="h-5 w-5 text-sky-500" />
                      ) : (
                        <Sun className="h-5 w-5 text-orange-500" />
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {day.tempMax}° / {day.tempMin}°
                      </div>
                      <div className="text-[10px] text-sky-600 dark:text-sky-400">
                        Rain {day.precipitationProb}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <Sprout className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <span className="font-bold">Field Tip: </span>
                {weather.farmingTip}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Voice Agricultural Assistant Prompts */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Ask Farmer Saathi by Voice
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Tap any question to ask Awaaz Saathi (asks cautious follow-up questions before giving crop or disease guidance).
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {[
            {
              title: "Crop Disease Check (Hindi)",
              prompt: "Meri fasal mein peele daag aa rahe hain.",
            },
            {
              title: "Tomorrow Weather (Gujarati)",
              prompt: `મને આવતીકાલનું ${city} નું હવામાન જણાવો.`,
            },
            {
              title: "Seasonal Crop Advice",
              prompt: `${city} ke mausam ke hisaab se is season mein kaunsi fasal acchi rahegi?`,
            },
          ].map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => onAskVoiceAssistant(item.prompt)}
              className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-violet-400 hover:bg-violet-50/40 dark:border-white/10 dark:bg-[#0C0A18] dark:hover:border-cyan-400"
            >
              <Mic className="mt-0.5 h-4 w-4 shrink-0 text-violet-500 dark:text-cyan-400" />
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {item.title}
                </div>
                <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  &ldquo;{item.prompt}&rdquo;
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Mandi Prices */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-violet-500 dark:text-cyan-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Mandi Prices (APMC)
              </h3>
            </div>
            {mandi && (
              <span
                className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  mandi.configured
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : mandi.isDemoData
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"
                }`}
              >
                {mandi.sourceLabel}
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadMandi(showDemoMandi);
            }}
            className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center"
          >
            <input
              type="text"
              value={commodity}
              onChange={(e) => setCommodity(e.target.value)}
              placeholder="Commodity (e.g. Wheat)"
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base sm:w-36 sm:py-1.5 sm:text-xs dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
            />
            <input
              type="text"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              placeholder="State (e.g. Gujarat)"
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base sm:w-36 sm:py-1.5 sm:text-xs dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white sm:py-1.5"
            >
              <Search className="h-3.5 w-3.5" />
              {mandiLoading ? "..." : "Search"}
            </button>
          </form>
        </div>

        {mandi && !mandi.configured && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-2">
                <p>{mandi.setupMessage}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showDemoMandi;
                      setShowDemoMandi(next);
                      loadMandi(next);
                    }}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                  >
                    {showDemoMandi
                      ? "Hide Demo Reference Prices"
                      : "Preview Clearly Labelled Demo Reference Prices"}
                  </button>
                  <a
                    href="https://enam.gov.in/web/dashboard/trade-data"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline"
                  >
                    Open Official e-NAM Portal
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {mandi && mandi.records.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Commodity</th>
                  <th className="py-2 pr-3 font-semibold">Market</th>
                  <th className="py-2 pr-3 font-semibold">Min (₹/q)</th>
                  <th className="py-2 pr-3 font-semibold">Modal (₹/q)</th>
                  <th className="py-2 pr-3 font-semibold">Max (₹/q)</th>
                  <th className="py-2 font-semibold">Source / Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {mandi.records.map((row, idx) => (
                  <tr key={`${row.commodity}-${row.market}-${idx}`}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">
                      {row.commodity}
                      <span className="block text-[10px] font-normal text-slate-500">
                        {row.variety}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                      {row.market}
                      <span className="block text-[10px] text-slate-500">
                        {row.district}, {row.state}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">₹{row.minPrice}</td>
                    <td className="py-2.5 pr-3 font-bold text-emerald-600 dark:text-emerald-400">
                      ₹{row.modalPrice}
                    </td>
                    <td className="py-2.5 pr-3">₹{row.maxPrice}</td>
                    <td className="py-2.5 text-[11px] text-slate-500">
                      {row.arrivalDate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
