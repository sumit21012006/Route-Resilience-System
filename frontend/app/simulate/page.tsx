"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import {
  ablateNodes, runCascade, computeRoute, runScenarios, compareAblation, simulateFlood, getReliefCamps,
  getTrafficImpact, getTrafficDataStatus, uploadTrafficData, getGraphGeoJSON,
  getHospitalAccessibility, DataUnavailableError,
} from "@/lib/api";
import type {
  AblateCompareResponse, AblationResponse, CascadeStep, MultiScenarioResponse,
  TrafficDataStatus, TrafficImpactResponse,
} from "@/lib/api";
import { ProvenanceBadge, DataUnavailablePanel } from "@/components/ProvenanceBadge";
import { findNearestNodeId, formatDistance, formatDuration } from "@/lib/utils";

type Tab = "ablate" | "route" | "scenarios" | "flood" | "traffic";

export default function SimulatePage() {
  const [tab, setTab] = useState<Tab>("route");
  const [selectedNodes, setSelectedNodes] = useState<string[]>([]);
  const [cascadeDepth, setCascadeDepth] = useState(3);
  const [ablation, setAblation] = useState<AblationResponse | null>(null);
  const [cascade, setCascade] = useState<any | null>(null);
  const [route, setRoute] = useState<any | null>(null);
  const [scenarios, setScenarios] = useState<MultiScenarioResponse | null>(null);
  const [ablateCompare, setAblateCompare] = useState<AblateCompareResponse | null>(null);
  const [compareTopN, setCompareTopN] = useState(5);
  const [flood, setFlood] = useState<Awaited<ReturnType<typeof simulateFlood>> | null>(null);
  const [relief, setRelief] = useState<any | null>(null);
  const [waterDepth, setWaterDepth] = useState<number | undefined>(undefined);
  const [depthBounds, setDepthBounds] = useState<{ min: number; max: number } | null>(null);
  const [trafficImpact, setTrafficImpact] = useState<TrafficImpactResponse | null>(null);
  const [trafficData, setTrafficData] = useState<TrafficDataStatus | null>(null);
  const [trafficFile, setTrafficFile] = useState<File | null>(null);
  const [trafficSource, setTrafficSource] = useState("");
  const [trafficYear, setTrafficYear] = useState(new Date().getFullYear());
  const [trafficLicense, setTrafficLicense] = useState("");
  const [graphGeojson, setGraphGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [graphAttempt, setGraphAttempt] = useState(0);
  const [facilities, setFacilities] = useState<Awaited<ReturnType<typeof getHospitalAccessibility>>["hospitals"] | null>(null);
  const [facilityName, setFacilityName] = useState("");
  const [srcNode, setSrcNode] = useState("");
  const [tgtNode, setTgtNode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<DataUnavailableError | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [numCamps, setNumCamps] = useState(3);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setGraphError(null);
    const timeout = setTimeout(() => {
      if (active) {
        setGraphError("The road graph is taking too long to load. Check that the backend is running on port 8000, then retry.");
        controller.abort();
      }
    }, 30000);
    getGraphGeoJSON(controller.signal).then(graph => {
      if (active) { setGraphGeojson(graph); setGraphError(null); }
    }).catch(e => {
      if (active && !controller.signal.aborted) setGraphError(`Cannot load the road network: ${e.message}. Start the backend using backend/.venv/Scripts/python.exe.`);
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [graphAttempt]);

  useEffect(() => {
    if (tab !== "traffic") return;
    getTrafficDataStatus().then(setTrafficData).catch(e => setError(e.message));
  }, [tab]);

  useEffect(() => {
    if (tab !== "flood") return;
    let active = true;
    setIsSyncing(true);
    setUnavailable(null);
    const timer = setTimeout(() => {
      simulateFlood(waterDepth).then(res => {
        if (!active) return;
        setFlood(res);
        setRoute(null);
        setRelief(null);
        setDepthBounds(res.relative_depth_bounds);
        setUnavailable(null); setError(null);
      }).catch(e => {
        if (!active) return;
        setFlood(null);
        if (e instanceof DataUnavailableError) setUnavailable(e);
        else setError(e.message);
      }).finally(() => { if (active) setIsSyncing(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [tab, waterDepth]);

  const handleAblate = async () => {
    setLoading(true); setError(null); setUnavailable(null);
    if (!selectedNodes.length) { setError("Select a junction on the map first."); setLoading(false); return; }
    try {
      const ablateRes = await ablateNodes(selectedNodes, 0);
      setAblation(ablateRes); setRoute(null); setRelief(null); setScenarios(null); setAblateCompare(null);
      setSelectedNodes(ablateRes.ablated_nodes);
      const seeds = ablateRes.ablated_nodes;
      const cascadeRes = await runCascade(seeds, cascadeDepth, 0.7);
      setCascade(cascadeRes);
    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    } finally { setLoading(false); }
  };

  const loadDestinations = async () => {
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const data = await getHospitalAccessibility();
      setFacilities([...data.hospitals].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      if (e instanceof DataUnavailableError) setUnavailable(e);
      else setError((e as Error).message);
    } finally { setLoading(false); }
  };

  const handleRoute = async () => {
    if (!srcNode || !tgtNode || srcNode === tgtNode) { setError("Please enter source and target node IDs"); return; }
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const floodedNodes = flood?.ablated_nodes ?? [];
      const ablatedNodes = ablation?.ablated_nodes ?? [];
      const allBrokenNodes = Array.from(new Set([...floodedNodes, ...ablatedNodes]));
      const res = await computeRoute(srcNode, tgtNode, allBrokenNodes);
      setRoute(res);
    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    } finally { setLoading(false); }
  };

  const handleScenarios = async () => {
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const predefinedScenarios = [
        { name: "Baseline", description: "All mapped junctions available", ablated_node_ids: [] as string[] },
      ];
      const closureNodes = Array.from(
        new Set(ablation?.ablated_nodes?.length ? ablation.ablated_nodes : selectedNodes)
      ).filter(Boolean);
      if (closureNodes.length > 0) {
        predefinedScenarios.push({
          name: "Selected Closures",
          description: `${closureNodes.length} closed junction(s)`,
          ablated_node_ids: closureNodes,
        });
      }
      const floodNodes = Array.from(new Set(flood?.ablated_nodes ?? [])).filter(Boolean);
      if (floodNodes.length > 0) {
        predefinedScenarios.push({
          name: `Flood (${flood?.water_depth_m ?? 0}m)`,
          description: "Junctions below current terrain water level",
          ablated_node_ids: floodNodes,
        });
      }

      const compareRes = await compareAblation(compareTopN);
      const scenariosRes = await runScenarios(predefinedScenarios);
      setAblateCompare(compareRes);
      setScenarios(scenariosRes);
    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    } finally { setLoading(false); }
  };

  const handleRelief = async (n?: number) => {
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const floodedNodes = flood?.ablated_nodes ?? [];
      const ablatedNodes = ablation?.ablated_nodes ?? [];
      const allBrokenNodes = Array.from(new Set([...floodedNodes, ...ablatedNodes]));
      const res = await getReliefCamps(allBrokenNodes, n ?? numCamps);
      setRelief(res);
    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    } finally { setLoading(false); }
  };

  const handleTrafficImpact = async () => {
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const nodes = Array.from(new Set([...selectedNodes, ...(ablation?.ablated_nodes ?? []), ...(flood?.ablated_nodes ?? [])]));
      setTrafficImpact(await getTrafficImpact(nodes));
    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    } finally { setLoading(false); }
  };

  const handleTrafficUpload = async () => {
    if (!trafficFile || !trafficSource.trim()) {
      setError("Choose an OD CSV and enter its published source or survey description.");
      return;
    }
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const status = await uploadTrafficData(trafficFile, trafficSource, trafficYear, trafficLicense);
      setTrafficData(status);
      setTrafficImpact(null);
      setTrafficFile(null);
    } catch (e: any) {
      setError(e.message);
    } finally { setLoading(false); }
  };

  const reset = () => {
    setFacilityName(""); setWaterDepth(undefined); setDepthBounds(null); setTab("route");
    setAblation(null); setCascade(null); setRoute(null); setScenarios(null); setAblateCompare(null);
    setFlood(null); setRelief(null); setTrafficImpact(null); setError(null);
    setSelectedNodes([]); setSrcNode(""); setTgtNode("");
  };

  const handleMapClick = (nodeId: string) => {
    if (loading) return;
    setRoute(null);
    if (["ablate", "traffic"].includes(tab)) {
      setSelectedNodes(prev => prev.includes(nodeId) ? prev.filter(n => n !== nodeId) : [...prev, nodeId]);
    } else if (tab === "route") {
      if (!srcNode) setSrcNode(nodeId);
      else if (!tgtNode && nodeId !== srcNode) setTgtNode(nodeId);
      else { setFacilityName(""); setSrcNode(nodeId); setTgtNode(""); }
    }
  };

  return (
    <div className="min-h-screen px-6 py-8 text-[#F3EFE6] sm:px-10">
      <div className="max-w-6xl mx-auto space-y-7">
        <header className="space-y-1.5">
          <div className="text-xs font-medium text-[#D99B26]">Scenario Planner</div>
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h1 className="font-display text-3xl sm:text-4xl font-medium">Road closure planner</h1>
            <p className="text-[#8F968E] text-xs">
              Compare baseline vs. disrupted journeys on the mapped drive graph
            </p>
          </div>
          <p className="text-xs text-[#8F968E] max-w-3xl pt-1">
            Click two junctions on the map to choose a start and destination, close a junction or apply terrain flood depth, and recompute routing. Travel times use assumed class speeds.
          </p>
        </header>

        <div className="surface-glass inline-flex flex-wrap items-center gap-1 p-1.5 rounded-full">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              disabled={loading || (tab === "flood" && isSyncing)}
              onClick={() => { setTab(t.id as Tab); setError(null); setUnavailable(null); }}
              className={`px-4 py-1.5 rounded-full text-xs transition-all ${
                tab === t.id
                  ? "bg-[#D99B26] text-[#0F1110] font-semibold shadow-sm"
                  : "text-[#8F968E] hover:text-[#F3EFE6]"
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            disabled={loading}
            onClick={() => { reset(); setUnavailable(null); }}
            className="px-4 py-1.5 rounded-full text-xs text-[#8F968E] hover:text-[#F3EFE6] hover:bg-[#F3EFE6]/[0.06] transition-colors"
          >
            Reset
          </button>
        </div>

        <div className="grid lg:grid-cols-3 gap-6 items-start">
          <div className="lg:col-span-1 space-y-5">
            {(tab === "ablate" || tab === "traffic") && (
              <div className="surface-glass rounded-3xl p-6">
                <h2 className="text-xs font-medium mb-4 text-[#8F968E]">
                  Junctions to close
                </h2>

                {tab === "ablate" && (
                  <div className="mb-4">
                    <label className="text-xs text-[#8F968E] mb-2 block">Max Cascade Iterations (Depth)</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="range" min={1} max={10} value={cascadeDepth}
                        onChange={e => setCascadeDepth(+e.target.value)}
                        className="flex-1"
                      />
                      <span className="font-mono text-[#F3EFE6] w-6 text-center">{cascadeDepth}</span>
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs text-[#8F968E] mb-2 block">Or enter node IDs manually (comma-separated)</label>
                  <textarea
                    className="surface-well w-full rounded-2xl p-3.5 text-xs font-mono text-[#F3EFE6] resize-none h-20 focus:outline-none focus:ring-1 focus:ring-[#D99B26]/50"
                    placeholder="Click a junction on the map"
                    value={selectedNodes.join(", ")}
                    onChange={e => setSelectedNodes(e.target.value.split(",").map(s => s.trim()).filter(Boolean))}
                  />
                </div>
              </div>
            )}

            {tab === "traffic" && (
              <div className="surface-glass rounded-3xl p-6 space-y-3.5">
                <h2 className="text-xs font-medium text-[#8F968E]">OD survey data</h2>
                {trafficData?.available ? (
                  <div className="rounded-2xl bg-[#2E9B77]/12 p-4 text-xs space-y-1">
                    <p className="font-semibold text-[#4DC49C]">Validated survey installed</p>
                    <p>{trafficData.total_daily_trips?.toLocaleString()} daily trips across {trafficData.positive_od_pairs?.toLocaleString()} positive OD pairs.</p>
                    <p className="text-[#8F968E]">{trafficData.source ?? "Source metadata missing"}{trafficData.survey_year ? ` · ${trafficData.survey_year}` : ""}</p>
                    {trafficData.checksum_matches_metadata === false && (
                      <p className="text-[#E09F3E]">The CSV checksum no longer matches its import metadata.</p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#C7C2B6]">
                    Import a measured household-travel or transport-study OD matrix. The model will not generate substitute commuter demand.
                  </p>
                )}

                <label className="block text-xs text-[#C7C2B6]">
                  CSV file
                  <input type="file" accept=".csv,text/csv" disabled={loading} onChange={e => setTrafficFile(e.target.files?.[0] ?? null)} className="mt-1.5 block w-full text-xs text-[#8F968E]" />
                </label>
                <label className="block text-xs text-[#C7C2B6]">
                  Published source or survey description
                  <input value={trafficSource} onChange={e => setTrafficSource(e.target.value)} placeholder="e.g. Household Travel Survey 2025" className="surface-well mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs text-[#F3EFE6] focus:outline-none focus:ring-1 focus:ring-[#D99B26]/50" />
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="text-xs text-[#C7C2B6]">
                    Survey year
                    <input type="number" min={1900} max={new Date().getFullYear() + 1} value={trafficYear} onChange={e => setTrafficYear(Number(e.target.value))} className="surface-well mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs text-[#F3EFE6] focus:outline-none focus:ring-1 focus:ring-[#D99B26]/50" />
                  </label>
                  <label className="text-xs text-[#C7C2B6]">
                    Licence (optional)
                    <input value={trafficLicense} onChange={e => setTrafficLicense(e.target.value)} placeholder="Open data / research" className="surface-well mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-xs text-[#F3EFE6] focus:outline-none focus:ring-1 focus:ring-[#D99B26]/50" />
                  </label>
                </div>
                <p className="text-[11px] text-[#8F968E]">Required columns: origin_lat, origin_lon, dest_lat, dest_lon, daily_trips (WGS84).</p>
                <a
                  download="od_matrix_template.csv"
                  href={"data:text/csv;charset=utf-8," + encodeURIComponent("origin_zone,dest_zone,origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n")}
                  className="block font-mono text-xs text-[#D99B26] hover:underline"
                >
                  Download CSV template
                </a>
                <button
                  type="button"
                  disabled={loading || !trafficFile || !trafficSource.trim()}
                  onClick={handleTrafficUpload}
                  className="w-full rounded-full bg-[#D99B26]/14 px-4 py-2 text-xs font-medium text-[#D99B26] hover:bg-[#D99B26]/22 disabled:opacity-40 transition-colors"
                >
                  Validate and install survey
                </button>
                {(!trafficFile || !trafficSource.trim()) && (
                  <p className="text-[11px] text-[#8F968E]">
                    {!trafficFile
                      ? "Select a WGS84 OD CSV file above first."
                      : "Enter a published source or survey description above to enable install."}
                  </p>
                )}
                {!trafficData?.available && (
                  <p className="text-[11px] text-[#E09F3E] pt-1">
                    Model Traffic Impact requires an installed OD CSV (it refuses synthetic commuter data).
                  </p>
                )}
                {(() => {
                  const closureCount = new Set([...selectedNodes, ...(ablation?.ablated_nodes ?? []), ...(flood?.ablated_nodes ?? [])]).size;
                  return closureCount > 0 ? (
                    <p className="text-[11px] font-mono text-[#4DC49C] pt-1">
                      Closure set ready: {closureCount.toLocaleString()} junction(s) queued.
                    </p>
                  ) : null;
                })()}
              </div>
            )}

            {tab === "scenarios" && (
              <div className="surface-glass rounded-3xl p-6 space-y-4">
                <h2 className="text-xs font-medium text-[#8F968E]">
                  Scenario &amp; strategy setup
                </h2>
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-[#8F968E]">Top-N benchmark size</span>
                    <span className="text-sm font-semibold text-[#D99B26] font-mono">{compareTopN} nodes</span>
                  </div>
                  <input
                    type="range" min={3} max={15} step={1}
                    value={compareTopN}
                    onChange={e => setCompareTopN(Number(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                  <p className="mt-2 text-xs text-[#8F968E]">
                    Compares top-{compareTopN} Betweenness chokepoints, Degree hubs, and Random failure alongside your active map scenarios.
                  </p>
                </div>

                <div className="surface-well rounded-2xl p-4 space-y-1.5 text-xs">
                  <div className="text-[11px] text-[#8F968E]">Queued custom scenarios</div>
                  <div className="font-mono text-[#C7C2B6]">· Baseline (0 closures)</div>
                  {(ablation?.ablated_nodes?.length || selectedNodes.length) > 0 && (
                    <div className="font-mono text-[#D99B26]">
                      · Selected closures ({new Set(ablation?.ablated_nodes?.length ? ablation.ablated_nodes : selectedNodes).size} junctions)
                    </div>
                  )}
                  {(flood?.ablated_nodes?.length ?? 0) > 0 && (
                    <div className="font-mono text-[#7CC2DF]">
                      · Flood at {flood?.water_depth_m ?? 0}m ({flood?.ablated_nodes.length.toLocaleString()} junctions)
                    </div>
                  )}
                  {!ablation?.ablated_nodes?.length && !selectedNodes.length && !(flood?.ablated_nodes?.length) && (
                    <p className="text-[#8F968E]">
                      No manual closures or flood active yet. Add closures on Road closures / Flood Sim or run the Top-N benchmark now.
                    </p>
                  )}
                </div>
              </div>
            )}

            {tab === "route" && (
              <div className="surface-glass rounded-3xl p-6">
                <h2 className="font-medium mb-4 text-xs text-[#8F968E]">
                  Route Endpoints
                </h2>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-[#8F968E] mb-1.5 block">Start: click the map first, or enter a junction ID</label>
                    <input
                      className="surface-well w-full rounded-2xl px-4 py-2.5 text-sm font-mono text-[#F3EFE6] focus:outline-none focus:ring-1 focus:ring-[#D99B26]/50"
                      placeholder="Choose a start"
                      aria-label="Start junction"
                      disabled={loading}
                      value={srcNode}
                      onChange={e => { setSrcNode(e.target.value); setRoute(null); }}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#8F968E] mb-1.5 block">Destination: click the map again, or enter a junction ID</label>
                    <input
                      className="surface-well w-full rounded-2xl px-4 py-2.5 text-sm font-mono text-[#F3EFE6] focus:outline-none focus:ring-1 focus:ring-[#D99B26]/50"
                      placeholder="Choose a destination"
                      aria-label="Destination junction"
                      disabled={loading}
                      value={tgtNode}
                      onChange={e => { setTgtNode(e.target.value); setFacilityName(""); setRoute(null); }}
                    />
                  </div>
                </div>
                {facilities ? (
                  <label className="mt-4 block text-xs text-[#C7C2B6]">
                    Use a mapped healthcare facility as the destination
                    <select
                      aria-label="Healthcare destination"
                      value=""
                      disabled={loading || !graphGeojson}
                      className="surface-well mt-1.5 w-full rounded-2xl px-3.5 py-2.5 text-sm text-[#F3EFE6]"
                      onChange={e => {
                        if (!e.target.value) return;
                        const site = facilities[Number(e.target.value)];
                        const id = findNearestNodeId(site.lat, site.lon, graphGeojson);
                        if (id) { setTgtNode(id); setRoute(null); setFacilityName(site.name); }
                      }}
                    >
                      <option value="">Choose a hospital or clinic</option>
                      {facilities.map((site, i) => <option key={i} value={i}>{site.name} ({site.amenity})</option>)}
                    </select>
                    {facilityName && <span className="mt-1.5 block text-[#4DC49C]">Destination near {facilityName}. Verify entrance and availability.</span>}
                  </label>
                ) : (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={loadDestinations}
                    className="mt-4 rounded-full bg-[#2E9B77]/14 px-4 py-2 text-xs font-medium text-[#4DC49C] hover:bg-[#2E9B77]/22 transition-colors"
                  >
                    Choose a hospital or clinic
                  </button>
                )}
              </div>
            )}

            {tab === "flood" && (
              <div className="surface-glass rounded-3xl p-6">
                <h2 className="text-xs font-medium text-[#8F968E] mb-4">
                  Water depth (m)
                </h2>
                {depthBounds && (
                  <input
                    aria-label="Scenario water depth in metres"
                    type="range"
                    min={depthBounds.min}
                    max={depthBounds.max}
                    step={0.5}
                    value={waterDepth ?? flood?.water_depth_m ?? 0}
                    onChange={e => { setWaterDepth(+e.target.value); setFlood(null); setRoute(null); }}
                    className="w-full"
                  />
                )}
                <p className="mt-3 font-display text-3xl font-medium text-[#F3EFE6]">
                  {waterDepth ?? flood?.water_depth_m ?? "Reading terrain..."} {depthBounds && "m"}
                </p>
                <p className="mt-3 text-xs text-[#8F968E] leading-relaxed">
                  Depth is measured from the lowest sampled terrain in this area. The model closes junctions below the resulting level surface.
                </p>
              </div>
            )}

            {tab === "route" && (
              <div className="surface-glass rounded-3xl p-6 space-y-4">
                <h2 className="text-xs font-medium text-[#8F968E]">
                  Candidate meeting points
                </h2>
                <p className="text-xs text-[#8F968E]">
                  Group surviving junctions by location in the largest connected component. Candidates require a site and capacity check.
                </p>

                <div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-[#8F968E]">Number of Camps</span>
                    <span className="text-sm font-bold text-[#D99B26] font-mono">{numCamps}</span>
                  </div>
                  <input
                    type="range" min={1} max={10} step={1}
                    value={numCamps}
                    onChange={(e) => { setNumCamps(Number(e.target.value)); setRelief(null); }}
                    className="w-full cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-[#636B63] mt-1">
                    <span>1</span><span>5</span><span>10</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleRelief()}
                  className="rounded-full bg-[#F3EFE6]/[0.07] px-4 py-2 text-xs text-[#F3EFE6] hover:bg-[#F3EFE6]/[0.12] transition-colors"
                >
                  Find meeting points
                </button>

                {relief?.camps && relief.camps.length > 0 && (
                  <div>
                    <div className="text-[11px] text-[#8F968E] mb-2">Catchment Zone Legend</div>
                    <div className="flex flex-wrap gap-2.5">
                      {["#2E9B77","#D99B26","#D9534F","#5EA8C8","#8C7A5B","#4E8A78","#B87E28","#9E5649","#52796F","#A38B59"].slice(0, relief.camps.length).map((color, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
                          <span className="font-mono text-[10px] text-[#C7C2B6]">Camp {i + 1}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(ablation || flood) && (
                  <div className="px-4 py-2.5 bg-[#D99B26]/12 rounded-2xl text-xs text-[#E09F3E] font-mono">
                    Active scenario: {new Set([...(ablation?.ablated_nodes ?? []), ...(flood?.ablated_nodes ?? [])]).size.toLocaleString()} nodes closed or flooded.
                  </div>
                )}
              </div>
            )}

            {tab !== "flood" && (
              <button
                type="button"
                onClick={() => {
                  if (tab === "ablate") return handleAblate();
                  if (tab === "route") return handleRoute();
                  if (tab === "traffic") return handleTrafficImpact();
                  return handleScenarios();
                }}
                disabled={loading || !graphGeojson || (tab === "route" && (!srcNode || !tgtNode || srcNode === tgtNode))}
                className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-[#D99B26] text-[#0F1110] font-semibold text-sm rounded-full hover:bg-[#E5AC3B] transition-all disabled:opacity-45 shadow-[0_8px_24px_-6px_rgba(217,155,38,0.5)]"
              >
                {loading && <span className="w-4 h-4 border-2 border-[#0F1110]/30 border-t-[#0F1110] rounded-full animate-spin" />}
                {loading ? "Running..." : TAB_ACTIONS[tab]}
              </button>
            )}

            {unavailable && <DataUnavailablePanel error={unavailable} />}

            {error && !unavailable && (
              <div className="surface-glass bg-[#D9534F]/12 rounded-3xl p-4 text-[#F28B88] text-xs">
                {error}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 space-y-4">
            <SimulateResults
              tab={tab}
              ablation={ablation}
              cascade={cascade}
              route={route}
              graphGeojson={graphGeojson}
              graphError={graphError}
              onRetryGraph={() => setGraphAttempt(value => value + 1)}
              srcNode={srcNode}
              tgtNode={tgtNode}
              selectedNodes={selectedNodes}
              onMapClick={handleMapClick}
              scenarios={scenarios}
              ablateCompare={ablateCompare}
              trafficImpact={trafficImpact}
              flood={flood}
              relief={relief}
              isSyncing={isSyncing}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

const RoadMap = dynamic(() => import("@/components/RoadMap"), { ssr: false });

function SimulateResults({ tab, ablation, cascade, route, graphGeojson, graphError, onRetryGraph, srcNode, tgtNode, selectedNodes, onMapClick, scenarios, ablateCompare, flood, relief, trafficImpact, isSyncing }: any) {
  const [activeRoute, setActiveRoute] = useState<string>("optimal");

  return (
    <div className="space-y-4">
      <div className={`h-[410px] w-full rounded-3xl overflow-hidden relative bg-[#0B0D0C] shadow-[0_18px_48px_-14px_rgba(0,0,0,0.6)] ${tab === "scenarios" ? "hidden" : ""}`}>
        {graphGeojson ? (
          <RoadMap
            centrality={null}
            hospitals={null}
            equity={null}
            activeLayer="simulate"
            graphGeojson={graphGeojson}
            routeResult={route}
            srcNodeId={srcNode}
            tgtNodeId={tgtNode}
            selectedNodes={selectedNodes}
            onMapClick={onMapClick}
            floodNodes={flood?.ablated_nodes}
            reliefCamps={relief?.camps}
            reliefCatchment={relief?.catchment_mapping}
            cascadeSteps={tab === "ablate" ? cascade?.cascade_steps : undefined}
            activeRoute={activeRoute}
          />
        ) : graphError ? (
          <div role="alert" className="h-full flex flex-col items-center justify-center gap-4 p-8 text-center">
            <p className="text-sm text-[#F28B88]">{graphError}</p>
            <button type="button" onClick={onRetryGraph} className="rounded-full bg-[#D99B26] text-[#0F1110] px-5 py-2 text-sm font-semibold">Retry loading map</button>
          </div>
        ) : (
          <div className="w-full h-full p-6 flex flex-col justify-between animate-pulse bg-[#0F1110]">
            <div className="h-4 w-36 bg-[#1E2320] rounded-full" />
            <div className="h-2.5 w-52 mx-auto bg-[#1E2320] rounded-full" />
            <div className="h-4 w-44 bg-[#1E2320] rounded-full" />
          </div>
        )}
        {graphGeojson && <div className="surface-glass absolute bottom-3 left-3 z-[1000] px-4 py-1.5 rounded-full text-xs text-[#F3EFE6] pointer-events-none">
          {tab === "route"
            ? "Click map to set Start / Destination."
            : tab === "flood" ? "Blue markers indicate exposed junctions." : "Click a junction to add a closure."}
        </div>}
      </div>

      {tab === "ablate" && ablation && <AblationResults result={ablation} />}
      {tab === "ablate" && cascade && <CascadeResults result={cascade} />}
      {tab === "route" && route && <RouteResults result={route} activeRoute={activeRoute} setActiveRoute={setActiveRoute} />}
      {tab === "scenarios" && (scenarios || ablateCompare) && (
        <ScenariosResults scenarios={scenarios} ablateCompare={ablateCompare} />
      )}
      {tab === "flood" && flood && (
        <div className="surface-glass rounded-3xl p-6 relative" style={{ backgroundImage: "radial-gradient(circle at 90% 10%, rgba(94,168,200,0.12), transparent 55%)" }}>
          {isSyncing && (
            <span className="absolute top-5 right-5 font-mono text-[10px] text-[#7CC2DF]">Updating...</span>
          )}
          <h3 className="font-display font-medium text-xl text-[#7CC2DF] mb-2">Flood Exposure Active</h3>
          <p className="text-sm text-[#C7C2B6]">
            Water depth: <span className="text-[#F3EFE6] font-mono">{flood.water_depth_m}m</span> above lowest sampled terrain.{" "}
            <span className="text-[#F28B88] font-mono font-semibold">{flood.ablated_nodes.length}</span> junctions closed.
          </p>
          <p className="mt-2 text-sm text-[#F3EFE6]">
            {flood.impact_metrics.sampled_junctions.toLocaleString()} junctions sampled · {flood.elevation_unknown_count} unknown · {flood.impact_metrics.affected_segments.toLocaleString()} incident segments removed.
          </p>
          <p className="mt-1.5 text-xs text-[#8F968E]">
            Max modeled depth at a sampled junction: {flood.impact_metrics.max_depth_m} m. Level surface omits drainage and bridge decks.
          </p>
          <ProvenanceBadge provenance={flood.data_provenance} />
        </div>
      )}
      {tab === "route" && relief && (
        <div className="surface-glass rounded-3xl p-5 space-y-1 text-xs">
          <h3 className="font-medium text-[#8F968E] mb-2">Meeting-point catchments</h3>
          {relief.camps.map((camp: { id: string; node_count: number }, i: number) => (
            <p key={camp.id} className="font-mono text-[#F3EFE6]">
              Site {i + 1} · {camp.node_count.toLocaleString()} junctions
            </p>
          ))}
        </div>
      )}
      {tab === "traffic" && trafficImpact && <TrafficImpactResults data={trafficImpact} />}
      {!ablation && !cascade && !route && !scenarios && !ablateCompare && !flood && !relief && !trafficImpact && (
        <div className="surface-well rounded-3xl p-8 text-center">
          <p className="text-[#8F968E] text-sm">
            {tab === "traffic"
              ? "Install an OD survey CSV on the left, optionally pick closed junctions on the map, and click Model Traffic Impact."
              : tab === "scenarios"
              ? "Click Compare Scenarios to benchmark Top-N disruption strategies alongside any active road closures or flood exposure."
              : tab === "flood"
              ? "Adjust the water-depth slider on the left to compute terrain flood exposure."
              : tab === "ablate"
              ? "Click junctions on the map (or enter node IDs), then click Simulate closures."
              : "Click two junctions on the map to set a start and destination, then click Compute Route."}
          </p>
        </div>
      )}
    </div>
  );
}

function AblationResults({ result }: { result: AblationResponse & { data_provenance?: any } }) {
  return (
    <section className="surface-glass rounded-3xl p-6 space-y-2 text-sm">
      <h3 className="font-medium text-[#F3EFE6]">Network after selected closures</h3>
      <p className="text-[#C7C2B6]">
        {result.ablated_nodes.length} junctions closed. Connected groups changed from {result.baseline_metrics.num_components} to {result.perturbed_metrics.num_components}.
      </p>
      <p className="text-xs font-mono text-[#8F968E]">
        {result.perturbed_metrics.largest_component_size.toLocaleString()} junctions remain in the largest connected group.
      </p>
      <ProvenanceBadge provenance={result.data_provenance} />
    </section>
  );
}

function CascadeResults({ result }: { result: { cascade_steps: CascadeStep[] } }) {
  return (
    <details className="surface-glass rounded-3xl p-6 text-sm">
      <summary className="cursor-pointer font-mono text-xs text-[#D99B26]">
        Modeled cascade · {result.cascade_steps.length} iterations
      </summary>
      <p className="my-2 text-xs text-[#8F968E]">This stress rule simulates additional closures. It has no observed failure probabilities.</p>
      <div className="space-y-1 font-mono text-xs text-[#C7C2B6]">
        {result.cascade_steps.map(s => (
          <p key={s.iteration}>Iteration {s.iteration} · {s.ablated.length} closures · {s.component_count} connected groups</p>
        ))}
      </div>
    </details>
  );
}

function RouteResults({ result, activeRoute, setActiveRoute }: { result: any; activeRoute: string; setActiveRoute: (s: string) => void }) {
  return (
    <section className="surface-glass rounded-3xl p-6 space-y-4">
      <h3 className="font-display font-medium text-xl text-[#F3EFE6]">Journey comparison</h3>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <RouteCard title="Baseline" route={result.baseline} color="#4DC49C" />
        {result.rerouted && <RouteCard title="With closures" route={result.rerouted} color="#D99B26" />}
      </div>
      {result.rerouted?.reachable && result.delta_time_s != null && (
        <p className="font-mono text-xs text-[#C7C2B6]">
          Estimated change in travel time: {result.delta_time_s.toLocaleString()} seconds.
        </p>
      )}
      {result.rerouted && !result.rerouted.reachable && (
        <p role="status" className="text-xs font-mono text-[#E09F3E]">
          No path connects these endpoints under the selected closures.
        </p>
      )}
      {result.rerouted?.alternatives?.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-[#C7C2B6]">
          <span>Map route</span>
          <select className="surface-well rounded-full px-3.5 py-1.5 text-xs" value={activeRoute} onChange={e => setActiveRoute(e.target.value)}>
            <option value="optimal">Fastest modeled route</option>
            {result.rerouted.alternatives.map((_: unknown, i: number) => (
              <option key={i} value={`alt${i + 1}`}>Alternative {i + 1}</option>
            ))}
          </select>
        </label>
      )}
      <ProvenanceBadge provenance={result.data_provenance} />
    </section>
  );
}

function RouteCard({ title, route, color }: { title: string; route: any; color: string }) {
  return (
    <div className="surface-well rounded-2xl p-4">
      <h3 className="text-xs font-medium mb-3" style={{ color }}>{title}</h3>
      {route.reachable ? (
        <div className="space-y-1.5 text-xs">
          <div><span className="text-[#8F968E]">Distance: </span><span className="font-mono text-[#F3EFE6]">{formatDistance(route.distance_m)}</span></div>
          <div><span className="text-[#8F968E]">Est. time: </span><span className="font-mono text-[#F3EFE6]">{formatDuration(route.travel_time_s)}</span></div>
          <div><span className="text-[#8F968E]">Nodes: </span><span className="font-mono text-[#F3EFE6]">{route.path_nodes.length}</span></div>
        </div>
      ) : (
        <div className="text-[#F28B88] text-xs">{route.reason ?? "No path found"}</div>
      )}
    </div>
  );
}

function ScenariosResults({
  scenarios,
  ablateCompare,
}: {
  scenarios: MultiScenarioResponse | null;
  ablateCompare: AblateCompareResponse | null;
}) {
  const rows = scenarios?.scenarios ?? [];
  const csv = [
    ["Scenario", "Junctions closed", "Original network in largest group", "Components", "RI", "Mean travel time (s)"],
    ...rows.map(r => [r.name, r.ablated_count, r.lcc_fraction, r.components ?? "", r.ri, r.avg_path_length]),
  ];
  const winnerLabel = ablateCompare?.strategies.find(s => s.winner_label)?.winner_label;

  return (
    <div className="space-y-5">
      {ablateCompare && (
        <section className="surface-glass rounded-3xl p-6 space-y-4 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display font-medium text-xl text-[#F3EFE6]">
              Strategy Benchmark (Top {ablateCompare.top_n} Nodes)
            </h3>
            {ablateCompare.baseline_avg_path != null && (
              <span className="font-mono text-xs text-[#8F968E]">
                Baseline mean trip: {formatDuration(ablateCompare.baseline_avg_path)}
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#F3EFE6]/[0.06] text-[11px] text-[#8F968E]">
                  <th className="py-2 pr-3 font-medium">Strategy</th>
                  <th className="py-2 px-3 font-medium">Removed</th>
                  <th className="py-2 px-3 font-medium">Resilience Index</th>
                  <th className="py-2 px-3 font-medium">Mean Trip</th>
                  <th className="py-2 pl-3 font-medium">Groups</th>
                </tr>
              </thead>
              <tbody>
                {ablateCompare.strategies.map((s) => (
                  <tr key={s.strategy} className="border-b border-[#F3EFE6]/[0.04]">
                    <td className="py-2.5 pr-3 font-medium text-[#F3EFE6]">{s.strategy}</td>
                    <td className="py-2.5 px-3 font-mono text-[#C7C2B6]">{s.nodes_removed}</td>
                    <td className="py-2.5 px-3 font-mono text-[#D99B26]">
                      {s.resilience_index != null ? s.resilience_index.toFixed(4) : "N/A"}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#C7C2B6]">
                      {s.avg_path_length != null ? formatDuration(s.avg_path_length) : "N/A"}
                    </td>
                    <td className="py-2.5 pl-3 font-mono text-[#C7C2B6]">{s.components}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {winnerLabel && (
            <p className="rounded-2xl bg-[#D99B26]/12 px-4 py-2.5 font-mono text-xs text-[#E09F3E]">
              {winnerLabel}
            </p>
          )}
          <ProvenanceBadge provenance={ablateCompare.data_provenance} />
        </section>
      )}

      {rows.length > 0 && (
        <section className="surface-glass rounded-3xl p-6 space-y-4 text-sm">
          <h3 className="font-display font-medium text-xl text-[#F3EFE6]">Custom Map Scenarios</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#F3EFE6]/[0.06] text-[11px] text-[#8F968E]">
                  <th className="py-2 pr-3 font-medium">Scenario</th>
                  <th className="py-2 px-3 font-medium">Closures</th>
                  <th className="py-2 px-3 font-medium">LCC Share</th>
                  <th className="py-2 px-3 font-medium">Groups</th>
                  <th className="py-2 px-3 font-medium">RI</th>
                  <th className="py-2 pl-3 font-medium">Mean Trip</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name} className="border-b border-[#F3EFE6]/[0.04]">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[#F3EFE6]">{row.name}</div>
                      <div className="text-[11px] text-[#8F968E]">{row.description}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#C7C2B6]">{row.ablated_count.toLocaleString()}</td>
                    <td className="py-2.5 px-3 font-mono text-[#4DC49C]">{(row.lcc_fraction * 100).toFixed(1)}%</td>
                    <td className="py-2.5 px-3 font-mono text-[#C7C2B6]">{row.components ?? "N/A"}</td>
                    <td className="py-2.5 px-3 font-mono text-[#D99B26]">
                      {row.ri != null ? row.ri.toFixed(4) : "N/A"}
                    </td>
                    <td className="py-2.5 pl-3 font-mono text-[#C7C2B6]">
                      {row.avg_path_length != null ? formatDuration(row.avg_path_length) : "N/A"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <a
              download="scenarios.csv"
              className="inline-block font-mono text-xs text-[#D99B26] hover:underline"
              href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv.map(row => row.join(",")).join("\n"))}
            >
              Download comparison CSV
            </a>
          </div>
          <ProvenanceBadge provenance={scenarios?.data_provenance} />
        </section>
      )}
    </div>
  );
}

const TABS = [
  { id: "ablate",    label: "Road closures" },
  { id: "route",     label: "Emergency Route" },
  { id: "flood",     label: "Flood Sim" },
  { id: "traffic",   label: "Traffic Modeler" },
  { id: "scenarios", label: "Compare Scenarios" },
];

const TAB_ACTIONS: Record<Tab, string> = {
  ablate:    "Simulate closures",
  route:     "Compute Route",
  scenarios: "Compare Scenarios",
  flood:     "Simulate Flood",
  traffic:   "Model Traffic Impact",
};

function TrafficImpactResults({ data }: { data: TrafficImpactResponse }) {
  return (
    <section className="surface-glass rounded-3xl p-6 space-y-2 text-sm">
      <h3 className="font-semibold text-[#F3EFE6]">Daily trips in the supplied OD survey</h3>
      <p className="text-[#C7C2B6]">
        {data.delayed_daily_trips.toLocaleString()} trips delayed · {data.severed_daily_trips.toLocaleString()} trips lose their route.
      </p>
      <p className="font-mono text-xs text-[#D99B26]">
        {data.total_commuter_hours_lost.toLocaleString()} added hours across trips that remain reachable.
      </p>
      <p className="text-xs text-[#8F968E]">
        {data.total_daily_trips.toLocaleString()} total trips · {data.outside_daily_trips.toLocaleString()} outside network extent · {data.baseline_unreachable_daily_trips.toLocaleString()} already unreachable.
      </p>
      <ProvenanceBadge provenance={data.data_provenance} />
    </section>
  );
}
