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
            <div className="min-h-screen px-6 py-9 text-[#F3EFE6] sm:px-10 lg:px-14">
              <div className="mx-auto max-w-6xl space-y-12">
                <header className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-full ${loading
                          ? "bg-[#8F968E] animate-pulse"
                          : graph
                            ? "bg-[#2E9B77] shadow-[0_0_12px_rgba(46,155,119,0.75)]"
                            : "bg-[#D9534F]"
                        }`}
                    />
                    <h1 className="font-display text-2xl font-medium tracking-tight text-[#F3EFE6]">
                      Route Resilience Survey
                    </h1>
                  </div>
                  <div
                    className="surface-glass rounded-full px-4 py-1.5 text-xs text-[#C7C2B6]"
                    role="status"
                  >
                    {status}
                  </div>
                </header>

                    {/* Open asymmetric overview statement paired with borderless floating graph telemetry */}
                    <section className="grid items-center gap-10 lg:grid-cols-[1.25fr_0.9fr]">
                      <div className="space-y-6">
                        <div className="space-y-4">
                            <p className="text-xs font-medium tracking-wide text-[#D99B26]">
                              Network Perturbation &amp; Access Audit
                          </p>
                          <h2 className="font-display text-4xl font-medium leading-[1.1] tracking-tight text-[#F3EFE6] md:text-5xl">
                            Can the journey still be made?
                          </h2>
                          <p className="max-w-xl text-sm leading-relaxed text-[#C7C2B6] sm:text-base">
                            Pick two endpoints on the mapped drive network. Close junctions, apply a terrain flood level, or inspect road extraction accuracy before updating routing maps.
                          </p>
                        </div>

                          <div className="flex flex-wrap gap-3 pt-1">
                            <Link
                              href="/simulate"
                              className="inline-flex items-center rounded-full bg-[#D99B26] px-6 py-2.5 text-sm font-semibold text-[#0F1110] shadow-[0_8px_24px_-6px_rgba(217,155,38,0.55)] transition-all hover:bg-[#E5AC3B]"
                            >
                              Open Closure Planner
                            </Link>
                            <Link
                              href="/map"
                              className="inline-flex items-center rounded-full bg-[#F3EFE6]/[0.06] px-5 py-2.5 text-sm text-[#F3EFE6] backdrop-blur-sm transition-colors hover:bg-[#F3EFE6]/[0.11]"
                            >
                              Inspect Network Atlas
                            </Link>
                            <Link
                              href="/explain"
                              className="inline-flex items-center rounded-full px-5 py-2.5 text-sm text-[#C7C2B6] transition-colors hover:bg-[#F3EFE6]/[0.05] hover:text-[#F3EFE6]"
                            >
                              Run Model Audit
                            </Link>
                          </div>
                        </div>

                              <div
                                className="surface-glass relative overflow-hidden rounded-3xl p-7"
                                style={{
                                  backgroundImage:
                                    "radial-gradient(circle at 85% 15%, rgba(46, 155, 119, 0.14), transparent 55%)",
                                }}
                              >
                                <div className="flex items-center justify-between pb-5">
                                  <span className="text-xs font-medium text-[#8F968E]">
                                    Active Graph Artifact
                                  </span>
                                  <span
                                            ? "bg-[#F3EFE6]/[0.06] text-[#8F968E]"
                                            : graph
                    ? "bg-[#2E9B77]/18 text-[#4DC49C]"
                    : "bg-[#D9534F]/18 text-[#F28B88]"
                }`}
                                  >
                                    {loading ? "Loading" : graph ? "Ready" : "Offline"}
                                  </span>
                                </div>

                                {loading ? (
                                      <div className="space-y-5 py-4 animate-pulse" aria-label="Loading road network telemetry">
                                        <div className="grid grid-cols-2 gap-6">
                                          <div className="space-y-2">
                                            <div className="h-3 w-16 rounded-full bg-[#F3EFE6]/10" />
                                            <div className="h-9 w-24 rounded-2xl bg-[#F3EFE6]/10" />
                                          </div>
                                          <div className="space-y-2">
                                            <div className="h-3 w-24 rounded-full bg-[#F3EFE6]/10" />
                                            <div className="h-9 w-24 rounded-2xl bg-[#F3EFE6]/10" />
                                          </div>
                                        </div>
                                        <div className="h-3 w-48 rounded-full bg-[#F3EFE6]/10" />
                                      </div>
                                      ) : graph ? (
                                          <div className="space-y-6">
                                            <dl className="grid grid-cols-2 gap-6">
                                              <div>
                                                  <dt className="text-xs text-[#8F968E]">Junctions</dt>
                                                  <dd className="mt-1 font-display text-4xl font-medium tabular-nums text-[#F3EFE6]">
                                                    {graph.nodes.toLocaleString()}
                                                  </dd>
                                              </div>
                                              <div>
                                                  <dt className="text-xs text-[#8F968E]">Road segments</dt>
                                                  <dd className="mt-1 font-display text-4xl font-medium tabular-nums text-[#D99B26]">
                                                    {graph.edges.toLocaleString()}
                                                  </dd>
                                              </div>
                                            </dl>

                                              <div className="surface-well space-y-1.5 rounded-2xl p-4 text-xs">
                                                <div className="text-[#C7C2B6]">OpenStreetMap drive network</div>
                                                {graph.aoi_bbox && (
                                                  <div className="font-mono text-[11px] text-[#8F968E]">
                                                    {graph.aoi_bbox.south}°, {graph.aoi_bbox.west}° → {graph.aoi_bbox.north}°, {graph.aoi_bbox.east}°
                                                  </div>
                                                )}
                                                  <div className="font-mono text-[11px] text-[#636B63]">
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

                                              {/* Fluid Satellite Evaluation Section */}
                                              <section className="surface-glass rounded-3xl p-6 sm:p-8 lg:p-10 space-y-7">
                                                <div className="flex flex-wrap items-end justify-between gap-4">
                                                  <div>
                                                      <div className="text-xs font-medium text-[#2E9B77]">
                                                        Held-out Evaluation · {evaluation.example}
                                                      </div>
                                                        <h2 className="mt-1 font-display text-2xl sm:text-3xl font-medium text-[#F3EFE6]">
                                                          Satellite road extraction audit
                                                        </h2>
                                                          <p className="mt-1.5 text-sm text-[#C7C2B6] max-w-2xl">
                                                            Drag the divider to compare predictions against reference road masks across {evaluation.test_tiles} held-out Paris tiles ({evaluation.test_chips} chips).
                                                          </p>
                                                        </div>

                                                          <div className="surface-well flex rounded-full p-1 text-xs">
                                                            {([
                                                              ["sat-pred", "Satellite / Pred"],
                                                              ["sat-ref", "Satellite / Ref"],
                                                              ["ref-pred", "Ref / Pred"],
                                                            ] as [ComparePair, string][]).map(([id, label]) => (
                                                              <button
                                                                key={id}
                                                                type="button"
                                                                onClick={() => setCompareMode(id)}
                                                                        ? "bg-[#D99B26] text-[#0F1110] font-semibold shadow-sm"
                                                                        : "text-[#8F968E] hover:text-[#F3EFE6]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] items-start">
            <div className="space-y-4">
              <div className="relative aspect-square max-h-80 w-full overflow-hidden rounded-3xl bg-[#0B0D0C]/80 select-none shadow-[0_12px_32px_rgba(0,0,0,0.4)]">
                <img
                  src={activePair.right}
                  alt={`${activePair.rightLabel} for ${evaluation.example}`}
                  className="absolute inset-0 h-full w-full object-contain"
                  style={activePair.right !== "/road-pilot/tile.png" ? { imageRendering: "pixelated" } : undefined}
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${ 100 - splitPct } % 0 0)` }}
                >
                  <img
                    src={activePair.left}
                    alt={`${ activePair.leftLabel } for ${evaluation.example}`}
                                                            className="h-full w-full object-contain"
                                                            style={activePair.left !== "/road-pilot/tile.png" ? { imageRendering: "pixelated" } : undefined}
                  />
                                                          </div>
                                                          <div
                                                            className="absolute top-0 bottom-0 w-0.5 bg-[#D99B26]/85 pointer-events-none"
                                                            style={{ left: `${splitPct}%` }}
                                                          />
                                                            <span className="absolute top-3 left-3 px-3 py-1 bg-[#0F1110]/80 backdrop-blur-md text-[11px] font-medium text-[#F3EFE6] rounded-full">
                                                              {activePair.leftLabel}
                                                            </span>
                                                              <span className="absolute top-3 right-3 px-3 py-1 bg-[#0F1110]/80 backdrop-blur-md text-[11px] font-medium text-[#D99B26] rounded-full">
                                                                {activePair.rightLabel}
                                                              </span>
                                                            </div>

                                                                <div className="flex items-center gap-4 px-1">
                                                                  <span className="font-mono text-[11px] text-[#8F968E] w-20 shrink-0">
                                                                    Curtain {splitPct}%
                                                                  </span>
                                                                  <input
                                                                    type="range"
                                                                    min={5}
                                                                    max={95}
                                                                    value={splitPct}
                                                                    aria-label="Comparison curtain position"
                                                                    onChange={(e) => setSplitPct(Number(e.target.value))}
                                                                    className="flex-1 cursor-pointer"
                                                                  />
                                                                </div>
                                                            </div>

                                                                <div className="space-y-5">
                                                                  <div className="grid grid-cols-3 gap-3">
                                                                    {([
                                                                      ["tile", "Satellite"],
                                                                      ["reference", "Reference"],
                                                                      ["prediction", "Prediction"],
                                                                    ] as const).map(([file, label]) => (
                  <figure key={file} className="surface-well p-2.5 rounded-2xl">
                    <img
                      src={`/road-pilot/${file}.png`}
                      alt={`${label} for ${evaluation.example}`}
                      className="aspect-square w-full object-contain rounded-xl"
                      style={file !== "tile" ? { imageRendering: "pixelated" } : undefined}
                    />
                    <figcaption className="mt-2 text-[11px] text-[#C7C2B6] text-center">
                      {label}
                    </figcaption>
                  </figure>
                ))}
              </div>

              <dl className="surface-well grid grid-cols-2 gap-4 p-5 rounded-2xl">
                <div>
                  <dt className="text-[11px] text-[#8F968E]">Road Recall</dt>
                  <dd className="font-display text-2xl text-[#F3EFE6] font-medium mt-0.5 tabular-nums">
                    {(evaluation.recall * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#8F968E]">Precision</dt>
                  <dd className="font-display text-2xl text-[#F3EFE6] font-medium mt-0.5 tabular-nums">
                    {(evaluation.precision * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#8F968E]">Foreground IoU</dt>
                  <dd className="font-display text-2xl text-[#D99B26] font-medium mt-0.5 tabular-nums">
                    {(evaluation.iou * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#8F968E]">Surviving Paths</dt>
                  <dd className="font-display text-2xl text-[#4DC49C] font-medium mt-0.5 tabular-nums">
                    {evaluation.pair_test.connected_in_prediction} / {evaluation.pair_test.reference_pairs}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                <Link
                  href="/explain"
                  className="font-medium text-[#D99B26] hover:underline"
                >
                  Run SegFormer on a tile →
                </Link>
                <a
                  href={evaluation.source}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#8F968E] hover:text-[#F3EFE6] underline"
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
