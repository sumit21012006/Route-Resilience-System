"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getGlobalResilience,
  runTimeline,
  getCentrality,
  type ResilienceScoreResponse,
  type TimelineStep,
} from "@/lib/api";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";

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

  const worstTimelineStep = timeline.length > 0
    ? timeline.reduce((prev, current) => (prev.active_ablated_count > current.active_ablated_count) ? prev : current)
    : null;

  return (
    <div className="min-h-screen bg-[#0F1110] p-6 md:p-8 text-[#F3EFE6]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="border-b border-[#2A2F2C] pb-6">
          <div className="font-mono text-xs text-[#D99B26] tracking-[0.2em] uppercase mb-2">
            05 / Telemetry &amp; Recovery
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[#F3EFE6]">
            Network Analytics
          </h1>
          <p className="text-[#8F968E] text-sm mt-1">
            Inspect network connectivity and compare junction closures over a modeled recovery window.
          </p>
        </div>

        {error && (
          <div className="bg-[#D9534F]/10 border border-[#D9534F]/40 rounded-sm p-4 text-[#F28B88] text-xs font-mono flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadResilience(false)}
              className="px-3 py-1 rounded-sm border border-[#D9534F]/50 bg-[#0B0D0C] text-[#F3EFE6] hover:border-[#D99B26] shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-6">
          {/* Global Resilience Score */}
          <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-[#2A2F2C] pb-3 mb-6">
              <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-[#8F968E]">
                Largest connected group
              </h2>
              <span className="font-mono text-[11px] text-[#8F968E]">GCC SHARE</span>
            </div>

            {loading ? (
              <div className="space-y-4 py-4 animate-pulse" aria-label="Loading analytics telemetry">
                <div className="h-12 w-36 bg-[#2A2F2C] rounded-sm mx-auto" />
                <div className="h-3 w-56 bg-[#2A2F2C] rounded-sm mx-auto" />
                <div className="h-2 w-full bg-[#2A2F2C] rounded-sm mt-4" />
              </div>
            ) : (
              <div className="py-2">
                <div className="text-center mb-4">
                  <div className="text-6xl font-display font-medium mb-2 tabular-nums" style={{ color: scoreColor }}>
                    {resilience ? (currentScore * 100).toFixed(1) : "N/A"}
                    <span className="text-2xl text-[#8F968E] font-mono">%</span>
                  </div>
                  <div className="text-sm text-[#8F968E]">
                    Share of mapped junctions reachable in the largest connected component.
                  </div>
                </div>
                <div className="w-full h-1.5 bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm overflow-hidden">
                  <div
                    className="h-full transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, currentScore * 100))}%`, background: scoreColor }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Junction closures Summary */}
          <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-6">
            <div className="flex items-center justify-between border-b border-[#2A2F2C] pb-3 mb-4">
              <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-[#8F968E]">
                Junction closures
              </h2>
              <span className="font-mono text-[11px] text-[#8F968E]">COUNT &amp; PEAK</span>
            </div>

            {loading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-20 bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm p-4">
                  <div className="h-3 w-28 bg-[#2A2F2C] rounded-sm mb-3" />
                  <div className="h-6 w-24 bg-[#2A2F2C] rounded-sm" />
                </div>
                <div className="h-20 bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm p-4">
                  <div className="h-3 w-36 bg-[#2A2F2C] rounded-sm mb-3" />
                  <div className="h-6 w-40 bg-[#2A2F2C] rounded-sm" />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-[#0B0D0C] rounded-sm border border-[#2A2F2C]">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#8F968E] mb-1">
                    Mapped junctions
                  </div>
                  <div className="text-2xl font-mono text-[#F3EFE6] tabular-nums">
                    {resilience?.metrics.num_nodes.toLocaleString() ?? "Unavailable"}
                  </div>
                </div>

                <div className="p-4 bg-[#D9534F]/10 border border-[#D9534F]/35 rounded-sm">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#F28B88] mb-1">
                    Peak simulated closures
                  </div>
                  <div className="text-3xl font-display font-medium text-[#F28B88] tabular-nums">
                    {worstTimelineStep ? worstTimelineStep.active_ablated_count.toLocaleString() : "Run timeline to calculate"}
                  </div>
                  {worstTimelineStep && (
                    <div className="text-xs font-mono text-[#F28B88]/80 mt-1">
                      Peak closures on day {worstTimelineStep.day} ({worstTimelineStep.phase})
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Disaster Timeline */}
        <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-6">
          <div className="flex flex-wrap justify-between items-center gap-4 mb-6 border-b border-[#2A2F2C] pb-4">
            <div>
              <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-[#8F968E]">
                Disaster Progression Timeline
              </h2>
              <p className="text-xs text-[#8F968E] mt-1">
                Seeded multi-day cascade starting from top-3 gatekeeper junctions.
              </p>
            </div>

            <button
              onClick={handleRunTimeline}
              disabled={timelineLoading}
              className="px-4 py-2 bg-[#D99B26] text-[#0F1110] hover:bg-[#E0A93E] rounded-sm font-mono text-xs font-semibold uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              {timelineLoading ? "Simulating..." : "Run Standard Scenario"}
            </button>
          </div>

          {timeline.length > 0 ? (
            <div className="space-y-6">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2A2F2C" vertical={false} />
                    <XAxis dataKey="day" stroke="#8F968E" fontSize={12} tickLine={false} axisLine={{ stroke: "#2A2F2C" }} />
                    <YAxis yAxisId="left" stroke="#8F968E" fontSize={12} tickLine={false} axisLine={{ stroke: "#2A2F2C" }} domain={[0, 1]} />
                    <YAxis yAxisId="right" orientation="right" stroke="#F28B88" fontSize={12} tickLine={false} axisLine={{ stroke: "#2A2F2C" }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#161918", borderColor: "#2A2F2C", borderRadius: "2px", color: "#F3EFE6" }}
                      labelStyle={{ color: "#C7C2B6", fontFamily: "IBM Plex Mono, monospace" }}
                    />
                    <Legend />
                    <Area yAxisId="left" type="monotone" dataKey="global_resilience_score" name="Connected share of original network" stroke="#2E9B77" strokeWidth={2} fill="#2E9B77" fillOpacity={0.16} />
                    <Area yAxisId="right" type="step" dataKey="active_ablated_count" name="Closed junctions" stroke="#D9534F" strokeWidth={2} fill="#D9534F" fillOpacity={0.16} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-2 text-xs">
                {timeline.map((step) => (
                  <div key={step.day} className="p-3 bg-[#0B0D0C] rounded-sm border border-[#2A2F2C]">
                    <div className="font-mono text-[#8F968E] font-medium mb-1">Day {step.day}</div>
                    <div className="text-[#F3EFE6] truncate mb-2" title={step.phase}>{step.phase}</div>
                    <div className="flex justify-between font-mono pt-2 border-t border-[#2A2F2C]">
                      <span className="text-[#4DC49C]">{step.global_resilience_score.toFixed(2)}</span>
                      <span className="text-[#F28B88]">{step.active_ablated_count}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 px-4 text-center text-[#8F968E] bg-[#0B0D0C] rounded-sm border border-dashed border-[#2A2F2C] text-sm">
              Click &ldquo;Run Standard Scenario&rdquo; to model disruptions striking the top gatekeeper junctions, cascading closures over 3 days, and phased recovery.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
