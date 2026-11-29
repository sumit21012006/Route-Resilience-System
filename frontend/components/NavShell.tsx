"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/",          code: "01", label: "Overview" },
  { href: "/map",       code: "02", label: "Map" },
  { href: "/simulate",  code: "03", label: "Simulate" },
  { href: "/explain",   code: "04", label: "Explain" },
  { href: "/analytics", code: "05", label: "Analytics" },
  { href: "/reports",   code: "06", label: "Reports" },
  { href: "/copilot",   code: "07", label: "Copilot" },
];

export default function NavShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="flex h-screen bg-[#0F1110] text-[#F3EFE6]">
      <aside
        aria-label="Main navigation"
        className="w-16 sm:w-44 flex flex-col py-4 border-r border-[#2A2F2C] bg-[#161918] shrink-0"
      >
        <Link
          href="/"
          className="px-3 sm:px-4 pb-4 mb-3 border-b border-[#2A2F2C] flex items-center gap-2.5 group"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle cx="5" cy="18" r="2.2" stroke="#D99B26" strokeWidth="1.6" />
            <circle cx="12" cy="6" r="2.2" stroke="#2E9B77" strokeWidth="1.6" />
            <circle cx="19" cy="16" r="2.2" stroke="#F3EFE6" strokeWidth="1.6" />
            <path d="M6.3 16.1L10.8 7.9M13.3 7.8L17.6 14.2M7.2 17.7L16.8 16.3" stroke="#8F968E" strokeWidth="1.3" />
          </svg>
          <div className="hidden sm:block leading-tight">
            <div className="font-display text-sm font-semibold text-[#F3EFE6]">Route Atlas</div>
            <div className="font-mono text-[9px] tracking-widest uppercase text-[#8F968E]">
              Resilience Lab
            </div>
          </div>
        </Link>

        <nav className="flex-1 px-2 space-y-1">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                className={`relative flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-xs transition-colors ${
                  active
                    ? "bg-[#1E2320] text-[#F3EFE6] font-medium"
                    : "text-[#8F968E] hover:text-[#F3EFE6] hover:bg-[#1E2320]/60"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1 bottom-1 w-0.5 bg-[#D99B26]"
                  />
                )}
                <span
                  className={`font-mono text-[10px] ${
                    active ? "text-[#D99B26]" : "text-[#636B63]"
                  }`}
                >
                  {item.code}
                </span>
                <span className="hidden sm:inline truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden sm:block px-4 pt-3 border-t border-[#2A2F2C] font-mono text-[10px] text-[#8F968E] space-y-0.5">
          <div className="uppercase tracking-wider text-[#636B63]">Study Frame</div>
          <div>OSM Drive Graph</div>
        </div>
      </aside>
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
