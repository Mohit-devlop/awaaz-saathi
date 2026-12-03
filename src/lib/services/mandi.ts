import { MandiPriceRow, MandiResult } from "@/types";

/**
 * Clearly labelled Demo Reference Mandi Rates (shown ONLY when user explicitly opts into Demo preview
 * because DATA_GOV_API_KEY is not configured). Never presented as live market prices.
 */
export const DEMO_MANDI_REFERENCE: MandiPriceRow[] = [
  {
    commodity: "Wheat (Lokwan)",
    variety: "FAQ",
    market: "Rajkot APMC",
    district: "Rajkot",
    state: "Gujarat",
    minPrice: 2350,
    maxPrice: 2680,
    modalPrice: 2540,
    arrivalDate: "Demo Reference",
  },
  {
    commodity: "Cotton (Kapas)",
    variety: "Shankar-6",
    market: "Gondal APMC",
    district: "Rajkot",
    state: "Gujarat",
    minPrice: 6900,
    maxPrice: 7480,
    modalPrice: 7210,
    arrivalDate: "Demo Reference",
  },
  {
    commodity: "Groundnut",
    variety: "G-20",
    market: "Junagadh APMC",
    district: "Junagadh",
    state: "Gujarat",
    minPrice: 5400,
    maxPrice: 6150,
    modalPrice: 5820,
    arrivalDate: "Demo Reference",
  },
  {
    commodity: "Onion",
    variety: "Red",
    market: "Lasalgaon APMC",
    district: "Nashik",
    state: "Maharashtra",
    minPrice: 1800,
    maxPrice: 2650,
    modalPrice: 2280,
    arrivalDate: "Demo Reference",
  },
  {
    commodity: "Soybean",
    variety: "Yellow",
    market: "Indore APMC",
    district: "Indore",
    state: "Madhya Pradesh",
    minPrice: 4150,
    maxPrice: 4580,
    modalPrice: 4390,
    arrivalDate: "Demo Reference",
  },
];

// Official Agmarknet Current Daily Price resource on data.gov.in
const AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";

export async function fetchMandiPrices(options: {
  commodity?: string;
  state?: string;
  includeDemoFallback?: boolean;
}): Promise<MandiResult> {
  const apiKey = process.env.DATA_GOV_API_KEY?.trim();

  if (!apiKey) {
    const filteredDemo = options.includeDemoFallback
      ? DEMO_MANDI_REFERENCE.filter((row) => {
          const matchesCommodity =
            !options.commodity ||
            row.commodity.toLowerCase().includes(options.commodity.toLowerCase());
          const matchesState =
            !options.state ||
            row.state.toLowerCase().includes(options.state.toLowerCase());
          return matchesCommodity && matchesState;
        })
      : [];

    return {
      configured: false,
      isDemoData: Boolean(options.includeDemoFallback),
      sourceLabel: options.includeDemoFallback
        ? "DEMO REFERENCE ONLY (Not Live Market Data)"
        : "Live Mandi API Not Configured",
      setupMessage:
        "Live Agmarknet Mandi API requires DATA_GOV_API_KEY in .env.local (free registration at data.gov.in). You can inspect clearly labelled Demo Reference data or check enam.gov.in.",
      records: filteredDemo,
    };
  }

  const params = new URLSearchParams({
    "api-key": apiKey,
    format: "json",
    limit: "15",
  });
  if (options.commodity?.trim()) {
    params.set("filters[commodity]", options.commodity.trim());
  }
  if (options.state?.trim()) {
    params.set("filters[state]", options.state.trim());
  }

  const res = await fetch(
    `https://api.data.gov.in/resource/${AGMARKNET_RESOURCE_ID}?${params.toString()}`,
    { next: { revalidate: 1800 }, signal: AbortSignal.timeout(7000) }
  );

  if (!res.ok) {
    throw new Error(`data.gov.in Mandi API failed (${res.status})`);
  }

  const data = (await res.json()) as {
    records?: {
      commodity?: string;
      variety?: string;
      market?: string;
      district?: string;
      state?: string;
      min_price?: string;
      max_price?: string;
      modal_price?: string;
      arrival_date?: string;
    }[];
  };

  const records: MandiPriceRow[] = (data.records ?? []).map((r) => ({
    commodity: r.commodity || "Unknown",
    variety: r.variety || "FAQ",
    market: r.market || "APMC",
    district: r.district || "",
    state: r.state || "",
    minPrice: Number(r.min_price ?? 0),
    maxPrice: Number(r.max_price ?? 0),
    modalPrice: Number(r.modal_price ?? 0),
    arrivalDate: r.arrival_date || "",
  }));

  return {
    configured: true,
    isDemoData: false,
    sourceLabel: "Live Agmarknet Data (data.gov.in)",
    records,
  };
}
