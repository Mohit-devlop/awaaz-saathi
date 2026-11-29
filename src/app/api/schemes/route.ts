import { NextRequest, NextResponse } from "next/server";
import { OFFICIAL_SCHEMES } from "@/lib/constants/schemes";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";
  const category = req.nextUrl.searchParams.get("category")?.trim().toLowerCase() || "all";

  const filtered = OFFICIAL_SCHEMES.filter((scheme) => {
    const matchesCategory = category === "all" || scheme.category === category;
    const matchesQuery =
      !q ||
      scheme.name.toLowerCase().includes(q) ||
      scheme.shortName.toLowerCase().includes(q) ||
      scheme.summary.toLowerCase().includes(q) ||
      scheme.ministry.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });

  return NextResponse.json({
    schemes: filtered,
    verifiedSource: "Official Government Portals (.gov.in / .nic.in)",
  });
}
