"use client";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3 select-none">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E1042] via-[#0D081C] to-[#082436] shadow-md shadow-violet-950/30 ring-1 ring-violet-400/45">
        <svg
          viewBox="0 0 64 64"
          className="h-7 w-7"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="brandCore" x1="32" y1="14" x2="32" y2="47" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#67E8F9" />
              <stop offset="100%" stopColor="#2DD4BF" />
            </linearGradient>
            <linearGradient id="brandArc" x1="18" y1="47" x2="46" y2="47" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C084FC" />
              <stop offset="50%" stopColor="#F472B6" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
          </defs>
          <rect x="13" y="29" width="4" height="12" rx="2" fill="#A855F7" />
          <rect x="20.5" y="21.5" width="4.2" height="22.5" rx="2.1" fill="#EC4899" />
          <rect x="29.5" y="14" width="5" height="32" rx="2.5" fill="url(#brandCore)" />
          <rect x="39.3" y="21.5" width="4.2" height="22.5" rx="2.1" fill="#38BDF8" />
          <rect x="47" y="29" width="4" height="12" rx="2" fill="#2DD4BF" />
          <path
            d="M17.5 47.5C21.8 51.4 26.8 53 32 53C37.2 53 42.2 51.4 46.5 47.5"
            stroke="url(#brandArc)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <g aria-hidden="true">
            <rect x="47.5" y="7" width="5" height="9" rx="2.5" fill="#67E8F9" />
            <path
              d="M45.5 14C45.5 16.485 47.515 18.5 50 18.5C52.485 18.5 54.5 16.485 54.5 14"
              stroke="#67E8F9"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M50 18.5V21.5M47.8 21.5H52.2"
              stroke="#67E8F9"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-black tracking-tight text-slate-950 dark:text-white">
              AWAAZ{" "}
              <span className="bg-gradient-to-r from-violet-600 via-fuchsia-500 to-cyan-500 dark:from-violet-400 dark:via-fuchsia-400 dark:to-cyan-300 bg-clip-text text-transparent">
                SAATHI
              </span>
            </span>
            <span className="rounded-full border border-cyan-500/30 bg-gradient-to-r from-violet-500/15 to-cyan-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-violet-700 dark:text-cyan-300">
              Voice AI
            </span>
          </div>
          <p className="hidden sm:block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Your Voice. Your Language. Your Digital Future.
          </p>
        </div>
      )}
    </div>
  );
}
