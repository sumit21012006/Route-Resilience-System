"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useMemo } from "react";
import {
  getCriticality,
  getGraphMetrics,
  getHospitalAccessibility,
  getEmergencyServices,
  getEquityAnalysis,
  getGraphGeoJSON,
  DataUnavailableError,
  type CriticalityResponse,
  type GraphMetrics,
  type HospitalAccessibility,
  type EmergencyServicesResponse,
  type EquityResponse,
} from "@/lib/api";
import { centralityColor, formatDistance } from "@/lib/utils";
import { DataUnavailablePanel } from "@/components/ProvenanceBadge";
import type { SelectedGraphFeature } from "@/components/RoadMap";

interface GraphNodeItem {
  id: string;
  lat: number;
  lon: number;
  degree: number;
  properties: Record<string, unknown>;
}

interface GraphEdgeItem {
  id: string;
  source: string;
  target: string;
  highway: string;
  length: number;
  weight: number;
  coordinates: [number, number][];
}

const RoadMap = dynamic(() => import("@/components/RoadMap"), { ssr: false, loading: () => <MapSkeleton /> });

export default function MapPage() {
  const [criticality, setCriticality] = useState<CriticalityResponse | null>(null);
  const [metrics, setMetrics] = useState<GraphMetrics | null>(null);
  const [hospitals, setHospitals] = useState<HospitalAccessibility | null>(null);
  const [emergencyServices, setEmergencyServices] = useState<EmergencyServicesResponse | null>(null);
  const [equity, setEquity] = useState<EquityResponse | null>(null);
  const [graphGeojson, setGraphGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [activeLayer, setActiveLayer] = useState<"centrality" | "hospitals" | "topology" | "equity" | "emergency">("centrality");
  const [showNodes, setShowNodes] = useState(false);
  const [showEdges, setShowEdges] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<"layer" | "nodes" | "edges">("layer");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFeature, setSelectedFeature] = useState<SelectedGraphFeature | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    getGraphGeoJSON().then(setGraphGeojson).catch(setError);
    getGraphMetrics().then(setMetrics).catch(setError);
    getCriticality(50)
      .then(setCriticality)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  const graphIndex = useMemo(() => {
    const nodes: GraphNodeItem[] = [];
    const edges: GraphEdgeItem[] = [];
    const nodeById = new Map<string, GraphNodeItem>();
    const edgesByNode = new Map<string, GraphEdgeItem[]>();

    if (!graphGeojson) {
      return { nodes, edges, nodeById, edgesByNode };
    }

    for (const f of graphGeojson.features) {
      if (f.geometry.type === "Point" && f.properties?.id) {
        const [lon, lat] = f.geometry.coordinates as [number, number];
        const id = String(f.properties.id);
        const item: GraphNodeItem = {
          id,
          lat,
          lon,
          degree: Number(f.properties.degree ?? 0),
          properties: f.properties,
        };
        nodes.push(item);
        nodeById.set(id, item);
      } else if (f.geometry.type === "LineString" && f.properties) {
        const source = String(f.properties.source ?? "");
        const target = String(f.properties.target ?? "");
        const coordinates = (f.geometry.coordinates as number[][]).map(
          ([lon, lat]) => [lat, lon] as [number, number]
        );
        const edge: GraphEdgeItem = {
          id: `${source}-${target}-${edges.length}`,
          source,
          target,
          highway: String(f.properties.highway || "road"),
          length: Number(f.properties.length ?? 0),
          weight: Number(f.properties.weight ?? 0),
          coordinates,
        };
        edges.push(edge);
        if (source) {
          const list = edgesByNode.get(source) ?? [];
          list.push(edge);
          edgesByNode.set(source, list);
        }
        if (target && target !== source) {
          const list = edgesByNode.get(target) ?? [];
          list.push(edge);
          edgesByNode.set(target, list);
        }
      }
    }

    nodes.sort((a, b) => b.degree - a.degree);
    return { nodes, edges, nodeById, edgesByNode };
  }, [graphGeojson]);

  const loadHospitals = async () => {
    if (hospitals) return;
    setLoading(true);
    try {
      const h = await getHospitalAccessibility();
      if (h) setHospitals(h);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  };

  const loadEmergencyServices = async () => {
    if (emergencyServices) return;
    setLoading(true);
    try {
      const e = await getEmergencyServices();
      if (e) setEmergencyServices(e);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setError(null);
    if (activeLayer === "hospitals") loadHospitals();
    if (activeLayer === "emergency") loadEmergencyServices();
    if (activeLayer === "equity" && !equity) getEquityAnalysis().then(setEquity).catch(setError);
  }, [activeLayer, retry]);

  const handleLayerChange = (layerId: typeof activeLayer) => {
    setActiveLayer(layerId);
    setInspectorTab("layer");
    if (layerId === "topology") {
      setShowNodes(true);
      setShowEdges(true);
    } else {
      setShowNodes(false);
    }
  };

  const openNodesView = () => {
    setShowNodes(true);
    setInspectorTab("nodes");
    setSearchQuery("");
  };

  const openEdgesView = () => {
    setShowEdges(true);
    setInspectorTab("edges");
    setSearchQuery("");
  };

  const focusNode = (node: GraphNodeItem) => {
    setShowNodes(true);
    setSelectedFeature({
      kind: "node",
      id: node.id,
      lat: node.lat,
      lon: node.lon,
      degree: node.degree,
      properties: node.properties,
      focusNonce: Date.now(),
    });
  };

  const focusEdge = (edge: GraphEdgeItem) => {
    setShowEdges(true);
    setSelectedFeature({
      kind: "edge",
      id: edge.id,
      source: edge.source,
      target: edge.target,
      highway: edge.highway,
      length: edge.length,
      weight: edge.weight,
      coordinates: edge.coordinates,
      focusNonce: Date.now(),
    });
  };

  return (
    <div className="h-screen flex flex-col bg-[#0F1110] text-[#F3EFE6]">
      <div className="flex items-center gap-3 px-4 py-2.5 bg-[#161918] border-b border-[#2A2F2C] flex-wrap">
        <div className="flex items-baseline gap-2 mr-2">
          <span className="font-mono text-[11px] text-[#D99B26]">02</span>
          <span className="font-display text-base font-medium">Network Atlas</span>
        </div>

        <div className="flex items-center gap-1 border border-[#2A2F2C] bg-[#0B0D0C] p-0.5 rounded-sm">
          {LAYERS.map((layer) => (
            <button
              key={layer.id}
              type="button"
              onClick={() => handleLayerChange(layer.id as typeof activeLayer)}
              className={`px-3 py-1 rounded-sm text-xs transition-colors ${
                activeLayer === layer.id
                  ? "bg-[#D99B26] text-[#0F1110] font-semibold"
                  : "text-[#8F968E] hover:text-[#F3EFE6]"
              }`}
            >
              {layer.label}
            </button>
          ))}
        </div>

        {metrics && (
          <div className="ml-auto flex items-center gap-2 text-xs font-mono">
            <button
              type="button"
              onClick={openNodesView}
              title="Show and inspect graph nodes"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-sm border transition-colors ${
                inspectorTab === "nodes" || showNodes
                  ? "bg-[#2E9B77]/15 text-[#4DC49C] border-[#2E9B77]/40"
                  : "text-[#8F968E] border-[#2A2F2C] hover:text-[#F3EFE6]"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${showNodes ? "bg-[#2E9B77]" : "bg-[#636B63]"}`} />
              {metrics.num_nodes.toLocaleString()} nodes
            </button>
            <button
              type="button"
              onClick={openEdgesView}
              title="Show and inspect graph edges"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-sm border transition-colors ${
                inspectorTab === "edges" || showEdges
                  ? "bg-[#5EA8C8]/15 text-[#7CC2DF] border-[#5EA8C8]/40"
                  : "text-[#8F968E] border-[#2A2F2C] hover:text-[#F3EFE6]"
              }`}
            >
              <span className={`w-3 h-0.5 ${showEdges ? "bg-[#5EA8C8]" : "bg-[#636B63]"}`} />
              {metrics.num_edges.toLocaleString()} edges
            </button>
            <span className={`pl-1 ${metrics.num_components > 1 ? "text-[#E09F3E]" : "text-[#4DC49C]"}`}>
              {metrics.num_components} comp
            </span>
          </div>
        )}
      </div>

      <p className="px-4 py-1.5 text-xs text-[#C7C2B6] bg-[#161918]/50 border-b border-[#2A2F2C]">
        Click any junction (node) or road segment (edge) on the map, or click the <span className="font-mono text-[#4DC49C]">nodes</span> / <span className="font-mono text-[#7CC2DF]">edges</span> counters to browse and toggle them.
      </p>

      {error && (
        <div role="alert" className="px-4 py-2 text-sm text-[#F28B88] border-b border-[#2A2F2C]">
          {error instanceof DataUnavailableError ? <DataUnavailablePanel error={error} /> : error.message}
          <button type="button" className="mt-2 font-mono text-xs underline" onClick={() => setRetry(n => n + 1)}>
            Retry layer
          </button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 relative">
          {loading && !graphGeojson ? (
            <MapSkeleton />
          ) : (
            <RoadMap
              centrality={criticality}
              hospitals={hospitals}
              emergencyServices={emergencyServices}
              equity={equity}
              activeLayer={activeLayer}
              graphGeojson={graphGeojson}
              showNodes={showNodes}
              showEdges={showEdges}
              selectedFeature={selectedFeature}
              onSelectFeature={setSelectedFeature}
            />
          )}
        </div>

        <aside className="w-72 bg-[#161918] border-l border-[#2A2F2C] overflow-y-auto p-4 text-xs space-y-5 shrink-0">
          <div className="grid grid-cols-3 gap-1 bg-[#0B0D0C] p-0.5 rounded-sm border border-[#2A2F2C] font-mono">
            <button
              type="button"
              onClick={() => setInspectorTab("layer")}
              className={`py-1 rounded-sm text-[11px] transition-colors ${
                inspectorTab === "layer" ? "bg-[#1E2320] text-[#F3EFE6]" : "text-[#8F968E] hover:text-[#F3EFE6]"
              }`}
            >
              Summary
            </button>
            <button
              type="button"
              onClick={openNodesView}
              className={`py-1 rounded-sm text-[11px] transition-colors ${
                inspectorTab === "nodes" ? "bg-[#2E9B77]/20 text-[#4DC49C]" : "text-[#8F968E] hover:text-[#F3EFE6]"
              }`}
            >
              Nodes
            </button>
            <button
              type="button"
              onClick={openEdgesView}
              className={`py-1 rounded-sm text-[11px] transition-colors ${
                inspectorTab === "edges" ? "bg-[#5EA8C8]/20 text-[#7CC2DF]" : "text-[#8F968E] hover:text-[#F3EFE6]"
              }`}
            >
              Edges
            </button>
          </div>

          {selectedFeature && (
            <SelectedFeatureCard
              feature={selectedFeature}
              nodeById={graphIndex.nodeById}
              edgesByNode={graphIndex.edgesByNode}
              onFocusNode={focusNode}
              onFocusEdge={focusEdge}
              onClear={() => setSelectedFeature(null)}
            />
          )}

          {inspectorTab === "nodes" && (
            <NodesBrowser
              nodes={graphIndex.nodes}
              showNodes={showNodes}
              onToggleShowNodes={() => setShowNodes(v => !v)}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedNodeId={selectedFeature?.kind === "node" ? selectedFeature.id : undefined}
              onSelectNode={focusNode}
            />
          )}

          {inspectorTab === "edges" && (
            <EdgesBrowser
              edges={graphIndex.edges}
              showEdges={showEdges}
              onToggleShowEdges={() => setShowEdges(v => !v)}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedEdgeId={selectedFeature?.kind === "edge" ? selectedFeature.id : undefined}
              onSelectEdge={focusEdge}
            />
          )}

          {inspectorTab === "layer" && (
            <>
              {activeLayer === "centrality" && criticality && (
                <CentralityLegend centrality={criticality} />
              )}
              {activeLayer === "hospitals" && hospitals && (
                <HospitalLegend hospitals={hospitals} />
              )}
              {activeLayer === "equity" && equity && (
                <EquityLegend equity={equity} />
              )}
              {activeLayer === "topology" && metrics && (
                <TopologyPanel
                  metrics={metrics}
                  onOpenNodes={openNodesView}
                  onOpenEdges={openEdgesView}
                />
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function SelectedFeatureCard({
  feature,
  nodeById,
  edgesByNode,
  onFocusNode,
  onFocusEdge,
  onClear,
}: {
  feature: SelectedGraphFeature;
  nodeById: Map<string, GraphNodeItem>;
  edgesByNode: Map<string, GraphEdgeItem[]>;
  onFocusNode: (node: GraphNodeItem) => void;
  onFocusEdge: (edge: GraphEdgeItem) => void;
  onClear: () => void;
}) {
  if (feature.kind === "node") {
    const incident = edgesByNode.get(feature.id) ?? [];
    return (
      <div className="rounded-sm border border-[#D99B26]/50 bg-[#D99B26]/5 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-semibold text-[#D99B26]">Selected Node</span>
          <button type="button" onClick={onClear} className="font-mono text-[10px] text-[#8F968E] hover:text-[#F3EFE6]">
            Clear
          </button>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between"><span className="text-[#8F968E]">ID</span><span className="font-mono text-[#F3EFE6]">{feature.id}</span></div>
          <div className="flex justify-between"><span className="text-[#8F968E]">Connections</span><span className="font-mono text-[#F3EFE6]">{feature.degree}</span></div>
          <div className="flex justify-between"><span className="text-[#8F968E]">Coords</span><span className="font-mono text-[#F3EFE6]">{feature.lat.toFixed(5)}, {feature.lon.toFixed(5)}</span></div>
        </div>
        {incident.length > 0 && (
          <div className="pt-2 border-t border-[#2A2F2C] space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">
              Connected edges ({incident.length})
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {incident.map((edge) => {
                const otherId = edge.source === feature.id ? edge.target : edge.source;
                return (
                  <button
                    key={edge.id}
                    type="button"
                    onClick={() => onFocusEdge(edge)}
                    className="w-full text-left px-2 py-1.5 rounded-sm bg-[#0B0D0C] hover:bg-[#1E2320] border border-[#2A2F2C] flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="font-mono text-[#F3EFE6] truncate">to {otherId}</span>
                    <span className="font-mono text-[10px] text-[#7CC2DF] shrink-0">{edge.highway} · {formatDistance(edge.length)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  const srcNode = nodeById.get(feature.source);
  const tgtNode = nodeById.get(feature.target);

  return (
    <div className="rounded-sm border border-[#D99B26]/50 bg-[#D99B26]/5 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono font-semibold text-[#D99B26]">Selected Edge</span>
        <button type="button" onClick={onClear} className="font-mono text-[10px] text-[#8F968E] hover:text-[#F3EFE6]">
          Clear
        </button>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between"><span className="text-[#8F968E]">Highway</span><span className="font-mono text-[#F3EFE6] capitalize">{feature.highway.replace(/_/g, " ")}</span></div>
        <div className="flex justify-between"><span className="text-[#8F968E]">Length</span><span className="font-mono text-[#F3EFE6]">{formatDistance(feature.length)}</span></div>
      </div>
      <div className="pt-2 border-t border-[#2A2F2C] space-y-1.5">
        <div className="font-mono text-[10px] uppercase tracking-wider text-[#8F968E]">Endpoint nodes</div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!srcNode}
            onClick={() => srcNode && onFocusNode(srcNode)}
            className="px-2 py-1.5 rounded-sm bg-[#0B0D0C] hover:bg-[#1E2320] border border-[#2E9B77]/40 text-left disabled:opacity-40"
          >
            <div className="font-mono text-[9px] text-[#4DC49C] uppercase">Source</div>
            <div className="font-mono text-[#F3EFE6] truncate">{feature.source}</div>
          </button>
          <button
            type="button"
            disabled={!tgtNode}
            onClick={() => tgtNode && onFocusNode(tgtNode)}
            className="px-2 py-1.5 rounded-sm bg-[#0B0D0C] hover:bg-[#1E2320] border border-[#D9534F]/40 text-left disabled:opacity-40"
          >
            <div className="font-mono text-[9px] text-[#F28B88] uppercase">Target</div>
            <div className="font-mono text-[#F3EFE6] truncate">{feature.target}</div>
          </button>
        </div>
      </div>
    </div>
  );
}

function NodesBrowser({
  nodes,
  showNodes,
  onToggleShowNodes,
  searchQuery,
  onSearchChange,
  selectedNodeId,
  onSelectNode,
}: {
  nodes: GraphNodeItem[];
  showNodes: boolean;
  onToggleShowNodes: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedNodeId?: string;
  onSelectNode: (node: GraphNodeItem) => void;
}) {
  const q = searchQuery.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return nodes;
    return nodes.filter(n => n.id.toLowerCase().includes(q));
  }, [nodes, q]);
  const visible = matches.slice(0, 100);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[#F3EFE6]">Nodes ({nodes.length.toLocaleString()})</span>
        <button
          type="button"
          onClick={onToggleShowNodes}
          className={`px-2 py-1 rounded-sm border font-mono text-[10px] uppercase ${
            showNodes
              ? "bg-[#2E9B77]/15 text-[#4DC49C] border-[#2E9B77]/40"
              : "text-[#8F968E] border-[#2A2F2C] hover:text-[#F3EFE6]"
          }`}
        >
          {showNodes ? "Map: On" : "Map: Off"}
        </button>
      </div>

      <input
        value={searchQuery}
        onChange={e => onSearchChange(e.target.value)}
        placeholder="Filter by Node ID..."
        className="w-full bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm px-2.5 py-1.5 text-xs font-mono text-[#F3EFE6] placeholder:text-[#636B63] focus:outline-none focus:border-[#D99B26]"
      />

      <div className="font-mono text-[10px] text-[#8F968E]">
        Showing {visible.length} of {matches.length.toLocaleString()}
      </div>

      <div className="space-y-1 max-h-[420px] overflow-y-auto pr-1">
        {visible.map(node => (
          <button
            key={node.id}
            type="button"
            onClick={() => onSelectNode(node)}
            className={`w-full text-left px-2.5 py-2 rounded-sm border transition-colors ${
              selectedNodeId === node.id
                ? "bg-[#D99B26]/15 border-[#D99B26]/60 text-[#F3EFE6]"
                : "bg-[#0B0D0C] border-[#2A2F2C] hover:border-[#8F968E] text-[#C7C2B6]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono font-medium text-[#F3EFE6]">{node.id}</span>
              <span className="font-mono text-[10px] text-[#4DC49C]">{node.degree} roads</span>
            </div>
            <div className="text-[10px] text-[#8F968E] font-mono">
              {node.lat.toFixed(5)}, {node.lon.toFixed(5)}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function EdgesBrowser({
  edges,
  showEdges,
  onToggleShowEdges,
  searchQuery,
  onSearchChange,
  selectedEdgeId,
  onSelectEdge,
}: {
  edges: GraphEdgeItem[];
  showEdges: boolean;
  onToggleShowEdges: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedEdgeId?: string;
  onSelectEdge: (edge: GraphEdgeItem) => void;
}) {
  const q = searchQuery.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return edges;
    return edges.filter(
      e =>
        e.source.toLowerCase().includes(q) ||
        e.target.toLowerCase().includes(q) ||
        e.highway.toLowerCase().includes(q)
    );
  }, [edges, q]);
  const visible = matches.slice(0, 100);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[#F3EFE6]">Edges ({edges.length.toLocaleString()})</span>
        <button
          type="button"
          onClick={onToggleShowEdges}
          className={`px-2 py-1 rounded-sm border font-mono text-[10px] uppercase ${
            showEdges
              ? "bg-[#5EA8C8]/15 text-[#7CC2DF] border-[#5EA8C8]/40"
              : "text-[#8F968E] border-[#2A2F2C] hover:text-[#F3EFE6]"
          }`}
        >
          {showEdges ? "Map: On" : "Map: Off"}
        </button>
      </div>

      <input
        value={searchQuery}
        onChange={e => onSearchChange(e.target.value)}
        placeholder="Filter node ID or road class..."
        className="w-full bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm px-2.5 py-1.5 text-xs font-mono text-[#F3EFE6] placeholder:text-[#636B63] focus:outline-none focus:border-[#D99B26]"
      />

      <div className="font-mono text-[10px] text-[#8F968E]">
        Showing {visible.length} of {matches.length.toLocaleString()}
      </div>

      <div className="space-y-1 max-h-[420px] overflow-y-auto pr-1">
        {visible.map(edge => (
          <button
            key={edge.id}
            type="button"
            onClick={() => onSelectEdge(edge)}
            className={`w-full text-left px-2.5 py-2 rounded-sm border transition-colors ${
              selectedEdgeId === edge.id
                ? "bg-[#D99B26]/15 border-[#D99B26]/60 text-[#F3EFE6]"
                : "bg-[#0B0D0C] border-[#2A2F2C] hover:border-[#8F968E] text-[#C7C2B6]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[#F3EFE6] truncate">{edge.source} / {edge.target}</span>
              <span className="font-mono text-[10px] text-[#7CC2DF] shrink-0">{formatDistance(edge.length)}</span>
            </div>
            <div className="text-[10px] text-[#8F968E] capitalize">{edge.highway.replace(/_/g, " ")}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function CentralityLegend({ centrality }: { centrality: CriticalityResponse }) {
  return (
    <>
      <div>
        <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#8F968E] mb-3">
          Betweenness Centrality
        </h3>
        <div
          className="h-2.5 w-full rounded-sm mb-1"
          style={{ background: "linear-gradient(to right, #22C522, #D99B26, #FF4422)" }}
        />
        <div className="flex justify-between text-[11px] font-mono text-[#8F968E]">
          <span>Low</span><span>High</span>
        </div>
      </div>

      <div>
        <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#8F968E] mb-2">
          Top Gatekeepers
        </h3>
        <div className="space-y-2">
          {centrality.gatekeepers.slice(0, 10).map((node, i) => (
            <div key={node.node_id} className="flex items-center justify-between">
              <span className="font-mono text-[#8F968E] w-6 shrink-0">#{i + 1}</span>
              <div className="flex-1 h-1.5 bg-[#0B0D0C] rounded-sm mx-2 overflow-hidden">
                <div
                  className="h-full"
                  style={{ width: `${node.score * 100}%`, background: centralityColor(node.score) }}
                />
              </div>
              <span className="font-mono text-[#F3EFE6] tabular-nums">{(node.score * 100).toFixed(1)}%</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function HospitalLegend({ hospitals }: { hospitals: HospitalAccessibility }) {
  return (
    <>
      <div>
        <div className="text-[#8F968E] uppercase tracking-widest mb-1 font-mono text-[10px]">Hospitals</div>
        <div className="font-mono text-2xl font-semibold text-[#F3EFE6]">{hospitals.hospitals.length}</div>
        <div className="text-[#8F968E] text-xs">facilities mapped in study area</div>
      </div>
      <div>
        <div className="text-[#8F968E] uppercase tracking-widest mb-2 font-mono text-[10px]">Markers</div>
        <div className="flex items-center gap-2">
          <span className="w-5 h-5 rounded-full bg-[#2E9B77] flex items-center justify-center font-bold text-[#0F1110] text-[10px] border border-[#F3EFE6]">
            H
          </span>
          <span className="text-[#C7C2B6]">Hospitals &amp; Clinics</span>
        </div>
      </div>
    </>
  );
}

function EquityLegend({ equity }: { equity: EquityResponse }) {
  const scoreColor = equity.equity_score >= 80 ? "#2E9B77" : equity.equity_score >= 50 ? "#D99B26" : "#D9534F";
  return (
    <>
      <div>
        <div className="text-[#8F968E] uppercase tracking-widest mb-2 font-mono text-[10px]">Overall Equity Score</div>
        <div className="font-mono text-3xl font-semibold" style={{ color: scoreColor }}>{equity.equity_score}</div>
        <div className="text-[#8F968E] text-xs">/ 100 based on access</div>
      </div>
      <div>
        <div className="text-[#8F968E] uppercase tracking-widest mb-1 font-mono text-[10px]">Healthcare Deserts</div>
        <div className="font-mono text-xl text-[#D9534F]">{equity.desert_count}</div>
        <div className="text-[#8F968E] text-xs">&gt; 5km to nearest facility</div>
      </div>
      <div>
        <div className="text-[#8F968E] uppercase tracking-widest mb-1 font-mono text-[10px]">Vulnerable Clusters</div>
        <div className="font-mono text-xl text-[#D99B26]">{equity.vulnerable_clusters.length}</div>
        <div className="text-[#8F968E] text-xs">populations at risk</div>
      </div>
    </>
  );
}

function TopologyPanel({
  metrics,
  onOpenNodes,
  onOpenEdges,
}: {
  metrics: GraphMetrics;
  onOpenNodes: () => void;
  onOpenEdges: () => void;
}) {
  const rows = [
    ["Components",     metrics.num_components.toString()],
    ["LCC Size",       metrics.largest_component_size.toLocaleString()],
    ["LCC Fraction",   `${(metrics.largest_component_fraction * 100).toFixed(1)}%`],
    ["Avg Degree",     metrics.avg_node_degree.toFixed(2)],
    ["Density",        metrics.density.toFixed(5)],
    ["Avg Path",       metrics.avg_shortest_path_length?.toFixed(3) ?? "N/A"],
  ];
  return (
    <>
      <h3 className="font-mono text-[11px] uppercase tracking-wider text-[#8F968E] mb-3">
        Graph Metrics
      </h3>
      <div className="space-y-2">
        <button
          type="button"
          onClick={onOpenNodes}
          className="w-full flex items-center justify-between px-2 py-1.5 -mx-2 rounded-sm hover:bg-[#1E2320] transition-colors text-left"
        >
          <span className="text-[#4DC49C] font-mono">Nodes (browse)</span>
          <span className="font-mono text-[#F3EFE6]">{metrics.num_nodes.toLocaleString()}</span>
        </button>
        <button
          type="button"
          onClick={onOpenEdges}
          className="w-full flex items-center justify-between px-2 py-1.5 -mx-2 rounded-sm hover:bg-[#1E2320] transition-colors text-left"
        >
          <span className="text-[#7CC2DF] font-mono">Edges (browse)</span>
          <span className="font-mono text-[#F3EFE6]">{metrics.num_edges.toLocaleString()}</span>
        </button>
        {rows.map(([label, val]) => (
          <div key={label} className="flex justify-between">
            <span className="text-[#8F968E]">{label}</span>
            <span className="font-mono text-[#F3EFE6]">{val}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function MapSkeleton() {
  return (
    <div className="w-full h-full bg-[#0F1110] p-6 flex flex-col justify-between animate-pulse">
      <div className="flex justify-between items-center">
        <div className="h-4 w-40 bg-[#1E2320] rounded-sm" />
        <div className="h-7 w-48 bg-[#1E2320] rounded-sm" />
      </div>
      <div className="space-y-3 max-w-md mx-auto w-full text-center">
        <div className="h-3 w-48 mx-auto bg-[#1E2320] rounded-sm" />
        <div className="h-2 w-64 mx-auto bg-[#161918] rounded-sm" />
      </div>
      <div className="h-4 w-56 bg-[#1E2320] rounded-sm" />
    </div>
  );
}

const LAYERS = [
  { id: "centrality", label: "Criticality" },
  { id: "hospitals",  label: "Hospitals" },
  { id: "emergency",  label: "Fire & Police" },
  { id: "topology",   label: "Topology" },
];
