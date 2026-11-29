import { NextRequest, NextResponse } from "next/server";
import { fetchLiveIndianWeather } from "@/lib/services/weather";

export async function GET(req: NextRequest) {
  const location = req.nextUrl.searchParams.get("location") || "Ahmedabad";
  try {
    const weather = await fetchLiveIndianWeather(location);
    return NextResponse.json(weather);
  } catch (err) {
    console.error("Weather API error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not fetch weather." },
      { status: 400 }
    );
  }
}
