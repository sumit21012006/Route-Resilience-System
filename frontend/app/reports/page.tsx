"use client";

import { useState } from "react";
import {
  generateReport,
  previewReport,
  type ReportPreviewResponse,
} from "@/lib/api";
import { ProvenanceBadge } from "@/components/ProvenanceBadge";
import { formatDistance, formatDuration } from "@/lib/utils";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const REPORT_SECTIONS = [
  {
    id: "Global Resilience Score",
    label: "Network Connectivity Baseline",
    desc: "Total junctions, segments, largest group share, and articulation points",
  },
  {
    id: "Rising Water & Multi-Day Progression",
    label: "Rain / Rising-Water Progression",
    desc: "Day-by-day inundation over X rain days + drainage recession + depth sweep",
  },
  {
    id: "Hospital & Emergency Access Impact",
    label: "Hospitals, Fire & Police Access",
    desc: "Submerged facilities, cut-off junctions, and hospital detour distance at peak depth",
  },
  {
    id: "Routing & Critical Chokepoints",
    label: "Travel-Time Detours & Gatekeepers",
    desc: "Resilience Index, severed OD trips, detour inflation, and Top-10 gatekeepers",
  },
  {
    id: "Disaster Progression Timeline",
    label: "Gatekeeper Strike & Repair Timeline",
    desc: "Chokepoint overload cascade and daily recovery simulation",
  },
];

const DEPTH_PRESETS = [
  { label: "5m Localized", value: 5 },
  { label: "12m Severe", value: 12 },
  { label: "20m Extreme", value: 20 },
  { label: "30m Major Basin", value: 30 },
];

export default function ReportsPage() {
  const [cityName, setCityName] = useState("Bengaluru Study Area");
  const [rainDays, setRainDays] = useState(5);
  const [waterRiseM, setWaterRiseM] = useState(12);
  const [recoveryDays, setRecoveryDays] = useState(3);
  const [repairRate, setRepairRate] = useState(2);
  const [selectedSections, setSelectedSections] = useState<string[]>(
    REPORT_SECTIONS.map(s => s.id)
  );
  const [preview, setPreview] = useState<ReportPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSection = (id: string) => {
    setSelectedSections(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  };

  const scenarioOptions = {
    rain_days: rainDays,
    water_rise_m: waterRiseM,
    recovery_days: recoveryDays,
    repair_rate: repairRate,
  };

  const handlePreview = async () => {
    if (selectedSections.length === 0) {
      setError("Select at least one report section first.");
      return;
    }
    setPreviewLoading(true);
    setError(null);
    try {
      const res = await previewReport(cityName, selectedSections, [], scenarioOptions);
      setPreview(res);
    } catch (e: any) {
      setError(e?.message ?? "Failed to compute scenario preview");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownload = async () => {
    if (selectedSections.length === 0) {
      setError("Please select at least one section to include in the report.");
      return;
    }

    setDownloading(true);
    setError(null);
    try {
      const blob = await generateReport(cityName, selectedSections, [], scenarioOptions);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Situation_Report_${cityName.trim().replace(/\s+/g, "_") || "Study_area"}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (e: any) {
      setError(e?.message ?? "Failed to generate PDF report");
    } finally {
      setDownloading(false);
    }
  };

  const busy = previewLoading || downloading;
  const fa = preview?.flood_analysis;
  const chartData = (fa?.daily_schedule ?? []).map(d => ({
    ...d,
    lcc_pct: Number((d.lcc_fraction * 100).toFixed(2)),
  }));

  return (
    <div className="min-h-screen p-6 md:p-10 text-[#F3EFE6]">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Open Header */}
        <header className="space-y-1.5">
          <div className="text-xs font-medium text-[#D99B26]">
            Dispatch &amp; Export
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#F3EFE6]">
            Situation Reports
          </h1>
          <p className="text-[#8F968E] text-sm max-w-2xl">
            Model multi-day rain accumulation and rising water levels against DEM terrain, road routes, and emergency services, then inspect or export a comprehensive PDF.
          </p>
        </header>

        {error && (
          <div className="surface-glass bg-[#D9534F]/12 rounded-3xl p-4 text-[#F28B88] text-xs font-mono">
            {error}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-7 items-start">
          {/* Configuration column */}
          <div className="lg:col-span-5 surface-glass rounded-3xl overflow-hidden">
            <div className="p-6 space-y-5">
              <div>
                <h2 className="font-display text-2xl font-medium text-[#F3EFE6]">
                  Rain &amp; Rising-Water Scenario
                </h2>
                <p className="text-xs text-[#8F968E] mt-1">
                  Configure how long water rises and how high above the lowest sampled terrain it reaches.
                </p>
              </div>

              <label className="block text-xs text-[#C7C2B6]">
                <span className="text-[11px] text-[#8F968E] block mb-1.5">
                  Study Area Title
                </span>
                <input
                  value={cityName}
                  onChange={e => setCityName(e.target.value)}
                  className="surface-well w-full rounded-2xl px-4 py-2.5 text-xs font-mono text-[#F3EFE6] focus:outline-none focus:ring-1 focus:ring-[#D99B26]/50"
                />
              </label>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#C7C2B6]">Rain / Water-Rise Duration</span>
                  <span className="font-mono text-[#D99B26] font-semibold">{rainDays} day(s)</span>
                </div>
                <input
                  type="range" min={1} max={14} step={1}
                  value={rainDays}
                  onChange={e => setRainDays(Number(e.target.value))}
                  className="w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#C7C2B6]">Peak Water Rise Above Min Terrain</span>
                  <span className="font-mono text-[#7CC2DF] font-semibold">+{waterRiseM.toFixed(1)} m</span>
                </div>
                <input
                  type="range" min={1} max={35} step={0.5}
                  value={waterRiseM}
                  onChange={e => setWaterRiseM(Number(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {DEPTH_PRESETS.map(p => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setWaterRiseM(p.value)}
                      className={`px-3 py-1 rounded-full font-mono text-[10px] transition-colors ${
                        waterRiseM === p.value
                          ? "bg-[#5EA8C8]/20 text-[#7CC2DF]"
                          : "bg-[#F3EFE6]/[0.05] text-[#8F968E] hover:text-[#F3EFE6]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between text-[11px] mb-1.5">
                    <span className="text-[#8F968E]">Drainage Window</span>
                    <span className="font-mono text-[#4DC49C]">{recoveryDays}d</span>
                  </div>
                  <input
                    type="range" min={0} max={10} step={1}
                    value={recoveryDays}
                    onChange={e => setRecoveryDays(Number(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-1.5">
                    <span className="text-[#8F968E]">Repair / Day</span>
                    <span className="font-mono text-[#F3EFE6]">{repairRate} nodes</span>
                  </div>
                  <input
                    type="range" min={1} max={10} step={1}
                    value={repairRate}
                    onChange={e => setRepairRate(Number(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <h3 className="text-xs font-medium text-[#8F968E]">
                  Include Sections
                </h3>
                {REPORT_SECTIONS.map((section) => {
                  const isSelected = selectedSections.includes(section.id);
                  return (
                    <button
                      type="button"
                      key={section.id}
                      onClick={() => toggleSection(section.id)}
                      className={`w-full text-left flex items-start gap-3 p-3.5 rounded-2xl transition-all ${
                        isSelected
                          ? "bg-[#D99B26]/12 shadow-[inset_0_1px_0_rgba(217,155,38,0.18)]"
                          : "bg-[#F3EFE6]/[0.025] hover:bg-[#F3EFE6]/[0.05]"
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[9px] transition-colors ${
                          isSelected
                            ? "bg-[#D99B26] text-[#0F1110] font-bold"
                            : "bg-[#F3EFE6]/10 text-transparent"
                        }`}
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className={`font-medium text-xs ${isSelected ? "text-[#F3EFE6]" : "text-[#C7C2B6]"}`}>
                          {section.label}
                        </span>
                        <div className="text-[11px] text-[#8F968E] mt-0.5">{section.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="surface-well p-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handlePreview}
                disabled={busy || selectedSections.length === 0}
                className="px-4 py-2.5 bg-[#F3EFE6]/[0.07] text-[#D99B26] text-xs font-semibold rounded-full hover:bg-[#F3EFE6]/[0.12] transition-colors disabled:opacity-45"
              >
                {previewLoading ? "Computing..." : "Preview Impact"}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={busy || selectedSections.length === 0}
                className="px-4 py-2.5 bg-[#D99B26] text-[#0F1110] text-xs font-semibold rounded-full hover:bg-[#E5AC3B] transition-colors disabled:opacity-45 shadow-[0_6px_20px_-6px_rgba(217,155,38,0.5)]"
              >
                {downloading ? "Building PDF..." : "Download PDF"}
              </button>
            </div>
          </div>

          {/* Live impact preview column */}
          <div className="lg:col-span-7 space-y-6">
            {!preview ? (
              <div
                className="surface-glass rounded-3xl p-8 space-y-6"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 90% 10%, rgba(217, 155, 38, 0.1), transparent 55%)",
                }}
              >
                <div className="text-xs font-medium text-[#D99B26]">
                  Comprehensive Scenario Preview
                </div>
                <h2 className="font-display text-3xl font-medium text-[#F3EFE6]">
                  {rainDays}-day rain rise to +{waterRiseM.toFixed(1)}m peak water
                </h2>
                <p className="text-sm text-[#C7C2B6] leading-relaxed">
                  Click <span className="font-medium text-[#D99B26]">Preview Impact</span> to compute and inspect day-by-day network fragmentation, water-depth sensitivity curves, submerged hospitals/fire/police stations, travel-time detour inflation, and gatekeeper exposure on screen — or export the multi-page PDF directly.
                </p>
                <div className="surface-well grid sm:grid-cols-3 gap-5 p-5 rounded-2xl text-xs">
                  <div>
                    <div className="text-[#8F968E] text-[11px]">Rain / Rise Window</div>
                    <div className="text-[#F3EFE6] font-medium mt-1">{rainDays} day(s) to +{waterRiseM.toFixed(1)}m</div>
                  </div>
                  <div>
                    <div className="text-[#8F968E] text-[11px]">Drainage Window</div>
                    <div className="text-[#4DC49C] font-medium mt-1">{recoveryDays} day(s) recession</div>
                  </div>
                  <div>
                    <div className="text-[#8F968E] text-[11px]">Terrain Screening</div>
                    <div className="text-[#7CC2DF] font-medium mt-1">SRTM DEM + OSM POIs</div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Peak summary fluid cards */}
                <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3.5">
                  <div className="surface-glass rounded-3xl p-5">
                    <div className="text-[11px] text-[#8F968E]">Closed at Peak</div>
                    <div className="font-display text-3xl font-medium text-[#F28B88] mt-1">
                      {fa?.peak_topology?.closed_junctions.toLocaleString() ?? 0}
                    </div>
                    <div className="text-[11px] text-[#8F968E] mt-1">
                      {fa?.peak_topology?.severed_segments.toLocaleString() ?? 0} edges severed
                    </div>
                  </div>
                  <div className="surface-glass rounded-3xl p-5">
                    <div className="text-[11px] text-[#8F968E]">Surviving LCC</div>
                    <div className="font-display text-3xl font-medium text-[#4DC49C] mt-1">
                      {fa?.peak_topology ? `${(fa.peak_topology.lcc_fraction * 100).toFixed(1)}%` : "N/A"}
                    </div>
                    <div className="text-[11px] text-[#8F968E] mt-1">
                      {fa?.peak_topology?.num_components ?? 1} component(s)
                    </div>
                  </div>
                  <div className="surface-glass rounded-3xl p-5">
                    <div className="text-[11px] text-[#8F968E]">Detour / RI</div>
                    <div className="font-display text-3xl font-medium text-[#D99B26] mt-1">
                      {fa?.routing_impact?.resilience_index?.toFixed(4) ?? "N/A"}
                    </div>
                    <div className="text-[11px] text-[#8F968E] mt-1">
                      {fa?.routing_impact?.reachable_path_inflation
                        ? `${fa.routing_impact.reachable_path_inflation.toFixed(3)}x trip time`
                        : "N/A"}
                    </div>
                  </div>
                  <div className="surface-glass rounded-3xl p-5">
                    <div className="text-[11px] text-[#8F968E]">Hospital Cutoff</div>
                    <div className="font-display text-3xl font-medium text-[#7CC2DF] mt-1">
                      {fa?.facility_impact?.dry_junctions_losing_hospital_access?.toLocaleString() ?? "N/A"}
                    </div>
                    <div className="text-[11px] text-[#8F968E] mt-1">
                      {fa?.facility_impact?.flooded_hospitals ?? 0} / {fa?.facility_impact?.total_hospitals ?? 0} hosp. wet
                    </div>
                  </div>
                </div>

                {/* Rising-water trajectory chart & table */}
                {chartData.length > 0 && (
                  <div className="surface-glass rounded-3xl p-6 space-y-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-xl font-medium text-[#F3EFE6]">
                        Day-by-Day Rain Rise &amp; Drainage Trajectory
                      </h3>
                      <span className="font-mono text-[11px] text-[#8F968E]">
                        DEM {fa?.elevation_bounds_m?.min}m–{fa?.elevation_bounds_m?.max}m ASL · peak {fa?.peak_water_level_asl_m}m
                      </span>
                    </div>

                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <defs>
                            <linearGradient id="reportSage" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#2E9B77" stopOpacity={0.38} />
                              <stop offset="95%" stopColor="#2E9B77" stopOpacity={0.0} />
                            </linearGradient>
                            <linearGradient id="reportTerracotta" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#D9534F" stopOpacity={0.34} />
                              <stop offset="95%" stopColor="#D9534F" stopOpacity={0.0} />
                            </linearGradient>
                          </defs>
                          <XAxis dataKey="day" stroke="#636B63" fontSize={11} tickLine={false} axisLine={false} />
                          <YAxis yAxisId="left" stroke="#636B63" fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} />
                          <YAxis yAxisId="right" orientation="right" stroke="#F28B88" fontSize={11} tickLine={false} axisLine={false} />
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
                          <Area yAxisId="left" type="monotone" dataKey="lcc_pct" name="Surviving network (%)" stroke="#2E9B77" strokeWidth={2.5} fill="url(#reportSage)" />
                          <Area yAxisId="right" type="monotone" dataKey="closed_junctions" name="Closed junctions" stroke="#D9534F" strokeWidth={2.5} fill="url(#reportTerracotta)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="overflow-x-auto max-h-60 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#F3EFE6]/[0.06] text-[11px] text-[#8F968E]">
                            <th className="py-2 pr-2 font-medium">Day</th>
                            <th className="py-2 px-2 font-medium">Phase</th>
                            <th className="py-2 px-2 font-medium">Rise</th>
                            <th className="py-2 px-2 font-medium">Closed</th>
                            <th className="py-2 px-2 font-medium">Severed Edges</th>
                            <th className="py-2 px-2 font-medium">LCC %</th>
                            <th className="py-2 pl-2 font-medium">Hosp. Wet</th>
                          </tr>
                        </thead>
                        <tbody>
                          {chartData.map(row => (
                            <tr key={row.day} className="border-b border-[#F3EFE6]/[0.04] font-mono">
                              <td className="py-2 pr-2 text-[#D99B26]">D{row.day}</td>
                              <td className="py-2 px-2 font-sans text-[#F3EFE6]">{row.phase}</td>
                              <td className="py-2 px-2 text-[#7CC2DF]">+{row.depth_m.toFixed(2)}m</td>
                              <td className="py-2 px-2 text-[#F28B88]">{row.closed_junctions.toLocaleString()}</td>
                              <td className="py-2 px-2 text-[#C7C2B6]">{row.severed_segments.toLocaleString()}</td>
                              <td className="py-2 px-2 text-[#4DC49C]">{row.lcc_pct.toFixed(1)}%</td>
                              <td className="py-2 pl-2 text-[#C7C2B6]">{row.hospitals_affected}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Facilities & Routing Summary */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="surface-glass rounded-3xl p-6 space-y-3 text-xs">
                    <h3 className="text-xs font-medium text-[#8F968E]">
                      Emergency Facilities at +{waterRiseM.toFixed(1)}m
                    </h3>
                    {fa?.facility_impact?.available ? (
                      <div className="space-y-2 font-mono">
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">Hospitals operational</span>
                          <span className="text-[#4DC49C]">{fa.facility_impact.operational_hospitals} / {fa.facility_impact.total_hospitals}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">Fire &amp; police operational</span>
                          <span className="text-[#4DC49C]">{fa.facility_impact.operational_emergency_stations} / {fa.facility_impact.total_emergency_stations}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">Dry junctions losing hospitals</span>
                          <span className="text-[#F28B88]">{fa.facility_impact.dry_junctions_losing_hospital_access?.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">Nearest hospital (base / peak)</span>
                          <span className="text-[#F3EFE6]">
                            {formatDistance(fa.facility_impact.baseline_mean_hospital_dist_m)} / {formatDistance(fa.facility_impact.peak_mean_hospital_dist_m)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[#8F968E]">Facility POIs unavailable for this AOI.</p>
                    )}
                  </div>

                  <div className="surface-glass rounded-3xl p-6 space-y-3 text-xs">
                    <h3 className="text-xs font-medium text-[#8F968E]">
                      Routing &amp; Depth Sensitivity
                    </h3>
                    {fa?.routing_impact && (
                      <div className="space-y-2 font-mono">
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">Baseline mean trip</span>
                          <span className="text-[#F3EFE6]">{formatDuration(fa.routing_impact.baseline_avg_path_s)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">Peak mean trip (w/ penalty)</span>
                          <span className="text-[#D99B26]">{formatDuration(fa.routing_impact.perturbed_avg_path_s)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">OD pairs severed</span>
                          <span className="text-[#F28B88]">
                            {fa.routing_impact.pairs_severed.toLocaleString()} ({((fa.routing_impact.unreachable_fraction ?? 0) * 100).toFixed(1)}%)
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8F968E]">Gatekeepers inundated</span>
                          <span className="text-[#F3EFE6]">
                            {preview.top_gatekeepers.filter(g => g.flooded_at_peak).length} / {preview.top_gatekeepers.length}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Data coverage & provenance */}
                <div className="surface-glass rounded-3xl p-6 text-xs space-y-3">
                  <div className="text-xs font-medium text-[#8F968E]">
                    Data Coverage &amp; Verification
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {[
                      ["OSM Drive Graph", preview.data_coverage.osm_graph],
                      ["SRTM DEM", preview.data_coverage.dem],
                      ["Hospital & Emergency POIs", preview.data_coverage.hospitals_and_emergency_pois],
                      ["WorldPop CSV", preview.data_coverage.worldpop_csv],
                      ["OD Commuter Survey", preview.data_coverage.od_matrix_csv],
                    ].map(([label, ok]) => (
                      <span
                        key={String(label)}
                        className={`px-3 py-1 rounded-full ${
                          ok
                            ? "bg-[#2E9B77]/14 text-[#4DC49C]"
                            : "bg-[#F3EFE6]/[0.05] text-[#8F968E]"
                        }`}
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                  <ProvenanceBadge provenance={preview.data_provenance} />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
