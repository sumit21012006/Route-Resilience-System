"use client";

import { useState, useCallback, useRef } from "react";
import { segmentTile, explainTile, buildGraph } from "@/lib/api";
import { b64ToDataUrl } from "@/lib/utils";

type Stage = "idle" | "segment" | "explain" | "build" | "heal" | "done";

interface Results {
  original?: string;
  mask?: string;
  confidence?: string;
  overlay?: string;
  roadPixelRatio?: number;
  connectivityRatio?: number;
}

export default function ExplainPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [results, setResults] = useState<Results>({});
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<keyof Results>("original");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((f: File) => {
    setFile(f);
    setResults({});
    setStage("idle");
    setError(null);
    const reader = new FileReader();
    reader.onload = e => {
      const url = e.target?.result as string;
      setPreview(url);
      setResults({ original: url });
      setActiveView("original");
    };
    reader.readAsDataURL(f);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith("image/")) handleFile(f);
  }, [handleFile]);

  const runPipeline = async () => {
    if (!file) return;
    setError(null);

    try {
      // Stage 1: Segment
      setStage("segment");
      const segResult = await segmentTile(file);
      const maskUrl = b64ToDataUrl(segResult.mask_b64);
      const confUrl = b64ToDataUrl(segResult.confidence_b64);
      setResults(r => ({ ...r, mask: maskUrl, confidence: confUrl, roadPixelRatio: segResult.road_pixel_ratio }));
      setActiveView("mask");

      // Stage 2: Explain
      setStage("explain");
      const expResult = await explainTile(file);
      setResults(r => ({ ...r, overlay: b64ToDataUrl(expResult.overlay_b64) }));

      // Stage 3: Build graph
      setStage("build");
      const graph = await buildGraph(segResult.mask_b64, true);

      // Stage 4: Heal
      setStage("heal");
      setResults(r => ({ ...r, connectivityRatio: graph.connectivity_ratio ?? undefined }));

      setStage("done");
      setActiveView("overlay");
    } catch (e: any) {
      setError(e.message);
      setStage("idle");
    }
  };

  const VIEWS: { key: keyof Results; label: string; available: boolean }[] = [
    { key: "original", label: "Original", available: !!results.original },
    { key: "mask", label: "Road Mask", available: !!results.mask },
    { key: "confidence", label: "Confidence", available: !!results.confidence },
    { key: "overlay", label: "Grad-CAM", available: !!results.overlay },
  ];

  return (
    <div className="min-h-screen bg-[#0F1110] p-6 md:p-8 text-[#F3EFE6]">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8 border-b border-[#2A2F2C] pb-6">
          <div className="font-mono text-xs text-[#D99B26] tracking-[0.2em] uppercase mb-2">
            04 / Vision Pipeline
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[#F3EFE6]">
            Segmentation &amp; Explainability
          </h1>
          <p className="text-[#8F968E] text-sm mt-1">
            Inspect the trained model&apos;s road mask, then compare it with the source tile. Graph construction runs in pixel space.
          </p>
        </div>

        <div className="grid lg:grid-cols-5 gap-6">
          {/* Left panel */}
          <div className="lg:col-span-2 space-y-4">
            {/* Upload area */}
            <div
              onDrop={handleDrop}
              onDragOver={e => e.preventDefault()}
              onClick={() => inputRef.current?.click()}
              className="bg-[#161918] border border-dashed border-[#2A2F2C] rounded-sm p-6 text-center cursor-pointer hover:border-[#D99B26] hover:bg-[#1E2320] transition-colors"
            >
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }}
              />
              <svg
                width="28"
                height="28"
                viewBox="0 0 28 28"
                fill="none"
                className="mx-auto mb-3 text-[#D99B26]"
                aria-hidden="true"
              >
                <rect x="2" y="2" width="24" height="24" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
                <path d="M14 19V9M14 9L10 13M14 9L18 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
              <p className="text-sm text-[#F3EFE6] font-medium mb-1 truncate">
                {file ? file.name : "Drop overhead imagery tile here"}
              </p>
              <p className="text-xs font-mono text-[#8F968E]">PNG, JPEG, or GeoTIFF · RGB · 256 to 1024px</p>
              <div className="mt-4 border border-[#D99B26]/30 bg-[#D99B26]/10 rounded-sm px-3 py-2 text-left text-xs text-[#C7C2B6]">
                Use raw imagery for evaluation. Screenshots containing map labels or road overlays leak ground truth and cannot measure model accuracy.
              </div>
            </div>

            <button
              type="button"
              className="w-full rounded-sm border border-[#2A2F2C] bg-[#161918] hover:border-[#D99B26] hover:bg-[#1E2320] px-4 py-2.5 text-xs font-mono uppercase tracking-wider text-[#C7C2B6] hover:text-[#F3EFE6] transition-colors disabled:opacity-40"
              disabled={stage !== "idle" && stage !== "done"}
              onClick={async () => {
                try {
                  const r = await fetch("/road-pilot/tile.png");
                  if (!r.ok) throw new Error("Held-out image unavailable");
                  handleFile(new File([await r.blob()], "Paris-pilot.png", { type: "image/png" }));
                } catch (e) { setError((e as Error).message); }
              }}
            >
              Use the held-out Paris image
            </button>

            {/* Pipeline stages */}
            <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-5">
              <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8F968E] mb-4">
                Pipeline Stages
              </div>
              <div className="space-y-3">
                {STAGES.map((s, i) => {
                  const stageIdx = STAGE_ORDER.indexOf(s.id as Stage);
                  const currentIdx = STAGE_ORDER.indexOf(stage);
                  const isDone = stage === "done" || currentIdx > stageIdx;
                  const isActive = stage === s.id;
                  return (
                    <div key={s.id} className="flex items-start gap-3">
                      <div
                        className={`w-6 h-6 rounded-sm border flex items-center justify-center font-mono text-[11px] shrink-0 transition-colors ${
                          isDone
                            ? "border-[#2E9B77] bg-[#2E9B77]/15 text-[#4DC49C]"
                            : isActive
                            ? "border-[#D99B26] bg-[#D99B26]/15 text-[#D99B26]"
                            : "border-[#2A2F2C] bg-[#0B0D0C] text-[#8F968E]"
                        }`}
                      >
                        {isDone ? "OK" : `0${i + 1}`}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`text-xs font-medium ${isDone ? "text-[#4DC49C]" : isActive ? "text-[#F3EFE6]" : "text-[#C7C2B6]"}`}>
                          {s.label}
                        </div>
                        <div className="text-xs text-[#8F968E]">{s.desc}</div>
                      </div>
                      <span
                        className={`font-mono text-[10px] uppercase tracking-wider shrink-0 pt-0.5 ${
                          isDone ? "text-[#4DC49C]" : isActive ? "text-[#D99B26]" : "text-[#8F968E]/60"
                        }`}
                      >
                        {isDone ? "DONE" : isActive ? "RUNNING" : "WAIT"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Metrics */}
            {(results.roadPixelRatio !== undefined || results.connectivityRatio !== undefined) && (
              <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-5 space-y-3">
                <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#8F968E]">
                  Computed Telemetry
                </div>
                {results.roadPixelRatio !== undefined && (
                  <div className="flex justify-between text-xs border-b border-[#2A2F2C] pb-2">
                    <span className="text-[#8F968E]">Road pixel ratio</span>
                    <span className="font-mono text-[#F3EFE6]">{(results.roadPixelRatio * 100).toFixed(1)}%</span>
                  </div>
                )}
                {results.connectivityRatio !== undefined && (
                  <div className="flex justify-between text-xs">
                    <span className="text-[#8F968E]">Connectivity ratio (heal)</span>
                    <span className="font-mono text-[#4DC49C]">{results.connectivityRatio.toFixed(3)}x</span>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={runPipeline}
              disabled={!file || (stage !== "idle" && stage !== "done")}
              className="w-full px-4 py-3 bg-[#D99B26] text-[#0F1110] font-mono text-xs font-semibold uppercase tracking-wider rounded-sm hover:bg-[#E0A93E] transition-colors disabled:opacity-40"
            >
              {stage === "done" ? "Run Pipeline Again" : stage === "idle" ? "Run Full Pipeline" : "Processing Stage..."}
            </button>

            {error && (
              <div className="bg-[#D9534F]/10 border border-[#D9534F]/40 rounded-sm p-4 text-[#F28B88] text-xs font-mono">
                {error}
              </div>
            )}
          </div>

          {/* Image viewer */}
          <div className="lg:col-span-3">
            <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm overflow-hidden h-full min-h-[540px] flex flex-col">
              {/* View tabs */}
              <div className="flex items-center justify-between border-b border-[#2A2F2C] bg-[#0B0D0C] px-3 py-2 gap-2">
                <div className="flex items-center gap-1 flex-wrap">
                  {VIEWS.map(v => (
                    <button
                      key={v.key}
                      disabled={!v.available}
                      onClick={() => setActiveView(v.key)}
                      className={`px-3 py-1.5 rounded-sm font-mono text-xs transition-colors border ${
                        activeView === v.key && v.available
                          ? "bg-[#1E2320] text-[#D99B26] border-[#D99B26]/50"
                          : v.available
                          ? "border-transparent text-[#C7C2B6] hover:text-[#F3EFE6] hover:bg-[#161918]"
                          : "border-transparent text-[#8F968E]/40 cursor-not-allowed"
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E] hidden sm:inline">
                  {preview ? activeView.toUpperCase() : "NO TILE LOADED"}
                </span>
              </div>

              {/* Image display */}
              <div className="flex-1 flex items-center justify-center p-6 bg-[#0B0D0C]">
                {results[activeView] && typeof results[activeView] === "string" ? (
                  <img
                    key={activeView}
                    src={results[activeView] as string}
                    alt={activeView}
                    className="max-w-full max-h-[460px] object-contain border border-[#2A2F2C] rounded-sm"
                    style={activeView !== "original" && activeView !== "overlay" ? { imageRendering: "pixelated" } : {}}
                  />
                ) : (
                  <div className="text-center text-[#8F968E] max-w-xs">
                    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" className="mx-auto mb-3 text-[#2A2F2C]" aria-hidden="true">
                      <rect x="4" y="4" width="40" height="40" stroke="currentColor" strokeWidth="1.5" />
                      <line x1="24" y1="12" x2="24" y2="36" stroke="currentColor" strokeWidth="1.2" />
                      <line x1="12" y1="24" x2="36" y2="24" stroke="currentColor" strokeWidth="1.2" />
                      <circle cx="24" cy="24" r="6" stroke="currentColor" strokeWidth="1.2" />
                    </svg>
                    <p className="text-sm text-[#C7C2B6]">
                      {file ? "Run the pipeline to inspect masks and Grad-CAM overlays." : "Upload a satellite tile or load the Paris sample tile."}
                    </p>
                  </div>
                )}
              </div>

              {/* Legend */}
              {activeView === "overlay" && (
                <div className="px-4 py-3 border-t border-[#2A2F2C] bg-[#161918] flex flex-wrap items-center gap-5 text-xs font-mono text-[#8F968E]">
                  <span className="font-semibold text-[#F3EFE6]">Grad-CAM Saliency:</span>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3 h-3 rounded-sm bg-blue-600" /> Low influence
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3 h-3 rounded-sm bg-green-500" /> Medium
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3 h-3 rounded-sm bg-red-500" /> High influence
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const STAGE_ORDER: Stage[] = ["idle", "segment", "explain", "build", "heal", "done"];

const STAGES = [
  { id: "segment", label: "Road Segmentation",      desc: "Trained road model forward pass" },
  { id: "explain", label: "Grad-CAM Explainability", desc: "Saliency overlay generation" },
  { id: "build",   label: "Graph Construction",      desc: "Skeletonize to NetworkX graph" },
  { id: "heal",    label: "MST Topological Healing", desc: "Bridge disconnected components" },
];
