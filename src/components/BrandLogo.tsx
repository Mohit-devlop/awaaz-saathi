"use client";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0A1936] via-[#122B59] to-[#081226] shadow-md ring-1 ring-white/15">
        <svg
          viewBox="0 0 36 36"
          className="h-6 w-6"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M8 18C8 12.477 12.477 8 18 8C23.523 8 28 12.477 28 18"
            stroke="#FF9933"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <rect x="15.5" y="11.5" width="5" height="10" rx="2.5" fill="#FFFFFF" />
          <path
            d="M12.5 18.5C12.5 21.538 14.962 24 18 24C21.038 24 23.5 21.538 23.5 18.5"
            stroke="#22C55E"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M18 24V28"
            stroke="#22C55E"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              AWAAZ SAATHI
            </span>
            <span className="rounded-full bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400">
              AI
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
