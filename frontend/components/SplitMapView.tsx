"use client";

import { useEffect, useRef, useState, useCallback } from "react";

interface SplitMapViewProps {
  /** Label shown on the left (before) panel */
  beforeLabel?: string;
  /** Label shown on the right (after) panel */
  afterLabel?: string;
  /** Initial split position as a percentage (0-100) */
  initialSplit?: number;
  onSplitChange?: (pct: number) => void;
}

/**
 * Before/After split-screen map slider.
 * Renders two side-by-side labels with a draggable divider.
 * Wrap your before and after content inside and pass via children or render
 * props. This component provides the visual divider UI.
 */
export default function SplitMapView({
  beforeLabel = "Pre-Disaster",
  afterLabel = "Post-Disaster",
  initialSplit = 50,
  onSplitChange,
}: SplitMapViewProps) {
  const [splitPct, setSplitPct] = useState(initialSplit);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
      setSplitPct(pct);
      onSplitChange?.(pct);
    },
    [isDragging, onSplitChange]
  );

  const handleTouchMove = useCallback(
    (e: TouchEvent) => {
      if (!isDragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const touch = e.touches[0];
      const pct = Math.max(10, Math.min(90, ((touch.clientX - rect.left) / rect.width) * 100));
      setSplitPct(pct);
      onSplitChange?.(pct);
    },
    [isDragging, onSplitChange]
  );

  useEffect(() => {
    const stopDrag = () => setIsDragging(false);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", stopDrag);
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("touchend", stopDrag);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", stopDrag);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", stopDrag);
    };
  }, [handleMouseMove, handleTouchMove]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none"
      style={{ cursor: isDragging ? "col-resize" : "default" }}
    >
      {/* ── Before label ─────────────────────────────────────────────── */}
      <div
        className="absolute top-3 z-10 pointer-events-none"
        style={{ left: `${Math.max(8, splitPct - 18)}%` }}
      >
        <div
          className="px-3.5 py-1 rounded-full font-mono text-xs font-semibold uppercase tracking-wider backdrop-blur-md"
          style={{
            background: "rgba(22, 25, 24, 0.88)",
            border: "1px solid rgba(46, 155, 119, 0.65)",
            color: "#4DC49C",
          }}
        >
          {beforeLabel}
        </div>
      </div>

      {/* ── After label ──────────────────────────────────────────────── */}
      <div
        className="absolute top-3 z-10 pointer-events-none"
        style={{ left: `${Math.min(92, splitPct + 4)}%` }}
      >
        <div
          className="px-3.5 py-1 rounded-full font-mono text-xs font-semibold uppercase tracking-wider backdrop-blur-md"
          style={{
            background: "rgba(22, 25, 24, 0.88)",
            border: "1px solid rgba(217, 83, 79, 0.65)",
            color: "#F28B88",
          }}
        >
          {afterLabel}
        </div>
      </div>

      {/* ── Divider line ─────────────────────────────────────────────── */}
      <div
        className="absolute top-0 bottom-0 z-20"
        style={{
          left: `${splitPct}%`,
          width: "2px",
          background: "#D99B26",
          cursor: "col-resize",
          transform: "translateX(-50%)",
        }}
        onMouseDown={(e) => { e.preventDefault(); setIsDragging(true); }}
        onTouchStart={() => setIsDragging(true)}
      >
        {/* Drag handle */}
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-lg"
          style={{
            width: "34px",
            height: "34px",
            borderRadius: "9999px",
            background: "#161918",
            border: "1.5px solid #D99B26",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "col-resize",
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M5.5 3.5L2 8L5.5 12.5" stroke="#F3EFE6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M10.5 3.5L14 8L10.5 12.5" stroke="#F3EFE6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      </div>

      {/* ── Overlay: colour tint on each side ────────────────────────── */}
      <div
        className="absolute inset-0 z-5 pointer-events-none"
        style={{
          background: `linear-gradient(to right, rgba(46,155,119,0.06) 0%, transparent ${splitPct}%, rgba(217,83,79,0.06) ${splitPct}%, transparent 100%)`,
        }}
      />

      {/* ── Instructions tooltip ─────────────────────────────────────── */}
      <div
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none"
        style={{ opacity: isDragging ? 0 : 0.9, transition: "opacity 0.2s" }}
      >
        <div
          className="px-3.5 py-1 rounded-full font-mono text-xs text-[#C7C2B6] backdrop-blur-md"
          style={{ background: "rgba(22, 25, 24, 0.88)", border: "1px solid rgba(243, 239, 230, 0.1)" }}
        >
          Drag divider to compare
        </div>
      </div>
    </div>
  );
}
