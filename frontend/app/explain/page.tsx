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
    <div className="min-h-screen p-6 md:p-10 text-[#F3EFE6]">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Open Editorial Header */}
        <header className="space-y-1.5">
          <div className="text-xs font-medium text-[#D99B26]">
            Vision Pipeline
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#F3EFE6]">
            Segmentation &amp; Explainability
          </h1>
          <p className="text-[#8F968E] text-sm max-w-2xl">
            Inspect the trained model&apos;s road mask and Grad-CAM focus, then construct a healed topological road graph.
          </p>
        </header>

        <div className="grid lg:grid-cols-5 gap-7 items-start">
          {/* Left column */}
          <div className="lg:col-span-2 space-y-5">
            {/* Soft Dropzone */}
            <div
              onDrop={handleDrop}
              onDragOver={e => e.preventDefault()}
              onClick={() => inputRef.current?.click()}
              className="surface-glass rounded-3xl p-6 text-center cursor-pointer hover:bg-[#1E2320]/80 transition-all"
            >
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }}
              />
              <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-[#D99B26]/15 flex items-center justify-center text-[#D99B26]">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M12 16V5M12 5l-4.5 4.5M12 5l4.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M5 17a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
              </div>
              <p className="text-sm text-[#F3EFE6] font-medium mb-1 truncate">
                {file ? file.name : "Drop overhead imagery tile here"}
              </p>
              <p className="text-xs text-[#8F968E]">PNG, JPEG, or GeoTIFF · RGB · 256 to 1024px</p>
              <div className="mt-4 bg-[#D99B26]/[0.08] rounded-2xl px-4 py-2.5 text-left text-xs text-[#C7C2B6]">
                Use raw imagery for evaluation. Screenshots containing map labels leak ground truth.
              </div>
            </div>

            <button
              type="button"
              className="surface-glass w-full rounded-full hover:bg-[#1E2320]/85 px-5 py-2.5 text-xs font-medium text-[#C7C2B6] hover:text-[#F3EFE6] transition-all disabled:opacity-40"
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

            {/* Fluid Pipeline Stages */}
            <div className="surface-glass rounded-3xl p-6 space-y-4">
              <div className="text-xs font-medium text-[#8F968E]">
                Pipeline Stages
              </div>
              <div className="space-y-3.5">
                {STAGES.map((s, i) => {
                  const stageIdx = STAGE_ORDER.indexOf(s.id as Stage);
                  const currentIdx = STAGE_ORDER.indexOf(stage);
                  const isDone = stage === "done" || currentIdx > stageIdx;
                  const isActive = stage === s.id;
                  return (
                    <div key={s.id} className="flex items-start gap-3">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center font-mono text-[10px] shrink-0 transition-colors ${
                          isDone
                            ? "bg-[#2E9B77]/20 text-[#4DC49C]"
                            : isActive
                            ? "bg-[#D99B26]/20 text-[#D99B26] animate-pulse"
                            : "bg-[#F3EFE6]/[0.05] text-[#8F968E]"
                        }`}
                      >
                        {isDone ? "✓" : i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`text-xs font-medium ${isDone ? "text-[#4DC49C]" : isActive ? "text-[#F3EFE6]" : "text-[#C7C2B6]"}`}>
                          {s.label}
                        </div>
                        <div className="text-xs text-[#8F968E]">{s.desc}</div>
                      </div>
                      <span
                        className={`text-[11px] font-medium shrink-0 pt-0.5 ${
                          isDone ? "text-[#4DC49C]" : isActive ? "text-[#D99B26]" : "text-[#636B63]"
                        }`}
                      >
                        {isDone ? "Done" : isActive ? "Running" : "Queued"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Metrics */}
            {(results.roadPixelRatio !== undefined || results.connectivityRatio !== undefined) && (
              <div className="surface-glass rounded-3xl p-5 space-y-3">
                <div className="text-xs font-medium text-[#8F968E]">
                  Computed Telemetry
                </div>
                {results.roadPixelRatio !== undefined && (
                  <div className="flex justify-between text-xs pb-1">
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
              className="w-full px-6 py-3 bg-[#D99B26] text-[#0F1110] text-xs font-semibold tracking-wide rounded-full hover:bg-[#E5AC3B] transition-all disabled:opacity-40 shadow-[0_8px_24px_-6px_rgba(217,155,38,0.5)]"
            >
              {stage === "done" ? "Run Pipeline Again" : stage === "idle" ? "Run Full Pipeline" : "Processing Stage..."}
            </button>

            {error && (
              <div className="surface-glass bg-[#D9534F]/12 rounded-3xl p-4 text-[#F28B88] text-xs font-mono">
                {error}
              </div>
            )}
          </div>

          {/* Image viewer */}
          <div className="lg:col-span-3">
            <div className="surface-glass rounded-3xl overflow-hidden h-full min-h-[540px] flex flex-col">
              {/* View tabs */}
              <div className="flex items-center justify-between px-5 pt-4 pb-3 gap-2">
                <div className="surface-well flex items-center gap-1 flex-wrap p-1 rounded-full">
                  {VIEWS.map(v => (
                    <button
                      key={v.key}
                      disabled={!v.available}
                      onClick={() => setActiveView(v.key)}
                      className={`px-3.5 py-1.5 rounded-full text-xs transition-all ${
                        activeView === v.key && v.available
                          ? "bg-[#D99B26] text-[#0F1110] font-semibold"
                          : v.available
                          ? "text-[#C7C2B6] hover:text-[#F3EFE6]"
                          : "text-[#8F968E]/35 cursor-not-allowed"
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[#8F968E] hidden sm:inline">
                  {preview ? activeView : "No tile loaded"}
                </span>
              </div>

              {/* Image display */}
              <div className="surface-well flex-1 flex items-center justify-center m-3 mt-1 rounded-2xl p-6">
                {results[activeView] && typeof results[activeView] === "string" ? (
                  <img
                    key={activeView}
                    src={results[activeView] as string}
                    alt={activeView}
                    className="max-w-full max-h-[450px] object-contain rounded-2xl shadow-xl"
                    style={activeView !== "original" && activeView !== "overlay" ? { imageRendering: "pixelated" } : {}}
                  />
                ) : (
                  <div className="text-center text-[#8F968E] max-w-xs space-y-3">
                    <div className="w-14 h-14 mx-auto rounded-full bg-[#F3EFE6]/[0.04] flex items-center justify-center text-[#636B63]">
                      <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                        <circle cx="14" cy="14" r="9" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" />
                        <circle cx="14" cy="14" r="3" stroke="currentColor" strokeWidth="1.4" />
                      </svg>
                    </div>
                    <p className="text-sm text-[#C7C2B6]">
                      {file ? "Run the pipeline to inspect masks and Grad-CAM overlays." : "Upload a satellite tile or load the Paris sample tile."}
                    </p>
                  </div>
                )}
              </div>

              {/* Legend */}
              {activeView === "overlay" && (
                <div className="px-5 pb-4 pt-1 flex flex-wrap items-center gap-5 text-xs text-[#8F968E]">
                  <span className="font-medium text-[#F3EFE6]">Grad-CAM Saliency:</span>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3 h-3 rounded-full bg-blue-500" /> Low influence
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3 h-3 rounded-full bg-emerald-400" /> Medium
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-3 h-3 rounded-full bg-rose-500" /> High influence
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
