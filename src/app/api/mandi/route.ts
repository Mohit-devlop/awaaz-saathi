import { NextRequest, NextResponse } from "next/server";
import { fetchMandiPrices } from "@/lib/services/mandi";

export async function GET(req: NextRequest) {
  const commodity = req.nextUrl.searchParams.get("commodity") || undefined;
  const state = req.nextUrl.searchParams.get("state") || undefined;
  const includeDemoFallback = req.nextUrl.searchParams.get("demo") === "true";

  try {
    const data = await fetchMandiPrices({
      commodity,
      state,
      includeDemoFallback,
    });
    return NextResponse.json(data);
  } catch (err) {
    console.error("Mandi API error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not fetch mandi prices." },
      { status: 500 }
    );
  }
}
