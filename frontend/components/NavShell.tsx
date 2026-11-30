"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

function NavIcon({ id, active }: { id: string; active: boolean }) {
  const stroke = active ? "#D99B26" : "currentColor";
  switch (id) {
    case "/":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M6 10v9a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-9" />
        </svg>
      );
    case "/map":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21s-6-5.2-6-10.5a6 6 0 1 1 12 0C18 15.8 12 21 12 21Z" />
          <circle cx="12" cy="10.5" r="2.2" />
        </svg>
      );
    case "/simulate":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 17c4-8 6 2 10-6s4-1 6-5" />
          <circle cx="4" cy="17" r="1.5" fill={stroke} />
          <circle cx="20" cy="6" r="1.5" fill={stroke} />
        </svg>
      );
    case "/explain":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z" />
          <circle cx="12" cy="12" r="2.8" />
        </svg>
      );
    case "/analytics":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 16c2.5-5 4.5-6 7-2s4.5 2 6.5-4 3-3 4.5-4" />
        </svg>
      );
    case "/reports":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 4h8l4 4v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
          <path d="M8 13h8M8 17h5" />
        </svg>
      );
    default:
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12a8.5 8.5 0 0 1-12.5 7.5L3 21l1.5-5A8.5 8.5 0 1 1 21 12Z" />
        </svg>
      );
  }
}

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/map", label: "Atlas" },
  { href: "/simulate", label: "Simulate" },
  { href: "/explain", label: "Vision" },
  { href: "/analytics", label: "Analytics" },
  { href: "/reports", label: "Reports" },
  { href: "/copilot", label: "Copilot" },
];

export default function NavShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
      <div className="relative z-10 flex h-screen text-[#F3EFE6]">
        <aside
          aria-label="Main navigation"
          className="w-16 sm:w-52 flex flex-col py-6 px-2 sm:px-3 bg-[#121514]/85 backdrop-blur-xl shadow-[8px_0_32px_rgba(0,0,0,0.3)] shrink-0"
        >
          <Link
            href="/"
            className="px-2 pb-5 mb-4 flex items-center gap-3 group"
          >
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#D99B26]/20 via-[#2E9B77]/15 to-transparent flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(243,239,230,0.12)]">
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <circle cx="5" cy="17.5" r="2.2" stroke="#D99B26" strokeWidth="1.6" />
                  <circle cx="12" cy="6" r="2.2" stroke="#2E9B77" strokeWidth="1.6" />
                  <circle cx="19" cy="16" r="2.2" stroke="#F3EFE6" strokeWidth="1.6" />
                  <path d="M6.8 15.8C8.5 13 9.8 10.5 11 7.8M13.5 7.6C15.5 10.2 16.5 12 17.8 14.2M7.2 17.5C10.5 18.2 13.5 17.8 16.8 16.3" stroke="#8F968E" strokeWidth="1.35" strokeLinecap="round" />
                </svg>
              </div>
              <div className="hidden sm:block leading-tight">
                <div className="font-display text-base font-medium text-[#F3EFE6]">Route Atlas</div>
                <div className="text-[11px] text-[#8F968E]">Resilience Lab</div>
              </div>
          </Link>

            <nav className="flex-1 space-y-1">
              {NAV.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center gap-3 px-3 py-2.5 rounded-2xl text-[13px] transition-all ${active
                        ? "bg-[#F3EFE6]/[0.08] text-[#F3EFE6] font-medium shadow-[inset_0_1px_0_rgba(243,239,230,0.08)]"
                        : "text-[#8F968E] hover:text-[#F3EFE6] hover:bg-[#F3EFE6]/[0.04]"
                      }`}
                  >
                      <span className="shrink-0">
                        <NavIcon id={item.href} active={active} />
                      </span>
                      <span className="hidden sm:inline truncate flex-1">{item.label}</span>
                  </Link>
                );
              })}
            </nav>

              <div className="hidden sm:block px-3 pt-4 text-[11px] text-[#636B63] space-y-0.5">
                <div>Study Frame</div>
                <div className="text-[#8F968E]">OSM Drive Graph</div>
              </div>
            </aside>
            <main className="flex-1 overflow-auto">{children}</main>
          </div>
          );
}
