"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getGraphSource, type GraphSourceResponse } from "@/lib/api";
import evaluation from "../public/road-pilot/evaluation.json";

type ComparePair = "sat-pred" | "sat-ref" | "ref-pred";

const LAYER_IMG: Record<ComparePair, { left: string; right: string; leftLabel: string; rightLabel: string }> = {
  "sat-pred": {
    left: "/road-pilot/tile.png",
    right: "/road-pilot/prediction.png",
    leftLabel: "Satellite",
    rightLabel: "Prediction",
  },
  "sat-ref": {
    left: "/road-pilot/tile.png",
    right: "/road-pilot/reference.png",
    leftLabel: "Satellite",
    rightLabel: "Reference",
  },
  "ref-pred": {
    left: "/road-pilot/reference.png",
    right: "/road-pilot/prediction.png",
    leftLabel: "Reference",
    rightLabel: "Prediction",
  },
};

export default function DashboardPage() {
  const [graph, setGraph] = useState<GraphSourceResponse["analysis_graph"]>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("Reading active network");
  const [compareMode, setCompareMode] = useState<ComparePair>("sat-pred");
  const [splitPct, setSplitPct] = useState(52);

  useEffect(() => {
    getGraphSource()
      .then((r) => {
        setGraph(r.analysis_graph);
        setStatus(r.analysis_graph ? "Active road network verified" : "Road network unavailable");
      })
      .catch((e) => setStatus(e.message))
      .finally(() => setLoading(false));
  }, []);

  const activePair = LAYER_IMG[compareMode];

  return (
    <div className="min-h-screen bg-[#0F1110] px-5 py-8 text-[#F3EFE6] sm:px-8 lg:px-12">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#2A2F2C] pb-4">
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-xs text-[#D99B26]">01</span>
            <h1 className="font-display text-xl font-medium tracking-tight text-[#F3EFE6]">
              Route Resilience Survey
            </h1>
          </div>
          <div className="font-mono text-[11px] text-[#8F968E]" role="status">
            {status}
          </div>
        </header>

        <section className="grid gap-8 border border-[#2A2F2C] bg-[#161918] p-6 rounded-sm lg:grid-cols-[1.2fr_1fr] lg:p-8">
          <div className="flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="font-mono text-[11px] uppercase tracking-widest text-[#D99B26]">
                Network Perturbation &amp; Access Audit
              </div>
              <h2 className="font-display text-4xl font-medium leading-[1.12] tracking-tight text-[#F3EFE6] md:text-5xl">
                Can the journey still be made?
              </h2>
              <p className="max-w-xl text-sm leading-relaxed text-[#C7C2B6] sm:text-base">
                Pick two endpoints on the mapped drive network. Close junctions, apply a terrain flood level, or inspect road extraction accuracy before updating routing maps.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/simulate"
                className="inline-flex items-center rounded-sm bg-[#D99B26] px-4 py-2.5 text-sm font-semibold text-[#0F1110] transition-colors hover:bg-[#E5AC3B]"
              >
                Open Closure Planner
              </Link>
              <Link
                href="/map"
                className="inline-flex items-center rounded-sm border border-[#2A2F2C] bg-[#1E2320] px-4 py-2.5 text-sm text-[#F3EFE6] transition-colors hover:border-[#8F968E]"
              >
                Inspect Network Atlas
              </Link>
              <Link
                href="/explain"
                className="inline-flex items-center rounded-sm border border-[#2A2F2C] px-4 py-2.5 text-sm text-[#C7C2B6] transition-colors hover:text-[#F3EFE6] hover:border-[#8F968E]"
              >
                Run Model Audit
              </Link>
            </div>
          </div>

          <div className="border border-[#2A2F2C] bg-[#0B0D0C] p-5 rounded-sm flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-[#2A2F2C] pb-3">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#8F968E]">
                Active Graph Artifact
              </span>
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded-sm border ${
                  loading
                    ? "border-[#2A2F2C] text-[#8F968E]"
                    : graph
                    ? "border-[#2E9B77]/40 bg-[#2E9B77]/15 text-[#4DC49C]"
                    : "border-[#D9534F]/40 bg-[#D9534F]/15 text-[#F28B88]"
                }`}
              >
                {loading ? "LOADING" : graph ? "READY" : "OFFLINE"}
              </span>
            </div>

            {loading ? (
              <div className="space-y-4 py-5 animate-pulse" aria-label="Loading road network telemetry">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="h-3 w-16 bg-[#1E2320] rounded-sm" />
                    <div className="h-8 w-24 bg-[#1E2320] rounded-sm" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 w-24 bg-[#1E2320] rounded-sm" />
                    <div className="h-8 w-24 bg-[#1E2320] rounded-sm" />
                  </div>
                </div>
                <div className="h-3 w-48 bg-[#1E2320] rounded-sm" />
                <div className="h-3 w-40 bg-[#1E2320] rounded-sm" />
              </div>
            ) : graph ? (
              <div className="space-y-4 py-4">
                <dl className="grid grid-cols-2 gap-4 border-b border-[#2A2F2C] pb-4">
                  <div>
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">Junctions</dt>
                    <dd className="font-mono text-3xl font-semibold text-[#F3EFE6] tabular-nums mt-1">
                      {graph.nodes.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">Road segments</dt>
                    <dd className="font-mono text-3xl font-semibold text-[#F3EFE6] tabular-nums mt-1">
                      {graph.edges.toLocaleString()}
                    </dd>
                  </div>
                </dl>
                <div className="space-y-1.5 text-xs">
                  <div className="text-[#C7C2B6]">OpenStreetMap drive network</div>
                  {graph.aoi_bbox && (
                    <div className="font-mono text-[11px] text-[#8F968E]">
                      Bounds {graph.aoi_bbox.south}°, {graph.aoi_bbox.west}° to {graph.aoi_bbox.north}°, {graph.aoi_bbox.east}°
                    </div>
                  )}
                  <div className="font-mono text-[11px] text-[#8F968E]">
                    SHA-256 {graph.fingerprint.slice(0, 16)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-xs text-[#F28B88] font-mono">
                {status}
              </div>
            )}
          </div>
        </section>

        <section className="border border-[#2A2F2C] bg-[#161918] p-6 rounded-sm space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#2A2F2C] pb-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-[#2E9B77]">
                Held-out Evaluation Plate · {evaluation.example}
              </div>
              <h2 className="font-display text-2xl font-medium text-[#F3EFE6] mt-1">
                Satellite road extraction audit
              </h2>
              <p className="mt-1 text-xs text-[#C7C2B6] max-w-2xl">
                Drag the divider to compare predictions against reference road masks across {evaluation.test_tiles} held-out Paris tiles ({evaluation.test_chips} chips). White pixels indicate roads.
              </p>
            </div>

            <div className="flex border border-[#2A2F2C] bg-[#0B0D0C] rounded-sm p-0.5 text-xs font-mono">
              {([
                ["sat-pred", "Satellite / Pred"],
                ["sat-ref",  "Satellite / Ref"],
                ["ref-pred", "Ref / Pred"],
              ] as [ComparePair, string][]).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCompareMode(id)}
                  className={`px-2.5 py-1 rounded-sm transition-colors ${
                    compareMode === id
                      ? "bg-[#D99B26] text-[#0F1110] font-semibold"
                      : "text-[#8F968E] hover:text-[#F3EFE6]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] items-start">
            <div className="space-y-3">
              <div className="relative aspect-square max-h-80 w-full overflow-hidden border border-[#2A2F2C] bg-[#0B0D0C] rounded-sm select-none">
                <img
                  src={activePair.right}
                  alt={`${activePair.rightLabel} for ${evaluation.example}`}
                  className="absolute inset-0 h-full w-full object-contain"
                  style={activePair.right !== "/road-pilot/tile.png" ? { imageRendering: "pixelated" } : undefined}
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={activePair.left}
                    alt={`${activePair.leftLabel} for ${evaluation.example}`}
                    className="h-full w-full object-contain"
                    style={activePair.left !== "/road-pilot/tile.png" ? { imageRendering: "pixelated" } : undefined}
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#D99B26] pointer-events-none"
                  style={{ left: `${splitPct}%` }}
                />
                <span className="absolute top-2 left-2 px-2 py-0.5 bg-[#0F1110]/90 border border-[#2A2F2C] font-mono text-[10px] text-[#F3EFE6] rounded-sm">
                  {activePair.leftLabel}
                </span>
                <span className="absolute top-2 right-2 px-2 py-0.5 bg-[#0F1110]/90 border border-[#2A2F2C] font-mono text-[10px] text-[#D99B26] rounded-sm">
                  {activePair.rightLabel}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] uppercase text-[#8F968E] w-20 shrink-0">
                  Curtain {splitPct}%
                </span>
                <input
                  type="range"
                  min={5}
                  max={95}
                  value={splitPct}
                  aria-label="Comparison curtain position"
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  className="flex-1 accent-[#D99B26] cursor-pointer"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["tile", "Satellite"],
                  ["reference", "Reference"],
                  ["prediction", "Prediction"],
                ] as const).map(([file, label]) => (
                  <figure key={file} className="border border-[#2A2F2C] bg-[#0B0D0C] p-1.5 rounded-sm">
                    <img
                      src={`/road-pilot/${file}.png`}
                      alt={`${label} for ${evaluation.example}`}
                      className="aspect-square w-full object-contain"
                      style={file !== "tile" ? { imageRendering: "pixelated" } : undefined}
                    />
                    <figcaption className="mt-1.5 font-mono text-[10px] text-[#C7C2B6] text-center">
                      {label}
                    </figcaption>
                  </figure>
                ))}
              </div>

              <dl className="grid grid-cols-2 gap-3 border border-[#2A2F2C] bg-[#0B0D0C] p-3.5 rounded-sm font-mono text-xs">
                <div>
                  <dt className="text-[10px] text-[#8F968E] uppercase">Road Recall</dt>
                  <dd className="text-base text-[#F3EFE6] font-semibold mt-0.5">
                    {(evaluation.recall * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[#8F968E] uppercase">Precision</dt>
                  <dd className="text-base text-[#F3EFE6] font-semibold mt-0.5">
                    {(evaluation.precision * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[#8F968E] uppercase">Foreground IoU</dt>
                  <dd className="text-base text-[#D99B26] font-semibold mt-0.5">
                    {(evaluation.iou * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[#8F968E] uppercase">Surviving Paths</dt>
                  <dd className="text-base text-[#4DC49C] font-semibold mt-0.5">
                    {evaluation.pair_test.connected_in_prediction} / {evaluation.pair_test.reference_pairs}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                <Link
                  href="/explain"
                  className="font-mono text-[#D99B26] hover:underline"
                >
                  Run SegFormer on a tile
                </Link>
                <a
                  href={evaluation.source}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[#8F968E] hover:text-[#F3EFE6] underline"
                >
                  SpaceNet 3 ({evaluation.license})
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
