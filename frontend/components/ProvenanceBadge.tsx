"use client";

import { useState } from "react";
import type { DataProvenance, DataUnavailableError, ProvenanceStatus } from "@/lib/api";

const STATUS_STYLE: Record<ProvenanceStatus, { label: string; cls: string; mark: string; blurb: string }> = {
  measured: {
    label: "MEASURED",
    cls: "text-[#4DC49C] bg-[#2E9B77]/15 border-[#2E9B77]/35",
    mark: "M",
    blurb: "Computed from a real input artifact present on disk.",
  },
  derived: {
    label: "DERIVED",
    cls: "text-[#E09F3E] bg-[#D99B26]/12 border-[#D99B26]/35",
    mark: "D",
    blurb:
      "Computed from a measured input plus modelling constants that are not themselves measured. Read the assumptions before citing this.",
  },
  synthetic: {
    label: "SYNTHETIC",
    cls: "text-[#E09F3E] bg-[#E09F3E]/10 border-[#E09F3E]/30",
    mark: "S",
    blurb: "Produced by a placeholder model with no real input behind it. Not a measurement.",
  },
  unavailable: {
    label: "UNAVAILABLE",
    cls: "text-[#F28B88] bg-[#D9534F]/15 border-[#D9534F]/35",
    mark: "!",
    blurb: "A required input is missing. No value is shown.",
  },
};

export function ProvenanceBadge({ provenance }: { provenance?: DataProvenance }) {
  const [open, setOpen] = useState(false);
  if (!provenance) return null;

  const style = STATUS_STYLE[provenance.status] ?? STATUS_STYLE.synthetic;
  const graphInput = provenance.inputs?.find((i) => i.kind === "graph");
  const detailCount = (provenance.assumptions?.length ?? 0) + (provenance.notes?.length ?? 0);

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-2 px-2 py-1 rounded-sm border text-[10px] font-mono tracking-wider ${style.cls}`}
        aria-expanded={open}
      >
        <span className="font-bold">[{style.mark}]</span>
        <span>{style.label}</span>
        {detailCount > 0 && <span className="opacity-75">· {detailCount} note{detailCount === 1 ? "" : "s"}</span>}
        <span className="opacity-60">{open ? "hide" : "inspect"}</span>
      </button>

      {open && (
        <div className="mt-2 p-3 rounded-sm bg-[#0B0D0C] border border-[#2A2F2C] text-[11px] space-y-2">
          <p className="text-[#C7C2B6]">{style.blurb}</p>

          {graphInput?.fingerprint && (
            <div>
              <div className="text-[#8F968E] uppercase tracking-widest text-[9px] mb-0.5 font-mono">
                Graph fingerprint
              </div>
              <code className="text-[#C7C2B6] font-mono break-all">{graphInput.fingerprint.slice(0, 32)}…</code>
              <div className="text-[#8F968E] mt-0.5 font-mono">
                {graphInput.nodes?.toLocaleString()} nodes · {graphInput.edges?.toLocaleString()} edges
              </div>
            </div>
          )}

          {provenance.assumptions?.length > 0 && (
            <div>
              <div className="text-[#D99B26] uppercase tracking-widest text-[9px] mb-1 font-mono">
                Modelling assumptions
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-[#C7C2B6]">
                {provenance.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          {provenance.notes?.length > 0 && (
            <div>
              <div className="text-[#8F968E] uppercase tracking-widest text-[9px] mb-1 font-mono">Notes</div>
              <ul className="list-disc list-inside space-y-0.5 text-[#C7C2B6]">
                {provenance.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function DataUnavailablePanel({ error }: { error: DataUnavailableError }) {
  return (
    <div className="bg-[#D9534F]/10 border border-[#D9534F]/35 rounded-sm p-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="font-mono text-[11px] px-1.5 py-0.5 bg-[#D9534F]/20 text-[#F28B88] rounded-sm">503</span>
        <span className="text-[#F28B88] font-semibold text-sm">Data unavailable</span>
      </div>

      <p className="text-xs text-[#C7C2B6] mb-3">{error.message}</p>

      {error.missing?.length > 0 && (
        <div className="mb-3">
          <div className="text-[9px] uppercase tracking-widest text-[#8F968E] mb-1 font-mono">
            Missing artifacts
          </div>
          <ul className="space-y-1">
            {error.missing.map((m) => (
              <li key={m.name} className="text-[11px]">
                <code className="text-[#D99B26] font-mono">{m.path ?? m.name}</code>
                {m.obtain && <div className="text-[#8F968E] mt-0.5">{m.obtain}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[10px] text-[#8F968E]">
        Other tools remain available. Retry this feature once its data source is available.
        {error.see && <> See <code className="font-mono">{error.see}</code>.</>}
      </p>
    </div>
  );
}
