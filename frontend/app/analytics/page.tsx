"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getGlobalResilience,
  runTimeline,
  getCentrality,
  type ResilienceScoreResponse,
  type TimelineStep,
} from "@/lib/api";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts";

export default function AnalyticsPage() {
  const [resilience, setResilience] = useState<ResilienceScoreResponse | null>(null);
  const [timeline, setTimeline] = useState<TimelineStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const loadResilience = useCallback(async (retryOnce = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getGlobalResilience();
      setResilience(data);
    } catch (e: any) {
      if (retryOnce) {
        await new Promise((r) => setTimeout(r, 1000));
        try {
          const data = await getGlobalResilience();
          setResilience(data);
          return;
        } catch (retryErr: any) {
          setError(retryErr?.message ?? "Failed to fetch network analytics");
          return;
        }
      }
      setError(e?.message ?? "Failed to fetch network analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadResilience(true);
  }, [loadResilience]);

  const handleRunTimeline = async () => {
    setTimelineLoading(true);
    setError(null);
    try {
      if (!resilience) {
        getGlobalResilience().then(setResilience).catch(() => {});
      }
      const cent = await getCentrality(3);
      const seeds = cent.gatekeepers.map(g => g.node_id);
      const res = await runTimeline(seeds, 2, 10);
      setTimeline(res.timeline_steps);
    } catch (e: any) {
      setError(e?.message ?? "Failed to run progression timeline");
    } finally {
      setTimelineLoading(false);
    }
  };

  const currentScore = resilience?.global_resilience_score ?? 0;
  const scoreColor = currentScore > 0.8 ? "#4DC49C" : currentScore > 0.5 ? "#D99B26" : "#F28B88";
  const ringRadius = 56;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - Math.min(1, Math.max(0, currentScore)));

  const worstTimelineStep = timeline.length > 0
    ? timeline.reduce((prev, current) => (prev.active_ablated_count > current.active_ablated_count) ? prev : current)
    : null;

  return (
    <div className="min-h-screen p-6 md:p-10 text-[#F3EFE6]">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Open Editorial Header */}
        <header className="space-y-1.5">
          <div className="text-xs font-medium text-[#D99B26]">
            Telemetry &amp; Recovery
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#F3EFE6]">
            Network Analytics
          </h1>
          <p className="text-[#8F968E] text-sm max-w-2xl">
            Inspect overall network reachability and observe how closures cascade and heal over time.
          </p>
        </header>

        {error && (
          <div className="surface-glass rounded-3xl p-4 px-5 bg-[#D9534F]/10 text-[#F28B88] text-xs font-mono flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadResilience(false)}
              className="px-4 py-1.5 rounded-full bg-[#0F1110]/70 text-[#F3EFE6] hover:text-[#D99B26] shrink-0 transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Asymmetric Fluid KPI Overview */}
        <div className="grid lg:grid-cols-[1.25fr_0.95fr] gap-6 items-stretch">
          {/* Organic Ring Gauge Panel */}
          <div
            className="surface-glass rounded-3xl p-7 flex flex-col sm:flex-row items-center gap-7"
            style={{
              backgroundImage:
                "radial-gradient(circle at 20% 50%, rgba(46, 155, 119, 0.1), transparent 55%)",
            }}
          >
            {loading ? (
              <div className="w-full py-6 flex items-center gap-6 animate-pulse" aria-label="Loading analytics telemetry">
                <div className="w-32 h-32 rounded-full bg-[#F3EFE6]/[0.06] shrink-0" />
                <div className="flex-1 space-y-3">
                  <div className="h-4 w-32 bg-[#F3EFE6]/[0.08] rounded-full" />
                  <div className="h-3 w-56 bg-[#F3EFE6]/[0.06] rounded-full" />
                </div>
              </div>
            ) : (
              <>
                <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
                    <circle
                      cx="66"
                      cy="66"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(243, 239, 230, 0.08)"
                      strokeWidth="9"
                    />
                    <circle
                      cx="66"
                      cy="66"
                      r={ringRadius}
                      fill="none"
                      stroke={resilience ? scoreColor : "rgba(243, 239, 230, 0.12)"}
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={resilience ? ringOffset : ringCircumference}
                      className="transition-all duration-700"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <div className="font-display text-3xl font-medium tabular-nums" style={{ color: resilience ? scoreColor : "#8F968E" }}>
                      {resilience ? `${(currentScore * 100).toFixed(1)}%` : "N/A"}
                    </div>
                    <span className="text-[10px] text-[#8F968E] mt-0.5">Connected</span>
                  </div>
                </div>

                <div className="space-y-2 text-center sm:text-left">
                  <div className="text-xs font-medium text-[#4DC49C]">Largest Connected Component</div>
                  <h2 className="font-display text-2xl font-medium text-[#F3EFE6]">
                    Network Reachability Share
                  </h2>
                  <p className="text-sm text-[#8F968E] leading-relaxed">
                    Fraction of mapped road junctions linked inside the primary drivable cluster under current graph conditions.
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Independent floating stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
            <div className="surface-glass rounded-3xl p-6 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#8F968E]">Mapped junctions</div>
                <div className="font-display text-3xl font-medium text-[#F3EFE6] tabular-nums mt-1">
                  {loading ? "Loading..." : resilience?.metrics.num_nodes.toLocaleString() ?? "Unavailable"}
                </div>
              </div>
              <div className="h-10 w-10 rounded-full bg-[#2E9B77]/15 flex items-center justify-center shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#4DC49C]" />
              </div>
            </div>

            <div
              className="surface-glass rounded-3xl p-6 flex items-center justify-between gap-4"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 90% 20%, rgba(217, 83, 79, 0.14), transparent 60%)",
              }}
            >
              <div>
                <div className="text-xs text-[#F28B88]/90">Peak simulated closures</div>
                <div className="font-display text-3xl font-medium text-[#F28B88] tabular-nums mt-1">
                  {worstTimelineStep ? worstTimelineStep.active_ablated_count.toLocaleString() : "Not modeled yet"}
                </div>
                {worstTimelineStep && (
                  <div className="text-xs text-[#F28B88]/75 mt-1">
                    Day {worstTimelineStep.day} · {worstTimelineStep.phase}
                  </div>
                )}
              </div>
              <div className="h-10 w-10 rounded-full bg-[#D9534F]/15 flex items-center justify-center shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D9534F]" />
              </div>
            </div>
          </div>
        </div>

        {/* Disaster Progression Timeline with smooth SVG curves */}
        <section className="surface-glass rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div>
              <h2 className="font-display text-2xl font-medium text-[#F3EFE6]">
                Disaster Progression Timeline
              </h2>
              <p className="text-sm text-[#8F968E] mt-0.5">
                Seeded multi-day cascade starting from top-3 gatekeeper junctions.
              </p>
            </div>

            <button
              onClick={handleRunTimeline}
              disabled={timelineLoading}
              className="px-6 py-2.5 bg-[#D99B26] text-[#0F1110] hover:bg-[#E5AC3B] rounded-full text-xs font-semibold tracking-wide shadow-[0_8px_24px_-6px_rgba(217,155,38,0.55)] transition-all disabled:opacity-50"
            >
              {timelineLoading ? "Simulating..." : "Run Standard Scenario"}
            </button>
          </div>

          {timeline.length > 0 ? (
            <div className="space-y-6">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="sageCurve" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2E9B77" stopOpacity={0.38} />
                        <stop offset="95%" stopColor="#2E9B77" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="terracottaCurve" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D9534F" stopOpacity={0.34} />
                        <stop offset="95%" stopColor="#D9534F" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="day" stroke="#636B63" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis yAxisId="left" stroke="#636B63" fontSize={12} tickLine={false} axisLine={false} domain={[0, 1]} />
                    <YAxis yAxisId="right" orientation="right" stroke="#F28B88" fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(22, 25, 24, 0.94)",
                        border: "none",
                        borderRadius: "14px",
                        boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
                        color: "#F3EFE6",
                      }}
                      labelStyle={{ color: "#C7C2B6", fontFamily: "IBM Plex Mono, monospace" }}
                    />
                    <Legend />
                    <Area yAxisId="left" type="monotone" dataKey="global_resilience_score" name="Connected share" stroke="#2E9B77" strokeWidth={2.5} fill="url(#sageCurve)" />
                    <Area yAxisId="right" type="monotone" dataKey="active_ablated_count" name="Closed junctions" stroke="#D9534F" strokeWidth={2.5} fill="url(#terracottaCurve)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 text-xs">
                {timeline.map((step) => (
                  <div key={step.day} className="surface-well p-4 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[#D99B26] font-medium">Day {step.day}</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2E9B77]" />
                    </div>
                    <div className="text-[#F3EFE6] truncate font-medium" title={step.phase}>{step.phase}</div>
                    <div className="flex justify-between font-mono text-[11px] pt-1">
                      <span className="text-[#4DC49C]">{step.global_resilience_score.toFixed(2)}</span>
                      <span className="text-[#F28B88]">{step.active_ablated_count} closed</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="surface-well py-12 px-6 text-center text-[#8F968E] rounded-2xl text-sm">
              Click &ldquo;Run Standard Scenario&rdquo; to model disruptions striking the top gatekeeper junctions, cascading closures over 3 days, and phased recovery.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
