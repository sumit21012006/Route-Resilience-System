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
    <div className="min-h-screen bg-[#0F1110] p-6 md:p-8 text-[#F3EFE6]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="border-b border-[#2A2F2C] pb-6">
          <div className="font-mono text-xs text-[#D99B26] tracking-[0.2em] uppercase mb-2">
            06 / Dispatch &amp; Export
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[#F3EFE6]">
            Situation Reports
          </h1>
          <p className="text-[#8F968E] text-sm mt-1">
            Model multi-day rain accumulation and rising water levels against DEM terrain, road routes, and emergency services, then inspect or export a comprehensive PDF.
          </p>
        </div>

        {error && (
          <div className="bg-[#D9534F]/10 border border-[#D9534F]/40 rounded-sm p-4 text-[#F28B88] text-xs font-mono">
            {error}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Configuration column */}
          <div className="lg:col-span-5 bg-[#161918] border border-[#2A2F2C] rounded-sm overflow-hidden">
            <div className="p-5 space-y-5 border-b border-[#2A2F2C]">
              <div>
                <h2 className="font-display text-xl font-medium text-[#F3EFE6]">
                  Rain &amp; Rising-Water Scenario
                </h2>
                <p className="text-xs text-[#8F968E] mt-1">
                  Configure how long water rises and how high above the lowest sampled terrain it reaches.
                </p>
              </div>

              <label className="block text-xs text-[#C7C2B6]">
                <span className="font-mono uppercase tracking-wider text-[10px] text-[#8F968E] block mb-1">
                  Study Area Title
                </span>
                <input
                  value={cityName}
                  onChange={e => setCityName(e.target.value)}
                  className="w-full rounded-sm bg-[#0B0D0C] border border-[#2A2F2C] px-3 py-2 text-xs font-mono text-[#F3EFE6] focus:outline-none focus:border-[#D99B26]"
                />
              </label>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#C7C2B6]">Rain / Water-Rise Duration</span>
                  <span className="font-mono text-[#D99B26] font-semibold">{rainDays} day(s)</span>
                </div>
                <input
                  type="range" min={1} max={14} step={1}
                  value={rainDays}
                  onChange={e => setRainDays(Number(e.target.value))}
                  className="w-full accent-[#D99B26] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#C7C2B6]">Peak Water Rise Above Min Terrain</span>
                  <span className="font-mono text-[#7CC2DF] font-semibold">+{waterRiseM.toFixed(1)} m</span>
                </div>
                <input
                  type="range" min={1} max={35} step={0.5}
                  value={waterRiseM}
                  onChange={e => setWaterRiseM(Number(e.target.value))}
                  className="w-full accent-[#5EA8C8] cursor-pointer"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {DEPTH_PRESETS.map(p => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setWaterRiseM(p.value)}
                      className={`px-2 py-1 rounded-sm border font-mono text-[10px] transition-colors ${
                        waterRiseM === p.value
                          ? "border-[#5EA8C8] bg-[#5EA8C8]/15 text-[#7CC2DF]"
                          : "border-[#2A2F2C] bg-[#0B0D0C] text-[#8F968E] hover:text-[#F3EFE6]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-[#8F968E]">Drainage Window</span>
                    <span className="font-mono text-[#4DC49C]">{recoveryDays}d</span>
                  </div>
                  <input
                    type="range" min={0} max={10} step={1}
                    value={recoveryDays}
                    onChange={e => setRecoveryDays(Number(e.target.value))}
                    className="w-full accent-[#2E9B77] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-[#8F968E]">Cascade Repair/Day</span>
                    <span className="font-mono text-[#F3EFE6]">{repairRate} nodes</span>
                  </div>
                  <input
                    type="range" min={1} max={10} step={1}
                    value={repairRate}
                    onChange={e => setRepairRate(Number(e.target.value))}
                    className="w-full accent-[#D99B26] cursor-pointer"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#2A2F2C] space-y-2">
                <h3 className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#8F968E]">
                  Include Sections
                </h3>
                {REPORT_SECTIONS.map((section, idx) => {
                  const isSelected = selectedSections.includes(section.id);
                  return (
                    <button
                      type="button"
                      key={section.id}
                      onClick={() => toggleSection(section.id)}
                      className={`w-full text-left flex items-start gap-2.5 p-3 rounded-sm border transition-colors ${
                        isSelected
                          ? "bg-[#1E2320] border-[#D99B26]/60"
                          : "bg-[#0B0D0C] border-[#2A2F2C] hover:border-[#8F968E]/60"
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 font-mono text-[10px] ${
                          isSelected
                            ? "border-[#D99B26] bg-[#D99B26] text-[#0F1110]"
                            : "border-[#8F968E]/50 bg-[#0F1110] text-transparent"
                        }`}
                        aria-hidden="true"
                      >
                        X
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-medium text-xs ${isSelected ? "text-[#F3EFE6]" : "text-[#C7C2B6]"}`}>
                            {section.label}
                          </span>
                          <span className="font-mono text-[10px] text-[#8F968E]">0{idx + 1}</span>
                        </div>
                        <div className="text-[11px] text-[#8F968E] mt-0.5">{section.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-5 bg-[#0B0D0C] grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handlePreview}
                disabled={busy || selectedSections.length === 0}
                className="px-4 py-2.5 border border-[#D99B26]/60 bg-[#161918] text-[#D99B26] font-mono text-xs font-semibold uppercase tracking-wider rounded-sm hover:bg-[#1E2320] transition-colors disabled:opacity-45"
              >
                {previewLoading ? "Computing..." : "Preview Impact"}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={busy || selectedSections.length === 0}
                className="px-4 py-2.5 bg-[#D99B26] text-[#0F1110] font-mono text-xs font-semibold uppercase tracking-wider rounded-sm hover:bg-[#E0A93E] transition-colors disabled:opacity-45"
              >
                {downloading ? "Building PDF..." : "Download PDF"}
              </button>
            </div>
          </div>

          {/* Live impact preview column */}
          <div className="lg:col-span-7 space-y-5">
            {!preview ? (
              <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-8 space-y-4">
                <div className="font-mono text-xs uppercase tracking-widest text-[#D99B26]">
                  Comprehensive Scenario Preview
                </div>
                <h2 className="font-display text-2xl font-medium text-[#F3EFE6]">
                  {rainDays}-day rain rise to +{waterRiseM.toFixed(1)}m peak water
                </h2>
                <p className="text-sm text-[#C7C2B6] leading-relaxed">
                  Click <span className="font-mono text-[#D99B26]">Preview Impact</span> to compute and inspect day-by-day network fragmentation, water-depth sensitivity curves, submerged hospitals/fire/police stations, travel-time detour inflation, and gatekeeper exposure on screen — or click <span className="font-mono text-[#F3EFE6]">Download PDF</span> to export the complete multi-page report immediately.
                </p>
                <div className="grid sm:grid-cols-3 gap-3 pt-2 text-xs font-mono">
                  <div className="p-3 bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm">
                    <div className="text-[#8F968E] text-[10px]">RAIN / RISE WINDOW</div>
                    <div className="text-[#F3EFE6] mt-1">{rainDays} day(s) to +{waterRiseM.toFixed(1)}m</div>
                  </div>
                  <div className="p-3 bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm">
                    <div className="text-[#8F968E] text-[10px]">DRAINAGE WINDOW</div>
                    <div className="text-[#4DC49C] mt-1">{recoveryDays} day(s) recession</div>
                  </div>
                  <div className="p-3 bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm">
                    <div className="text-[#8F968E] text-[10px]">TERRAIN SCREENING</div>
                    <div className="text-[#7CC2DF] mt-1">SRTM DEM + OSM POIs</div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Peak summary cards */}
                <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">Closed at Peak</div>
                    <div className="font-display text-2xl font-medium text-[#F28B88] mt-1">
                      {fa?.peak_topology?.closed_junctions.toLocaleString() ?? 0}
                    </div>
                    <div className="font-mono text-[10px] text-[#8F968E] mt-1">
                      {fa?.peak_topology?.severed_segments.toLocaleString() ?? 0} edges severed
                    </div>
                  </div>
                  <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">Surviving LCC</div>
                    <div className="font-display text-2xl font-medium text-[#4DC49C] mt-1">
                      {fa?.peak_topology ? `${(fa.peak_topology.lcc_fraction * 100).toFixed(1)}%` : "N/A"}
                    </div>
                    <div className="font-mono text-[10px] text-[#8F968E] mt-1">
                      {fa?.peak_topology?.num_components ?? 1} component(s)
                    </div>
                  </div>
                  <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">Detour / RI</div>
                    <div className="font-display text-2xl font-medium text-[#D99B26] mt-1">
                      {fa?.routing_impact?.resilience_index?.toFixed(4) ?? "N/A"}
                    </div>
                    <div className="font-mono text-[10px] text-[#8F968E] mt-1">
                      {fa?.routing_impact?.reachable_path_inflation
                        ? `${fa.routing_impact.reachable_path_inflation.toFixed(3)}x trip time`
                        : "N/A"}
                    </div>
                  </div>
                  <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">Hospital Cutoff</div>
                    <div className="font-display text-2xl font-medium text-[#7CC2DF] mt-1">
                      {fa?.facility_impact?.dry_junctions_losing_hospital_access?.toLocaleString() ?? "N/A"}
                    </div>
                    <div className="font-mono text-[10px] text-[#8F968E] mt-1">
                      {fa?.facility_impact?.flooded_hospitals ?? 0} / {fa?.facility_impact?.total_hospitals ?? 0} hosp. wet
                    </div>
                  </div>
                </div>

                {/* Rising-water trajectory chart & table */}
                {chartData.length > 0 && (
                  <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-5 space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-lg font-medium text-[#F3EFE6]">
                        Day-by-Day Rain Rise &amp; Drainage Trajectory
                      </h3>
                      <span className="font-mono text-[11px] text-[#8F968E]">
                        DEM {fa?.elevation_bounds_m?.min}m–{fa?.elevation_bounds_m?.max}m ASL · peak {fa?.peak_water_level_asl_m}m
                      </span>
                    </div>

                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#2A2F2C" vertical={false} />
                          <XAxis dataKey="day" stroke="#8F968E" fontSize={11} tickLine={false} axisLine={{ stroke: "#2A2F2C" }} />
                          <YAxis yAxisId="left" stroke="#8F968E" fontSize={11} tickLine={false} domain={[0, 100]} />
                          <YAxis yAxisId="right" orientation="right" stroke="#F28B88" fontSize={11} tickLine={false} />
                          <Tooltip
                            contentStyle={{ backgroundColor: "#161918", borderColor: "#2A2F2C", borderRadius: "2px", color: "#F3EFE6" }}
                            labelStyle={{ color: "#C7C2B6", fontFamily: "IBM Plex Mono, monospace" }}
                          />
                          <Legend />
                          <Area yAxisId="left" type="monotone" dataKey="lcc_pct" name="Surviving network (%)" stroke="#2E9B77" strokeWidth={2} fill="#2E9B77" fillOpacity={0.16} />
                          <Area yAxisId="right" type="stepAfter" dataKey="closed_junctions" name="Closed junctions" stroke="#D9534F" strokeWidth={2} fill="#D9534F" fillOpacity={0.16} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="overflow-x-auto max-h-60 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#2A2F2C] font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">
                            <th className="py-2 pr-2">Day</th>
                            <th className="py-2 px-2">Phase</th>
                            <th className="py-2 px-2">Rise</th>
                            <th className="py-2 px-2">Closed</th>
                            <th className="py-2 px-2">Severed Edges</th>
                            <th className="py-2 px-2">LCC %</th>
                            <th className="py-2 pl-2">Hosp. Wet</th>
                          </tr>
                        </thead>
                        <tbody>
                          {chartData.map(row => (
                            <tr key={row.day} className="border-b border-[#2A2F2C]/50 font-mono">
                              <td className="py-1.5 pr-2 text-[#D99B26]">D{row.day}</td>
                              <td className="py-1.5 px-2 font-sans text-[#F3EFE6]">{row.phase}</td>
                              <td className="py-1.5 px-2 text-[#7CC2DF]">+{row.depth_m.toFixed(2)}m</td>
                              <td className="py-1.5 px-2 text-[#F28B88]">{row.closed_junctions.toLocaleString()}</td>
                              <td className="py-1.5 px-2 text-[#C7C2B6]">{row.severed_segments.toLocaleString()}</td>
                              <td className="py-1.5 px-2 text-[#4DC49C]">{row.lcc_pct.toFixed(1)}%</td>
                              <td className="py-1.5 pl-2 text-[#C7C2B6]">{row.hospitals_affected}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Facilities & Routing Summary */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-5 space-y-2.5 text-xs">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#8F968E]">
                      Emergency Facilities at +{waterRiseM.toFixed(1)}m
                    </h3>
                    {fa?.facility_impact?.available ? (
                      <div className="space-y-1.5 font-mono">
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

                  <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-5 space-y-2.5 text-xs">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#8F968E]">
                      Routing &amp; Depth Sensitivity
                    </h3>
                    {fa?.routing_impact && (
                      <div className="space-y-1.5 font-mono">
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
                <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm p-5 text-xs space-y-3">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[#8F968E]">
                    Data Coverage &amp; Verification
                  </div>
                  <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                    {[
                      ["OSM Drive Graph", preview.data_coverage.osm_graph],
                      ["SRTM DEM", preview.data_coverage.dem],
                      ["Hospital & Emergency POIs", preview.data_coverage.hospitals_and_emergency_pois],
                      ["WorldPop CSV", preview.data_coverage.worldpop_csv],
                      ["OD Commuter Survey", preview.data_coverage.od_matrix_csv],
                    ].map(([label, ok]) => (
                      <span
                        key={String(label)}
                        className={`px-2 py-1 rounded-sm border ${
                          ok
                            ? "border-[#2E9B77]/40 bg-[#2E9B77]/10 text-[#4DC49C]"
                            : "border-[#2A2F2C] bg-[#0B0D0C] text-[#8F968E]"
                        }`}
                      >
                        {ok ? "OK" : "MISSING"} · {label}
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
