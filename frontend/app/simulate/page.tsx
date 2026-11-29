"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import dynamic from "next/dynamic";
import { Zap, RotateCcw, Navigation, Waves, Car, LayoutGrid } from "lucide-react";
import {
  ablateNodes, runCascade, computeRoute, runScenarios, simulateFlood, getReliefCamps,
  getTrafficImpact, getTrafficDataStatus, uploadTrafficData, getGraphGeoJSON,
  getHospitalAccessibility, DataUnavailableError,
} from "@/lib/api";
import type { AblationResponse, CascadeStep, MultiScenarioResponse, TrafficDataStatus, TrafficImpactResponse } from "@/lib/api";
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
    getGraphGeoJSON().then(setGraphGeojson).catch(e => setError(e.message));
  }, []);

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
      setAblation(ablateRes); setRoute(null); setRelief(null); setScenarios(null);
      setSelectedNodes(ablateRes.ablated_nodes);
      const seeds = ablateRes.ablated_nodes;
      const cascadeRes = await runCascade(seeds, cascadeDepth, 0.7);
      setCascade(cascadeRes);
    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    }
    finally { setLoading(false); }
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
    }
    finally { setLoading(false); }
  };

  const handleScenarios = async () => {
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const predefinedScenarios = [
        { name: "Baseline", description: "All mapped junctions available", ablated_node_ids: [] as string[] }
      ];
      // Compare the same closures used by the route planner.
      const customAblated = [
        ...(ablation?.ablated_nodes || []),

        ...(flood?.ablated_nodes || [])
      ].filter(Boolean);

      if (customAblated.length > 0) {
        predefinedScenarios.push({
          name: "Active Custom Disaster",
          description: "Your current map state (Ablation/Flood)",
          ablated_node_ids: Array.from(new Set(customAblated))
        });
      }
      const res = await runScenarios(predefinedScenarios);
      setScenarios(res);

    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    }
    finally { setLoading(false); }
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
    }
    finally { setLoading(false); }
  };

  const handleTrafficImpact = async () => {
    setLoading(true); setError(null); setUnavailable(null);
    try {
      const nodes = Array.from(new Set([...selectedNodes, ...(ablation?.ablated_nodes ?? []), ...(flood?.ablated_nodes ?? [])]));
      setTrafficImpact(await getTrafficImpact(nodes));
    } catch (e: any) {
      if (e instanceof DataUnavailableError) { setUnavailable(e); setError(null); }
      else { setError(e.message); setUnavailable(null); }
    }
    finally { setLoading(false); }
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
    } finally {
      setLoading(false);
    }
  };

  const reset = () => { setFacilityName(""); setWaterDepth(undefined); setDepthBounds(null); setTab("route"); setAblation(null); setCascade(null); setRoute(null); setScenarios(null); setFlood(null); setRelief(null); setTrafficImpact(null); setError(null); setSelectedNodes([]); setSrcNode(""); setTgtNode(""); };

  const handleMapClick = (nodeId: string) => {
    if (loading) return;
    setRoute(null);
    if (["ablate", "traffic"].includes(tab)) {
      setSelectedNodes(prev => prev.includes(nodeId) ? prev.filter(n => n !== nodeId) : [...prev, nodeId]);
    } else if (tab === "route") {
      if (!srcNode) setSrcNode(nodeId);
      else if (!tgtNode && nodeId !== srcNode) setTgtNode(nodeId);
      else { setFacilityName(""); setSrcNode(nodeId); setTgtNode(""); } // Reset and start over
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F1A] p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-lg bg-[#FFB400]/10 flex items-center justify-center">
              <Zap className="w-4 h-4 text-[#FFB400]" />
            </div>
            <h1 className="font-display text-2xl font-bold">Road closure planner</h1>
          </div>
          <p className="text-[#6B7280] text-sm">
            Compare the same journey before and after a disruption.
          </p>
        </div>

        <div className="mb-6 rounded-xl border border-white/10 bg-[#111827] p-4 text-sm text-gray-300 space-y-2">
          <p>Click two roads to choose a start and destination, then calculate the baseline trip. To test a detour, close a junction on the Road closures tab or apply a terrain level on the Flood tab. Return to routing and compare the same trip.</p>
          <p className="text-slate-400">A junction is a mapped intersection or endpoint. Closing one removes its incident roads. Travel times use assumed speeds on an undirected network.</p>
        </div>
        {/* Tabs */}
        <div className="flex flex-wrap gap-1 bg-[#111827] p-1 rounded-xl border border-white/8 mb-6 w-fit">
          {TABS.map(t => (
            <button key={t.id} disabled={loading || (tab === "flood" && isSyncing)} onClick={() => { setTab(t.id as Tab); setError(null); setUnavailable(null); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${
                tab === t.id ? "bg-[#00E5B4]/10 text-[#00E5B4] font-medium" : "text-[#6B7280] hover:text-white"
              }`}>
              <t.icon className="w-4 h-4" /> {t.label}
            </button>
          ))}
          <button disabled={loading} onClick={() => { reset(); setUnavailable(null); }} className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm text-[#6B7280] hover:text-white ml-2">
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Control Panel */}
          <div className="lg:col-span-1 space-y-4">
            {(tab === "ablate" || tab === "traffic") && (
              <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
                <h2 className="font-display font-semibold mb-4 text-sm uppercase tracking-widest text-[#6B7280]">
                Junctions to close
              </h2>

              {/* Cascade Depth Slider */}
              {tab === "ablate" && <div className="mb-4">
                <label className="text-xs text-[#6B7280] mb-2 block">Max Cascade Iterations (Depth)</label>
                <div className="flex items-center gap-3">
                  <input
                    type="range" min={1} max={10} value={cascadeDepth}
                    onChange={e => setCascadeDepth(+e.target.value)}
                    className="flex-1 accent-[#00E5B4]"
                  />
                  <span className="font-mono text-white w-6 text-center">{cascadeDepth}</span>
                </div>
              </div>}

              {/* Manual node IDs */}
              <div className="mb-4">
                <label className="text-xs text-[#6B7280] mb-2 block">Or enter node IDs manually (comma-separated)</label>
                <textarea
                  className="w-full bg-[#0B0F1A] border border-white/8 rounded-lg p-3 text-xs font-mono text-white resize-none h-20 focus:outline-none focus:border-[#00E5B4]/40"
                  placeholder="Click a junction on the map"
                  value={selectedNodes.join(", ")}
                  onChange={e => setSelectedNodes(e.target.value.split(",").map(s => s.trim()).filter(Boolean))}
                />
              </div>

            </div>
            )}

            {tab === "traffic" && (
              <div className="bg-[#111827] border border-white/8 rounded-xl p-5 space-y-3">
                <h2 className="font-display font-semibold text-sm uppercase tracking-widest text-[#6B7280]">OD survey data</h2>
                {trafficData?.available ? (
                  <div className="rounded-lg border border-[#00E5B4]/25 bg-[#00E5B4]/5 p-3 text-xs space-y-1">
                    <p className="font-semibold text-[#00E5B4]">Validated survey installed</p>
                    <p>{trafficData.total_daily_trips?.toLocaleString()} daily trips across {trafficData.positive_od_pairs?.toLocaleString()} positive OD pairs.</p>
                    <p className="text-slate-400">{trafficData.source ?? "Source metadata missing"}{trafficData.survey_year ? ` · ${trafficData.survey_year}` : ""}</p>
                    {trafficData.checksum_matches_metadata === false && <p className="text-[#FFB400]">The CSV checksum no longer matches its import metadata.</p>}
                  </div>
                ) : (
                  <p className="text-xs text-slate-300">Import a measured household-travel or transport-study OD matrix. The model will not generate substitute commuter demand.</p>
                )}

                <label className="block text-xs text-slate-300">CSV file
                  <input type="file" accept=".csv,text/csv" disabled={loading} onChange={e => setTrafficFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs text-slate-400" />
                </label>
                <label className="block text-xs text-slate-300">Published source or survey description
                  <input value={trafficSource} onChange={e => setTrafficSource(e.target.value)} placeholder="e.g. Household Travel Survey 2025" className="mt-1 w-full rounded bg-[#0B0F1A] border border-white/10 px-3 py-2 text-xs" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-300">Survey year
                    <input type="number" min={1900} max={new Date().getFullYear() + 1} value={trafficYear} onChange={e => setTrafficYear(Number(e.target.value))} className="mt-1 w-full rounded bg-[#0B0F1A] border border-white/10 px-3 py-2 text-xs" />
                  </label>
                  <label className="text-xs text-slate-300">Licence (optional)
                    <input value={trafficLicense} onChange={e => setTrafficLicense(e.target.value)} placeholder="Open data / research" className="mt-1 w-full rounded bg-[#0B0F1A] border border-white/10 px-3 py-2 text-xs" />
                  </label>
                </div>
                <p className="text-[10px] text-slate-500">Required columns: origin_lat, origin_lon, dest_lat, dest_lon, daily_trips. Coordinates use WGS84 decimal degrees.</p>
                <a
                  download="od_matrix_template.csv"
                  href={"data:text/csv;charset=utf-8," + encodeURIComponent("origin_zone,dest_zone,origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n")}
                  className="block text-xs text-teal-300 hover:underline"
                >Download CSV template</a>
                <button type="button" disabled={loading || !trafficFile || !trafficSource.trim()} onClick={handleTrafficUpload} className="w-full rounded border border-[#00E5B4]/40 px-3 py-2 text-xs text-[#00E5B4] disabled:opacity-40">Validate and install survey</button>
              </div>
            )}

            {/* Route inputs (only on route tab) */}
            {tab === "route" && (
              <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
                <h2 className="font-display font-semibold mb-4 text-sm uppercase tracking-widest text-[#6B7280]">Route Endpoints</h2>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-[#6B7280] mb-1 block">Start — click the map first, or enter a junction ID</label>
                    <input className="w-full bg-[#0B0F1A] border border-white/8 rounded-lg px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-[#00E5B4]/40"
                      placeholder="Choose a start" aria-label="Start junction" disabled={loading} value={srcNode} onChange={e => { setSrcNode(e.target.value); setRoute(null); }} />
                  </div>
                  <div>
                    <label className="text-xs text-[#6B7280] mb-1 block">Destination — click the map again, or enter a junction ID</label>
                    <input className="w-full bg-[#0B0F1A] border border-white/8 rounded-lg px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-[#00E5B4]/40"
                      placeholder="Choose a destination" aria-label="Destination junction" disabled={loading} value={tgtNode} onChange={e => { setTgtNode(e.target.value); setFacilityName(""); setRoute(null); }} />
                  </div>
                </div>
                {facilities ? <label className="mt-4 block text-xs text-slate-300">Use a mapped healthcare facility as the destination
                  <select aria-label="Healthcare destination" value="" disabled={loading || !graphGeojson} className="mt-1 w-full rounded bg-slate-950 p-2 text-sm" onChange={e => {
                    if (!e.target.value) return;
                    const site = facilities[Number(e.target.value)];
                    const id = findNearestNodeId(site.lat, site.lon, graphGeojson);
                    if (id) { setTgtNode(id); setRoute(null); setFacilityName(site.name); }
                  }}>
                    <option value="">Choose a hospital or clinic</option>
                    {facilities.map((site, i) => <option key={i} value={i}>{site.name} ({site.amenity})</option>)}
                  </select>
                  {facilityName && <span className="mt-1 block">Destination near {facilityName}. Verify the entrance and service availability.</span>}
                </label> : <button disabled={loading} onClick={loadDestinations} className="mt-4 rounded border border-teal-300/50 px-3 py-2 text-sm text-teal-200">Choose a hospital or clinic</button>}
              </div>
            )}

            {tab === "flood" && (
              <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display font-semibold text-sm uppercase tracking-widest text-[#6B7280]">Water depth (m)</h2>
                </div>
                {depthBounds && <input aria-label="Scenario water depth in metres" type="range" min={depthBounds.min} max={depthBounds.max} step={0.5} value={waterDepth ?? flood?.water_depth_m ?? 0} onChange={e => { setWaterDepth(+e.target.value); setFlood(null); setRoute(null); }} className="w-full accent-[#00E5B4]" />}
                <p className="mt-2 text-white">{waterDepth ?? flood?.water_depth_m ?? "Reading terrain…"} {depthBounds && "m"}</p>
                <p className="mt-3 text-xs text-slate-300">Depth is measured from the lowest sampled terrain in this area. The model closes junctions below the resulting level surface.</p>
              </div>
            )}

            {tab === "route" && (
              <div className="bg-[#111827] border border-white/8 rounded-xl p-5 space-y-4">
                <h2 className="font-display font-semibold mb-1 text-sm uppercase tracking-widest text-[#6B7280]">Candidate meeting points</h2>
                <p className="text-xs text-[#6B7280]">Group surviving junctions by location in the largest connected component. These candidates require a site and capacity check.</p>

                {/* Camp Count Slider */}
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-[#9CA3AF] uppercase tracking-wider">Number of Camps</span>
                    <span className="text-sm font-bold text-[#00E5B4] font-mono">{numCamps}</span>
                  </div>
                  <input
                    type="range" min={1} max={10} step={1}
                    value={numCamps}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setNumCamps(val);
                      setRelief(null);
                    }}
                    className="w-full h-2 rounded-full appearance-none cursor-pointer"
                    style={{ accentColor: "#00E5B4" }}
                  />
                  <div className="flex justify-between text-[10px] text-[#4B5563] mt-1">
                    <span>1</span><span>5</span><span>10</span>
                  </div>
                </div>

                <button disabled={loading} onClick={() => handleRelief()} className="rounded border border-white/20 px-3 py-2 text-sm">Find meeting points</button>
                {/* Catchment Legend */}
                {relief?.camps && relief.camps.length > 0 && (
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-[#6B7280] mb-2">Catchment Zone Legend</div>
                    <div className="flex flex-wrap gap-2">
                      {["#00E5B4","#FFB400","#FF2D6B","#A855F7","#3B82F6","#F97316","#10B981","#EC4899","#14B8A6","#F59E0B"].slice(0, relief.camps.length).map((color, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: color }} />
                          <span className="text-[10px] text-[#D1D5DB]">Camp {i + 1}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(ablation || flood) && (
                  <div className="px-3 py-2 bg-[#FFB400]/10 border border-[#FFB400]/20 rounded-lg text-xs text-[#FFB400]">
                    Active scenario: {new Set([...(ablation?.ablated_nodes ?? []), ...(flood?.ablated_nodes ?? [])]).size.toLocaleString()} total nodes broken or flooded.
                  </div>
                )}
              </div>
            )}

            {/* Run button */}
            {tab !== "flood" && (
              <button
                onClick={() => {
                  if (tab === "ablate") return handleAblate();
                  if (tab === "route") return handleRoute();
                  if (tab === "traffic") return handleTrafficImpact();
                  return handleScenarios();
                }}
                disabled={loading || !graphGeojson || (tab === "route" && (!srcNode || !tgtNode || srcNode === tgtNode)) || (tab === "traffic" && !trafficData?.available)}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-[#00E5B4] text-[#0B0F1A] font-display font-bold rounded-xl hover:bg-[#00B38A] transition-colors disabled:opacity-50"
              >
                {loading ? <span className="w-4 h-4 border-2 border-[#0B0F1A]/30 border-t-[#0B0F1A] rounded-full animate-spin" />
                  : <Zap className="w-4 h-4" />}
                {loading ? "Running…" : TAB_ACTIONS[tab]}
              </button>
            )}

            {unavailable && <DataUnavailablePanel error={unavailable} />}

            {error && !unavailable && (
              <div className="bg-[#FF4444]/10 border border-[#FF4444]/20 rounded-xl p-4 text-[#FF4444] text-xs">{error}</div>
            )}
          </div>

          {/* Results Panel */}
          <div className="lg:col-span-2 space-y-4">
            <SimulateResults
              tab={tab}
              ablation={ablation}
              cascade={cascade}
              route={route}
              graphGeojson={graphGeojson}
              srcNode={srcNode}
              tgtNode={tgtNode}
              selectedNodes={selectedNodes}
              onMapClick={handleMapClick}
              scenarios={scenarios}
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

// Result components

const RoadMap = dynamic(() => import("@/components/RoadMap"), { ssr: false });

function SimulateResults({ tab, ablation, cascade, route, graphGeojson, srcNode, tgtNode, selectedNodes, onMapClick, scenarios, flood, relief, trafficImpact, isSyncing }: any) {
  const [activeRoute, setActiveRoute] = useState<string>("optimal");

  return (
    <div className="space-y-4">
      {/* Interactive Map view always available in simulation to select nodes */}
      <div className={`h-[400px] w-full rounded-xl overflow-hidden border border-white/8 relative bg-[#111827] ${tab === 'scenarios' ? 'hidden' : ''}`}>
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
            cascadeSteps={tab === 'ablate' ? cascade?.cascade_steps : undefined}
            activeRoute={activeRoute}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[#6B7280] text-sm flex-col gap-2">
            <div className="w-6 h-6 border-2 border-[#00E5B4]/30 border-t-[#00E5B4] rounded-full animate-spin" />
            Loading Map Data...
          </div>
        )}
        <div className="absolute bottom-4 left-4 z-[1000] bg-[#111827]/90 px-3 py-2 rounded shadow text-xs text-white pointer-events-none">
          {tab === "route" 
            ? "Click map to set Source/Target." 
            : tab === "flood" ? "Blue marks show exposed junctions." : "Click a junction to select a closure."}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {tab === "ablate" && ablation && (
          <motion.div key="ablation" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <AblationResults result={ablation} />
          </motion.div>
        )}
        {tab === "ablate" && cascade && (
          <motion.div key="cascade" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <CascadeResults result={cascade} />
          </motion.div>
        )}
        {tab === "route" && route && (
          <motion.div key="route" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <RouteResults result={route} activeRoute={activeRoute} setActiveRoute={setActiveRoute} />
          </motion.div>
        )}
        {tab === "scenarios" && scenarios && (
          <motion.div key="scenarios" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <ScenariosResults scenarios={scenarios} />
          </motion.div>
        )}
        {tab === "flood" && flood && (
          <motion.div key="flood" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <div className="bg-[#111827] border border-[#0099FF]/30 rounded-xl p-6 relative">
              {isSyncing && (
                <div className="absolute top-4 right-4">
                  <span className="flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0099FF] opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-[#0099FF]"></span>
                  </span>
                </div>
              )}
              <h3 className="font-display font-semibold text-lg text-[#0099FF] flex items-center gap-2 mb-2"><Waves className="w-5 h-5"/> Flood Simulation Active</h3>
              <p className="text-sm text-[#6B7280]">Water depth: <span className="text-white font-mono">{flood.water_depth_m}m</span> above the lowest sampled terrain. <span className="text-[#FF4444] font-bold">{flood.ablated_nodes.length}</span> nodes flooded.</p>
              
              <p className="mt-3 text-sm text-slate-200">{flood.impact_metrics.sampled_junctions.toLocaleString()} junctions sampled · {flood.elevation_unknown_count} unknown · {flood.impact_metrics.affected_segments.toLocaleString()} incident road segments removed.</p>
              <p className="mt-2 text-xs text-slate-400">Largest modeled depth at a sampled junction {flood.impact_metrics.max_depth_m} m. A level surface omits drainage and bridge decks.</p>
              <ProvenanceBadge provenance={flood.data_provenance} />
            </div>
          </motion.div>
        )}
        {tab === "route" && relief && <div className="rounded-xl bg-[#111827] p-4">
          <h3>Meeting-point catchments</h3>
          {relief.camps.map((camp: { id: string; node_count: number }, i: number) => <p key={camp.id}>Site {i + 1} · {camp.node_count.toLocaleString()} junctions</p>)}
        </div>}

        {tab === "traffic" && trafficImpact && (
          <motion.div key="traffic" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <TrafficImpactResults data={trafficImpact} />
          </motion.div>
        )}
        {!ablation && !cascade && !route && !scenarios && !flood && !relief && !trafficImpact && (
          <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="bg-[#111827] border border-white/8 rounded-xl p-8 text-center">
            <p className="text-[#6B7280] text-sm">Choose a start and destination for routing, or select a scenario above.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AblationResults({ result }: { result: AblationResponse & { data_provenance?: any } }) {
  return <section className="rounded-xl bg-[#111827] p-5 space-y-2">
    <h3 className="font-semibold">Network after selected closures</h3>
    <p>{result.ablated_nodes.length} junctions closed. Connected groups changed from {result.baseline_metrics.num_components} to {result.perturbed_metrics.num_components}.</p>
    <p className="text-sm text-slate-300">{result.perturbed_metrics.largest_component_size.toLocaleString()} junctions remain in the largest connected group.</p>
    <ProvenanceBadge provenance={result.data_provenance} />
  </section>;
}

function CascadeResults({ result }: { result: { cascade_steps: CascadeStep[] } }) {
  return <details className="rounded-xl bg-[#111827] p-5"><summary>Modeled cascade · {result.cascade_steps.length} iterations</summary>
    <p className="my-2 text-sm text-slate-400">This stress rule simulates additional closures. It has no observed failure probabilities.</p>
    {result.cascade_steps.map(s => <p key={s.iteration}>Iteration {s.iteration} · {s.ablated.length} closures · {s.component_count} connected groups</p>)}
  </details>;
}

function RouteResults({ result, activeRoute, setActiveRoute }: { result: any; activeRoute: string; setActiveRoute: (s: string) => void }) {
  return <section className="rounded-xl bg-[#111827] p-5 space-y-4">
    <h3 className="font-semibold text-lg">Journey comparison</h3>
    <div className="grid gap-3 sm:grid-cols-2"><RouteCard title="Baseline" route={result.baseline} color="#00E5B4" />
      {result.rerouted && <RouteCard title="With closures" route={result.rerouted} color="#FFB400" />}</div>
    {result.rerouted?.reachable && result.delta_time_s != null && <p>Estimated change in travel time {result.delta_time_s.toLocaleString()} seconds.</p>}
    {result.rerouted && !result.rerouted.reachable && <p role="status" className="text-amber-300">No path connects these endpoints under the selected closures.</p>}
    {result.rerouted?.alternatives?.length > 0 && <label className="flex gap-2 text-sm">Map route
      <select className="bg-slate-800" value={activeRoute} onChange={e => setActiveRoute(e.target.value)}><option value="optimal">Fastest modeled route</option>
        {result.rerouted.alternatives.map((_: unknown, i: number) => <option key={i} value={`alt${i + 1}`}>Alternative {i + 1}</option>)}</select></label>}
    <ProvenanceBadge provenance={result.data_provenance} />
  </section>;
}

function RouteCard({ title, route, color }: { title: string; route: any; color: string }) {
  return (
    <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
      <h3 className="font-display font-semibold text-sm mb-3" style={{ color }}>{title}</h3>
      {route.reachable ? (
        <div className="space-y-2">
          <div><span className="text-xs text-[#6B7280]">Distance: </span><span className="font-mono text-white">{formatDistance(route.distance_m)}</span></div>
          <div><span className="text-xs text-[#6B7280]">Est. time: </span><span className="font-mono text-white">{formatDuration(route.travel_time_s)}</span></div>
          <div><span className="text-xs text-[#6B7280]">Nodes: </span><span className="font-mono text-white">{route.path_nodes.length}</span></div>
        </div>
      ) : (
        <div className="text-[#FF4444] text-xs">{route.reason ?? "No path found"}</div>
      )}
    </div>
  );
}

function ScenariosResults({ scenarios }: { scenarios: MultiScenarioResponse }) {
  const rows = scenarios.scenarios;
  const csv = [["Scenario", "Junctions closed", "Original network in largest group", "RI", "Mean path length (m)"],
    ...rows.map(r => [r.name, r.ablated_count, r.lcc_fraction, r.ri, r.avg_path_length])];
  return <section className="rounded-xl bg-[#111827] p-5 space-y-4">
    <h3 className="font-semibold">Scenario comparison</h3>
    {rows.map(row => <div key={row.name}><strong>{row.name}</strong><p>{row.ablated_count} closures · {(row.lcc_fraction * 100).toFixed(1)}% of original junctions in the largest surviving group.</p></div>)}
    <a download="scenarios.csv" className="text-teal-300" href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv.map(row => row.join(",")).join("\n"))}>Download comparison CSV</a>
  </section>;
}



const TABS = [
  { id: "ablate",  label: "Road closures",     icon: Zap },
  { id: "route",   label: "Emergency Route",   icon: Navigation },
  { id: "flood",   label: "Flood Sim",         icon: Waves },
  { id: "traffic", label: "Traffic Modeler",   icon: Car },
  { id: "scenarios", label: "Compare Scenarios", icon: LayoutGrid },
];

const TAB_ACTIONS: Record<Tab, string> = {
  ablate:  "Simulate closures",
  route:   "Compute Route",
  scenarios: "Compare Scenarios",
  flood: "Simulate Flood",
  traffic: "Model Traffic Impact",
};

// ── Social Impact Results ─────────────────────────────────────────────────────

function TrafficImpactResults({ data }: { data: TrafficImpactResponse }) {
  return <section className="rounded-xl bg-[#111827] p-5 space-y-2">
    <h3 className="font-semibold">Daily trips in the supplied OD survey</h3>
    <p>{data.delayed_daily_trips.toLocaleString()} trips delayed · {data.severed_daily_trips.toLocaleString()} trips lose their route.</p>
    <p>{data.total_commuter_hours_lost.toLocaleString()} added hours across trips that remain reachable.</p>
    <p className="text-xs text-slate-400">{data.total_daily_trips.toLocaleString()} total trips · {data.outside_daily_trips.toLocaleString()} outside the network extent · {data.baseline_unreachable_daily_trips.toLocaleString()} already unreachable.</p>
    <ProvenanceBadge provenance={data.data_provenance} />
  </section>;
}

// ── Aging Forecast Results ────────────────────────────────────────────────────
