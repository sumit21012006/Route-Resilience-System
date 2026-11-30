"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, Marker, useMap, useMapEvents, GeoJSON, Polyline, Circle } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { centralityColor, findNearestNodeId, formatDistance } from "@/lib/utils";
import type { CriticalityResponse, HospitalAccessibility, RouteResponse, EquityResponse, EmergencyServicesResponse } from "@/lib/api";

export type SelectedGraphFeature =
  | {
      kind: "node";
      id: string;
      lat: number;
      lon: number;
      degree: number;
      properties: Record<string, unknown>;
      focusNonce?: number;
    }
  | {
      kind: "edge";
      id: string;
      source: string;
      target: string;
      highway: string;
      length: number;
      weight: number;
      coordinates: [number, number][]; // [lat, lon]
      clickLatLng?: [number, number];
      focusNonce?: number;
    };

// Survey & cartographic categorical palette for catchment zones
const CATCHMENT_COLORS = [
  "#2E9B77",  // Verdigris Sage (Camp 1)
  "#D99B26",  // Survey Brass (Camp 2)
  "#D9534F",  // Signal Terracotta (Camp 3)
  "#5EA8C8",  // Steel Survey Blue (Camp 4)
  "#8C7A5B",  // Khaki Ochre (Camp 5)
  "#4E8A78",  // Mineral Jade (Camp 6)
  "#B87E28",  // Burnished Copper (Camp 7)
  "#9E5649",  // Oxide Clay (Camp 8)
  "#52796F",  // Slate Moss (Camp 9)
  "#A38B59",  // Warm Travertine (Camp 10)
];

interface RoadMapProps {
  centrality: CriticalityResponse | null;
  hospitals: HospitalAccessibility | null;
  emergencyServices?: EmergencyServicesResponse | null;
  equity: EquityResponse | null;
  activeLayer: "centrality" | "hospitals" | "topology" | "route" | "simulate" | "equity" | "emergency";
  graphGeojson: GeoJSON.FeatureCollection | null;
  routeResult?: RouteResponse | null;
  srcNodeId?: string;
  tgtNodeId?: string;
  selectedNodes?: string[];
  onMapClick?: (nodeId: string) => void;
  floodNodes?: string[];
  reliefCamps?: Array<{ id: string; lat: number; lng: number; node_count?: number; population_estimate?: number }>;
  reliefCatchment?: Record<string, number>;
  cascadeSteps?: any[];
  activeRoute?: string;
  showNodes?: boolean;
  showEdges?: boolean;
  selectedFeature?: SelectedGraphFeature | null;
  onSelectFeature?: (feature: SelectedGraphFeature | null) => void;
}

// Used only while the graph request is still pending. Once a graph arrives,
// RoadMap derives its centre from that graph instead of retaining a city-specific
// initial view.
const DEFAULT_MAP_CENTER: [number, number] = [20.5937, 78.9629];
const DEFAULT_MAP_ZOOM = 5;

// ISRO mode: classify roads by highway type → colour-coded criticality tier
function getBhuvanRoadStyle(feature: any): L.PathOptions {
  const hw = feature?.properties?.highway || "";
  if (["motorway", "motorway_link", "trunk", "trunk_link"].includes(hw))
    return { color: "#FF2D2D", weight: 3.5, opacity: 1 };       // CRITICAL – red
  if (["primary", "primary_link"].includes(hw))
    return { color: "#FF8C00", weight: 2.5, opacity: 1 };        // HIGH – orange
  if (["secondary", "secondary_link"].includes(hw))
    return { color: "#FFE600", weight: 2, opacity: 1 };          // MEDIUM – yellow
  if (["tertiary", "tertiary_link"].includes(hw))
    return { color: "#2E9B77", weight: 1.5, opacity: 0.9 };      // LOW: sage
  return { color: "#4DC49C", weight: 1, opacity: 0.5 };          // LOCAL: mineral green
}

function FitNetwork({ data }: { data: GeoJSON.FeatureCollection | null }) {
  const map = useMap();
  useEffect(() => {
    if (!data?.features.length) return;
    const bounds = L.geoJSON(data).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
  }, [data, map]);
  return null;
}

function MapEvents({ geojson, onMapClick }: { geojson: GeoJSON.FeatureCollection | null, onMapClick?: (id: string) => void }) {
  useMapEvents({
    click(e) {
      if (onMapClick && geojson) {
        const id = findNearestNodeId(e.latlng.lat, e.latlng.lng, geojson);
        if (id) onMapClick(id);
      }
    }
  });
  return null;
}

export default function RoadMap({ 
  centrality, 
  hospitals, 
  equity, 
  activeLayer, 
  graphGeojson, 
  routeResult, 
  srcNodeId, 
  tgtNodeId, 
  selectedNodes, 
  onMapClick, 
  floodNodes, 
  reliefCamps, 
  reliefCatchment,
  cascadeSteps,
  activeRoute = "optimal",
  emergencyServices,
  showNodes,
  showEdges = true,
  selectedFeature,
  onSelectFeature,
}: RoadMapProps) {
  const [theme, setTheme] = useState<"dark" | "light" | "satellite" | "bhuvan">("dark");

  const networkView = useMemo(() => {
    const points = graphGeojson?.features
      .filter((feature): feature is GeoJSON.Feature<GeoJSON.Point> => feature.geometry?.type === "Point")
      .map((feature) => feature.geometry.coordinates) ?? [];
    if (!points.length) {
      return { center: DEFAULT_MAP_CENTER, zoom: DEFAULT_MAP_ZOOM, key: "pending-network" };
    }
    const lats = points.map((coordinates) => coordinates[1]);
    const lons = points.map((coordinates) => coordinates[0]);
    const south = Math.min(...lats);
    const north = Math.max(...lats);
    const west = Math.min(...lons);
    const east = Math.max(...lons);
    return {
      center: [(south + north) / 2, (west + east) / 2] as [number, number],
      zoom: 13,
      // Leaflet's MapContainer treats initial props as immutable. A graph/AOI
      // change must therefore create a fresh map rather than retain the prior
      // city's view while FitNetwork runs.
      key: `${south.toFixed(5)}:${west.toFixed(5)}:${north.toFixed(5)}:${east.toFixed(5)}`,
    };
  }, [graphGeojson]);

  const tileUrls = {
    dark: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    light: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    satellite: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    bhuvan: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
  };

  const attributions = {
    dark: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    light: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    satellite: 'Tiles &copy; Esri, World Imagery',
    bhuvan: 'Imagery &copy; Esri | Road classes &copy; OpenStreetMap contributors'
  };

  const roadLines = useMemo(() => graphGeojson
    ? {
        type: "FeatureCollection" as const,
        features: graphGeojson.features.filter((f) => f.geometry.type === "LineString")
      }
    : null, [graphGeojson]);

  const graphNodes = useMemo(() => graphGeojson
    ? {
        type: "FeatureCollection" as const,
        features: graphGeojson.features.filter((f) => f.geometry.type === "Point")
      }
    : null, [graphGeojson]);

  const nodesVisible = showNodes ?? (activeLayer === "topology");

  return (
    <div style={{ height: "100%", width: "100%", position: "relative" }}>
      <MapContainer
        key={networkView.key}
        center={networkView.center}
        zoom={networkView.zoom}
        style={{ height: "100%", width: "100%", background: theme === "light" ? "#EAE6DC" : "#0F1110" }}
        zoomControl={true}
        preferCanvas={true}
      >
        <MapEvents geojson={graphGeojson} onMapClick={onMapClick} />
        <FitNetwork data={graphGeojson} />
        
        <TileLayer
          key={theme}
          url={tileUrls[theme]}
          attribution={attributions[theme]}
          maxZoom={19}
        />

        {/* Road segments (edges): clickable on /map, passive backdrop on /simulate */}
        {roadLines && showEdges && (
          <GraphEdgesLayer
            roadLines={roadLines}
            theme={theme}
            activeLayer={activeLayer}
            reliefCatchment={reliefCatchment}
            getBhuvanRoadStyle={getBhuvanRoadStyle}
            interactive={!onMapClick && !!onSelectFeature}
            onSelectFeature={onSelectFeature}
          />
        )}

        {/* Selected nodes for ablation/cascade */}
        {selectedNodes && selectedNodes.length > 0 && graphGeojson && (
          <SelectedNodesLayer selectedNodes={selectedNodes} graphGeojson={graphGeojson} />
        )}

        {/* Flood Simulation Layer */}
        {floodNodes && floodNodes.length > 0 && graphGeojson && (
          <FloodLayer floodNodes={floodNodes} graphGeojson={graphGeojson} />
        )}

        {/* Relief Camps Layer */}
        {reliefCamps && reliefCamps.length > 0 && (
          <ReliefCampLayer reliefCamps={reliefCamps} />
        )}

        {(activeLayer === "centrality" || activeLayer === "simulate") && centrality && (
          <CentralityLayer centrality={centrality} graphGeojson={graphGeojson} onSelectFeature={onSelectFeature} />
        )}

        {activeLayer === "centrality" && centrality && (
          <ArticulationLayer centrality={centrality} graphGeojson={graphGeojson} />
        )}

        {activeLayer === "hospitals" && hospitals && (
          <HospitalLayer hospitals={hospitals} />
        )}

        {activeLayer === "emergency" && emergencyServices && (
          <EmergencyLayer emergencyServices={emergencyServices} graphGeojson={graphGeojson} />
        )}

        {activeLayer === "equity" && equity && (
          <EquityLayer equity={equity} />
        )}

        {cascadeSteps && cascadeSteps.length > 0 && graphGeojson && (
          <CascadeLayer cascadeSteps={cascadeSteps} graphGeojson={graphGeojson} />
        )}

        {nodesVisible && graphNodes && (
          <GraphNodesLayer
            graphNodes={graphNodes}
            interactive={!onMapClick}
            onSelectFeature={onSelectFeature}
          />
        )}

        {selectedFeature && graphGeojson && (
          <SelectedFeatureLayer selectedFeature={selectedFeature} graphGeojson={graphGeojson} />
        )}

        {/* Route visualization - RENDERS LAST (ON TOP) */}
        {routeResult && <RouteLayer routeResult={routeResult} activeRoute={activeRoute} />}

        {/* Source/Target markers */}
        {srcNodeId && graphGeojson && <NodeMarker nodeId={srcNodeId} label="S" color="#2E9B77" graphGeojson={graphGeojson} />}
        {tgtNodeId && graphGeojson && <NodeMarker nodeId={tgtNodeId} label="T" color="#D99B26" graphGeojson={graphGeojson} />}
      </MapContainer>

      {/* Theme Switcher */}
      <div style={{ position: "absolute", top: "12px", right: "12px", zIndex: 1000 }} className="surface-glass rounded-full p-1 flex gap-1 font-mono">
        {(["dark", "light", "satellite"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTheme(t)}
            className={`px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider transition-colors ${
              theme === t
                ? "bg-[#D99B26] text-[#0F1110]"
                : "text-[#8F968E] hover:text-[#F3EFE6] hover:bg-[#F3EFE6]/[0.06]"
            }`}
          >
            {t}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setTheme("bhuvan")}
          className={`px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider transition-colors ${
            theme === "bhuvan"
              ? "bg-[#D99B26] text-[#0F1110]"
              : "text-[#8F968E] hover:text-[#F3EFE6] hover:bg-[#F3EFE6]/[0.06]"
          }`}
        >
          Road classes
        </button>
      </div>

      {/* Road Class Legend */}
      {theme === "bhuvan" && (
        <div
          style={{ position: "absolute", bottom: "24px", left: "12px", zIndex: 1000, minWidth: "215px" }}
          className="surface-glass rounded-3xl p-4"
        >
          <div className="font-mono text-[10px] text-[#D99B26] font-semibold tracking-wider uppercase mb-2">
            OpenStreetMap road classes
          </div>
          
          <div className="font-mono text-[9px] text-[#8F968E] mb-1 uppercase tracking-wider">Road Infrastructure</div>
          {[
            { color: "#D9534F", label: "Motorway / Expressway", tier: "CRITICAL" },
            { color: "#D97706", label: "Primary Artery", tier: "HIGH" },
            { color: "#D99B26", label: "Secondary Road", tier: "MEDIUM" },
            { color: "#2E9B77", label: "Tertiary Road", tier: "LOW" },
            { color: "#5EA8C8", label: "Local / Residential", tier: "MINIMAL" },
          ].map(({ color, label, tier }) => (
            <div key={tier} className="flex items-center gap-2 mb-1">
              <div style={{ width: "22px", height: "3px", background: color, flexShrink: 0 }} />
              <span className="text-[10px] text-[#C7C2B6]">{label}</span>
            </div>
          ))}

          <div className="font-mono text-[9px] text-[#8F968E] mt-2 mb-1 uppercase tracking-wider">Network Chokepoints</div>
          <div className="flex items-center gap-2 mb-1">
            <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#D9534F", marginLeft: "6px" }} />
            <span className="text-[10px] text-[#C7C2B6]">High Vulnerability</span>
          </div>
          <div className="flex items-center gap-2">
            <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#D99B26", marginLeft: "6px" }} />
            <span className="text-[10px] text-[#C7C2B6]">Medium Vulnerability</span>
          </div>
        </div>
      )}

    </div>
  );
}

// ── Centrality Layer ─────────────────────────────────────────────────────────

function CentralityLayer({
  centrality,
  graphGeojson,
  onSelectFeature,
}: {
  centrality: CriticalityResponse;
  graphGeojson: GeoJSON.FeatureCollection | null;
  onSelectFeature?: (feature: SelectedGraphFeature | null) => void;
}) {
  const allScores = centrality.betweenness;
  const nodeDegrees = useMemo(() => {
    const map = new Map<string, { degree: number; properties: Record<string, unknown> }>();
    if (!graphGeojson) return map;
    for (const f of graphGeojson.features) {
      if (f.geometry.type === "Point" && f.properties?.id) {
        map.set(String(f.properties.id), {
          degree: Number(f.properties.degree ?? 0),
          properties: f.properties,
        });
      }
    }
    return map;
  }, [graphGeojson]);

  return (
    <>
      {centrality.gatekeepers.map(gk => {
        const nodeId = gk.node_id;
        const score = allScores[nodeId] ?? gk.score;
        const color = centralityColor(score);
        const radius = 4 + score * 10;
        return (
          <CircleMarker
            key={nodeId}
            center={[gk.y, gk.x]}
            radius={radius}
            pathOptions={{
              color,
              fillColor: color,
              fillOpacity: 0.85,
              weight: score > 0.7 ? 2 : 1,
            }}
            eventHandlers={
              onSelectFeature
                ? {
                    click: (e) => {
                      L.DomEvent.stopPropagation(e);
                      const info = nodeDegrees.get(nodeId);
                      onSelectFeature({
                        kind: "node",
                        id: nodeId,
                        lat: gk.y,
                        lon: gk.x,
                        degree: info?.degree ?? 0,
                        properties: info?.properties ?? { id: nodeId },
                      });
                    },
                  }
                : undefined
            }
          >
            <Popup>
              <div className="text-sm">
                <div className="font-semibold">Road junction · {nodeId}</div>
                <div>Relative importance: {(score * 100).toFixed(2)} / 100</div>
                <div>Closeness: {((centrality.closeness[nodeId] || 0) * 100).toFixed(2)}%</div>
                <div className="text-gray-400 text-xs">
                  {gk.y.toFixed(5)}, {gk.x.toFixed(5)}
                </div>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </>
  );
}

// ── Articulation Layer ────────────────────────────────────────────────────────

function ArticulationLayer({ centrality, graphGeojson }: { centrality: CriticalityResponse, graphGeojson: GeoJSON.FeatureCollection | null }) {
  if (!graphGeojson) return null;

  const warningIcon = L.divIcon({
    html: `<div style="width:12px;height:12px;background:#D9534F;border-radius:50%;border:1.5px solid #F3EFE6;"></div>`,
    className: "",
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });

  const nodes = centrality.articulation_points.map(id => {
    // Only show critical articulation points (betweenness centrality >= 0.01)
    const score = centrality.betweenness[id] || 0;
    if (score < 0.01) return null;

    const f = graphGeojson.features.find(f => f.properties?.id === id);
    if (!f || f.geometry.type !== "Point") return null;
    return { id, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
  }).filter(Boolean) as { id: string, lat: number, lon: number }[];

  return (
    <>
      {nodes.map(n => (
        <Marker key={`ap-${n.id}`} position={[n.lat, n.lon]} icon={warningIcon}>
          <Popup>
            <div className="text-sm">
              <div className="font-semibold text-[#D9534F]">Critical Articulation Point</div>
              <div>Node: {n.id}</div>
              <div className="text-xs text-[#8F968E]">Removing this node partitions the network.</div>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

// ── Hospital Layer ────────────────────────────────────────────────────────────

function HospitalLayer({ hospitals }: { hospitals: HospitalAccessibility }) {
  const hospitalIcon = L.divIcon({
    html: `<div style="width:22px;height:22px;background:#2E9B77;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#0F1110;border:1.5px solid #F3EFE6;box-shadow:0 2px 8px rgba(0,0,0,0.4);">H</div>`,
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });

  return (
    <>
      {hospitals.hospitals.map((h) => (
        <Marker key={h.osm_id} position={[h.lat, h.lon]} icon={hospitalIcon}>
          <Popup>
            <div className="text-sm">
              <div className="font-semibold">{h.name}</div>
              <div className="text-gray-400 capitalize">{h.amenity}</div>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

// ── Emergency Layer ───────────────────────────────────────────────────────────

function EmergencyLayer({ emergencyServices, graphGeojson }: { emergencyServices: EmergencyServicesResponse, graphGeojson: GeoJSON.FeatureCollection | null }) {
  const getIcon = (amenity: string) => {
    let code = "E";
    let bg = "#D99B26";
    if (amenity === "fire_station") {
      code = "F";
      bg = "#D9534F";
    } else if (amenity === "police") {
      code = "P";
      bg = "#5EA8C8";
    }
    return L.divIcon({
      html: `<div style="width:22px;height:22px;background:${bg};border-radius:9999px;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;color:#0F1110;border:1.5px solid #F3EFE6;box-shadow:0 2px 8px rgba(0,0,0,0.4);">${code}</div>`,
      className: "",
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
  };

  return (
    <>
      {/* Emergency Stations */}
      {emergencyServices.facilities.map((fac, idx) => (
        <Marker
          key={idx}
          position={[fac.lat, fac.lon]}
          icon={getIcon(fac.amenity)}
        >
          <Popup className="custom-popup">
            <div className="p-2">
              <strong className="font-semibold block text-gray-800">{fac.name || "Emergency Station"}</strong>
              <span className="text-gray-500 text-xs uppercase">{fac.amenity.replace("_", " ")}</span>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

// ── Equity Layer ──────────────────────────────────────────────────────────────

function EquityLayer({ equity }: { equity: EquityResponse }) {
  return (
    <>
      {equity.deserts.map((d, i) => (
        <Circle
          key={`desert-${i}`}
          center={[d.lat, d.lon]}
          radius={d.radius}
          pathOptions={{ color: "transparent", fillColor: "#D9534F", fillOpacity: 0.2 }}
        >
          <Popup>
            <div className="text-sm font-semibold text-[#D9534F]">Healthcare Desert</div>
            <div className="text-xs text-[#8F968E] mt-1">Nearest facility is {(d.nearest_facility_distance_m / 1000).toFixed(1)}km away.</div>
          </Popup>
        </Circle>
      ))}
      {equity.vulnerable_clusters.map((c, i) => (
        <Circle
          key={`cluster-${i}`}
          center={[c.lat, c.lon]}
          radius={800}
          pathOptions={{ color: "#D99B26", dashArray: "4 4", fillColor: "transparent", weight: 2 }}
        >
          <Popup>
            <div className="text-sm font-semibold text-[#D99B26]">Vulnerable Population</div>
            <div className="text-xs text-[#8F968E] mt-1">Type: {c.type}</div>
            <div className="text-xs text-[#8F968E]">Population: {c.population}</div>
            <div className="text-xs mt-1 font-semibold">Risk Level: {c.risk_level}</div>
          </Popup>
        </Circle>
      ))}
    </>
  );
}

// ── Interactive Graph Nodes & Edges Layers ────────────────────────────────────

function GraphEdgesLayer({
  roadLines,
  theme,
  activeLayer,
  reliefCatchment,
  getBhuvanRoadStyle,
  interactive,
  onSelectFeature,
}: {
  roadLines: GeoJSON.FeatureCollection;
  theme: "dark" | "light" | "satellite" | "bhuvan";
  activeLayer: string;
  reliefCatchment?: Record<string, number>;
  getBhuvanRoadStyle: (feature: any) => L.PathOptions;
  interactive: boolean;
  onSelectFeature?: (feature: SelectedGraphFeature | null) => void;
}) {
  const map = useMap();
  const selectRef = useRef(onSelectFeature);
  selectRef.current = onSelectFeature;

  useEffect(() => {
    const renderer = L.canvas({ padding: 0.5, tolerance: 8 });
    const isTopology = activeLayer === "topology";
    const layer = L.geoJSON(roadLines as any, {
      interactive,
      style: (feature) => {
        if (theme === "bhuvan") {
          return { ...getBhuvanRoadStyle(feature), renderer };
        }
        if (reliefCatchment && feature?.properties) {
          const srcId = feature.properties.source;
          const tgtId = feature.properties.target;
          const clusterIdx = reliefCatchment[srcId] ?? reliefCatchment[tgtId];
          if (clusterIdx !== undefined) {
            const color = CATCHMENT_COLORS[clusterIdx % CATCHMENT_COLORS.length];
            return { color, weight: 2.5, opacity: 0.85, renderer };
          }
        }
        if (isTopology) {
          return {
            color: theme === "light" ? "#26627D" : theme === "satellite" ? "#7CC2DF" : "#5EA8C8",
            weight: 2.5,
            opacity: 0.85,
            renderer,
          };
        }
        return {
          color:
            theme === "dark"
              ? "rgba(46, 155, 119, 0.48)"
              : theme === "light"
              ? "rgba(15, 17, 16, 0.35)"
              : "rgba(243, 239, 230, 0.45)",
          weight: theme === "dark" ? 2 : 1.5,
          opacity: 0.9,
          renderer,
        };
      },
    });

    if (interactive) {
      layer.on("click", (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        const clickedLayer = (e.propagatedFrom || e.sourceTarget) as { feature?: GeoJSON.Feature } | undefined;
        const feature = clickedLayer?.feature;
        if (!feature || feature.geometry.type !== "LineString") return;
        const props = (feature.properties || {}) as Record<string, unknown>;
        const coords = (feature.geometry.coordinates as number[][]).map(
          ([lon, lat]) => [lat, lon] as [number, number]
        );
        const source = String(props.source ?? "");
        const target = String(props.target ?? "");
        selectRef.current?.({
          kind: "edge",
          id: `${source}-${target}`,
          source,
          target,
          highway: String(props.highway || "road"),
          length: Number(props.length ?? 0),
          weight: Number(props.weight ?? 0),
          coordinates: coords,
          clickLatLng: [e.latlng.lat, e.latlng.lng],
        });
      });
    }

    layer.addTo(map);
    return () => {
      layer.remove();
      renderer.remove();
    };
  }, [map, roadLines, theme, activeLayer, reliefCatchment, getBhuvanRoadStyle, interactive]);

  return null;
}

function getNodeMinDegreeForZoom(zoom: number, totalNodes: number): number {
  if (totalNodes <= 500) return 0;
  if (zoom < 14) return 4;
  if (zoom < 15) return 3;
  return 0;
}

function GraphNodesLayer({
  graphNodes,
  interactive,
  onSelectFeature,
}: {
  graphNodes: GeoJSON.FeatureCollection;
  interactive: boolean;
  onSelectFeature?: (feature: SelectedGraphFeature | null) => void;
}) {
  const map = useMap();
  const selectRef = useRef(onSelectFeature);
  selectRef.current = onSelectFeature;

  const totalNodes = graphNodes.features.length;
  const [minDegree, setMinDegree] = useState<number>(() =>
    getNodeMinDegreeForZoom(map.getZoom(), totalNodes)
  );

  useEffect(() => {
    const syncZoomTier = () => {
      const next = getNodeMinDegreeForZoom(map.getZoom(), totalNodes);
      setMinDegree((prev) => (prev === next ? prev : next));
    };
    syncZoomTier();
    map.on("zoomend", syncZoomTier);
    return () => {
      map.off("zoomend", syncZoomTier);
    };
  }, [map, totalNodes]);

  const visibleCount = useMemo(() => {
    if (minDegree === 0) return totalNodes;
    let count = 0;
    for (const f of graphNodes.features) {
      if (Number(f.properties?.degree ?? 0) >= minDegree) count++;
    }
    return count;
  }, [graphNodes, minDegree, totalNodes]);

  useEffect(() => {
    if (!map.getPane("graphNodes")) {
      const pane = map.createPane("graphNodes");
      pane.style.zIndex = "450";
    }
    const renderer = L.canvas({ pane: "graphNodes", padding: 0.5, tolerance: 7 });

    const layer = L.geoJSON(graphNodes as any, {
      pane: "graphNodes",
      interactive,
      filter: (feature) => Number(feature.properties?.degree ?? 0) >= minDegree,
      pointToLayer: (feature, latlng) => {
        const deg = Number(feature.properties?.degree ?? 0);
        const isIntersection = deg >= 3;
        const radius =
          minDegree >= 4
            ? 2.6
            : minDegree === 3
            ? deg >= 4
              ? 3.2
              : 2.5
            : isIntersection
            ? 4
            : 2.8;
        return L.circleMarker(latlng, {
          pane: "graphNodes",
          renderer,
          radius,
          color: "#0F1110",
          weight: minDegree >= 4 ? 0.75 : 1,
          fillColor: isIntersection ? "#2E9B77" : "#5EA8C8",
          fillOpacity: minDegree >= 4 ? 0.85 : isIntersection ? 0.95 : 0.85,
        });
      },
    });

    if (interactive) {
      layer.on("click", (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        const clickedLayer = (e.propagatedFrom || e.sourceTarget) as { feature?: GeoJSON.Feature } | undefined;
        const feature = clickedLayer?.feature;
        if (!feature || feature.geometry.type !== "Point") return;
        const [lon, lat] = feature.geometry.coordinates as [number, number];
        const props = (feature.properties || {}) as Record<string, unknown>;
        selectRef.current?.({
          kind: "node",
          id: String(props.id ?? ""),
          lat,
          lon,
          degree: Number(props.degree ?? 0),
          properties: props,
        });
      });
    }

    layer.addTo(map);
    return () => {
      layer.remove();
      renderer.remove();
    };
  }, [map, graphNodes, interactive, minDegree]);

  if (minDegree === 0) return null;

  return (
    <div
      style={{ position: "absolute", top: "12px", left: "56px", zIndex: 1000 }}
      className="surface-glass rounded-full px-3.5 py-1 font-mono text-[10px] text-[#C7C2B6] pointer-events-none"
    >
      NODES: DEG &ge; {minDegree} ({visibleCount.toLocaleString()} / {totalNodes.toLocaleString()}) · ZOOM IN FOR ALL
    </div>
  );
}

function SelectedFeatureLayer({
  selectedFeature,
  graphGeojson,
}: {
  selectedFeature: SelectedGraphFeature;
  graphGeojson: GeoJSON.FeatureCollection;
}) {
  const map = useMap();
  const markerRef = useRef<L.CircleMarker | null>(null);

  const index = useMemo(() => {
    const nodeCoords = new Map<string, [number, number]>();
    const incidentEdges = new Map<string, Array<{ source: string; target: string; coordinates: [number, number][] }>>();
    for (const f of graphGeojson.features) {
      if (f.geometry.type === "Point" && f.properties?.id) {
        const [lon, lat] = f.geometry.coordinates as [number, number];
        nodeCoords.set(String(f.properties.id), [lat, lon]);
      } else if (f.geometry.type === "LineString" && f.properties) {
        const source = String(f.properties.source ?? "");
        const target = String(f.properties.target ?? "");
        const coordinates = (f.geometry.coordinates as number[][]).map(
          ([lon, lat]) => [lat, lon] as [number, number]
        );
        const edge = { source, target, coordinates };
        if (source) {
          const list = incidentEdges.get(source) ?? [];
          list.push(edge);
          incidentEdges.set(source, list);
        }
        if (target && target !== source) {
          const list = incidentEdges.get(target) ?? [];
          list.push(edge);
          incidentEdges.set(target, list);
        }
      }
    }
    return { nodeCoords, incidentEdges };
  }, [graphGeojson]);

  // Center the map only when explicitly focused from the sidebar/inspector
  useEffect(() => {
    if (!selectedFeature.focusNonce) return;
    if (selectedFeature.kind === "node") {
      map.setView([selectedFeature.lat, selectedFeature.lon], Math.max(map.getZoom(), 16), { animate: true });
    } else if (selectedFeature.coordinates.length > 0) {
      const bounds = L.latLngBounds(selectedFeature.coordinates);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [80, 80], maxZoom: 17, animate: true });
      }
    }
  }, [map, selectedFeature]);

  // Auto-open popup when selection changes
  useEffect(() => {
    const timer = setTimeout(() => {
      markerRef.current?.openPopup();
    }, 30);
    return () => clearTimeout(timer);
  }, [selectedFeature]);

  if (selectedFeature.kind === "node") {
    const connected = index.incidentEdges.get(selectedFeature.id) ?? [];
    return (
      <>
        {connected.map((edge, idx) => (
          <Polyline
            key={`sel-inc-bg-${idx}`}
            positions={edge.coordinates}
            pathOptions={{ color: "#0B0D0C", weight: 7, opacity: 0.75 }}
            interactive={false}
          />
        ))}
        {connected.map((edge, idx) => (
          <Polyline
            key={`sel-inc-fg-${idx}`}
            positions={edge.coordinates}
            pathOptions={{ color: "#D99B26", weight: 4, opacity: 0.95 }}
            interactive={false}
          />
        ))}
        <CircleMarker
          ref={markerRef}
          center={[selectedFeature.lat, selectedFeature.lon]}
          radius={8}
          pathOptions={{ color: "#F3EFE6", fillColor: "#D99B26", fillOpacity: 1, weight: 3 }}
        >
          <Popup>
            <div className="text-xs space-y-1">
              <div className="font-semibold">Graph Node · {selectedFeature.id}</div>
              <div>Connections (degree): {selectedFeature.degree}</div>
              <div>Incident edges shown: {connected.length}</div>
              <div className="font-mono text-[11px] opacity-80">
                {selectedFeature.lat.toFixed(5)}, {selectedFeature.lon.toFixed(5)}
              </div>
            </div>
          </Popup>
        </CircleMarker>
      </>
    );
  }

  const srcCoord = index.nodeCoords.get(selectedFeature.source);
  const tgtCoord = index.nodeCoords.get(selectedFeature.target);
  const midIdx = Math.floor(selectedFeature.coordinates.length / 2);
  const popupPos: [number, number] =
    selectedFeature.clickLatLng ??
    selectedFeature.coordinates[midIdx] ??
    srcCoord ??
    DEFAULT_MAP_CENTER;

  return (
    <>
      <Polyline
        positions={selectedFeature.coordinates}
        pathOptions={{ color: "#0B0D0C", weight: 9, opacity: 0.8 }}
        interactive={false}
      />
      <Polyline
        positions={selectedFeature.coordinates}
        pathOptions={{ color: "#D99B26", weight: 5, opacity: 1 }}
        interactive={false}
      />
      {srcCoord && (
        <CircleMarker
          center={srcCoord}
          radius={6}
          pathOptions={{ color: "#F3EFE6", fillColor: "#2E9B77", fillOpacity: 1, weight: 2 }}
        />
      )}
      {tgtCoord && (
        <CircleMarker
          center={tgtCoord}
          radius={6}
          pathOptions={{ color: "#F3EFE6", fillColor: "#D9534F", fillOpacity: 1, weight: 2 }}
        />
      )}
      <CircleMarker
        ref={markerRef}
        center={popupPos}
        radius={4}
        pathOptions={{ color: "#F3EFE6", fillColor: "#D99B26", fillOpacity: 1, weight: 2 }}
      >
        <Popup>
          <div className="text-xs space-y-1">
            <div className="font-semibold">
              Road Edge · {selectedFeature.source} → {selectedFeature.target}
            </div>
            <div>Highway: {selectedFeature.highway || "unclassified"}</div>
            <div>Length: {formatDistance(selectedFeature.length)}</div>
          </div>
        </Popup>
      </CircleMarker>
    </>
  );
}

// ── Selection & Routing Layers ──────────────────────────────────────────────

function SelectedNodesLayer({ selectedNodes, graphGeojson }: { selectedNodes: string[], graphGeojson: GeoJSON.FeatureCollection }) {
  const nodes = selectedNodes.map(id => {
    const f = graphGeojson.features.find(f => f.properties?.id === id);
    if (!f || f.geometry.type !== "Point") return null;
    return { id, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
  }).filter(Boolean) as { id: string, lat: number, lon: number }[];

  return (
    <>
      {nodes.map(n => (
        <CircleMarker
          key={n.id}
          center={[n.lat, n.lon]}
          radius={6}
          pathOptions={{ color: "#D9534F", fillColor: "#D9534F", fillOpacity: 0.8, weight: 2 }}
        >
          <Popup>Selected Node: {n.id}</Popup>
        </CircleMarker>
      ))}
    </>
  );
}

function NodeMarker({ nodeId, label, color, graphGeojson }: { nodeId: string, label: string, color: string, graphGeojson: GeoJSON.FeatureCollection }) {
  const f = graphGeojson.features.find(f => f.properties?.id === nodeId);
  if (!f || f.geometry.type !== "Point") return null;
  const [lon, lat] = f.geometry.coordinates;

  const icon = L.divIcon({
    html: `<div style="width:26px;height:26px;background:${color};border-radius:9999px;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-size:12px;font-weight:700;color:#0F1110;border:2px solid #F3EFE6;box-shadow:0 3px 10px rgba(0,0,0,0.45);">${label}</div>`,
    className: "",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });

  return (
    <Marker position={[lat, lon]} icon={icon}>
      <Popup>{label === "S" ? "Source" : "Target"} Node: {nodeId}</Popup>
    </Marker>
  );
}

function RouteLayer({ routeResult, activeRoute }: { routeResult: any, activeRoute: string }) {
  let activeGeojson = routeResult.rerouted?.path_geojson ?? (routeResult.rerouted ? null : routeResult.baseline?.path_geojson);
  const alts = routeResult.rerouted?.alternatives || [];
  
  if (activeRoute === "alt1" && alts.length > 0) {
    activeGeojson = alts[0].path_geojson;
  } else if (activeRoute === "alt2" && alts.length > 1) {
    activeGeojson = alts[1].path_geojson;
  }


  return (
    <>
      {routeResult.baseline?.path_geojson && (
        <GeoJSON
            key={`baseline-${JSON.stringify(routeResult.baseline.path_geojson)}`}
          data={routeResult.baseline.path_geojson}
          style={{ color: "#2E9B77", weight: 4, opacity: 0.45 }}
        />
      )}
      {activeGeojson && (
        <>
          <GeoJSON
            key={`active-route-bg-${activeRoute}-${JSON.stringify(activeGeojson)}`}
            data={activeGeojson}
            style={{ color: "#0B0D0C", weight: 10, opacity: 0.8 }}
          />
          <GeoJSON
            key={`active-route-fg-${activeRoute}-${JSON.stringify(activeGeojson)}`}
            data={activeGeojson}
            style={{ color: "#F3EFE6", weight: 5, opacity: 1.0, dashArray: "10, 10" }}
          />
        </>
      )}
    </>
  );
}

function FloodLayer({ floodNodes, graphGeojson }: { floodNodes: string[], graphGeojson: GeoJSON.FeatureCollection }) {
  const map = useMap();
  useEffect(() => {
    const ids = new Set(floodNodes);
    const layer = L.geoJSON(graphGeojson, {
      filter: feature => feature.geometry.type === "Point" && ids.has(String(feature.properties?.id)),
      interactive: false,
      pointToLayer: (_, point) => L.circleMarker(point, {
        radius: 3, stroke: false, fillColor: "#5EA8C8", fillOpacity: 0.75, interactive: false
      })
    }).addTo(map);
    return () => { layer.remove(); };
  }, [map, graphGeojson, floodNodes]);
  return null;
}

function ReliefCampLayer({ reliefCamps }: { reliefCamps: Array<{ id: string; lat: number; lng: number }> }) {
  const getCampIcon = (idx: number) => L.divIcon({
    html: `<div style="padding:0 7px;height:22px;background:#2E9B77;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;color:#0F1110;border:1.5px solid #F3EFE6;box-shadow:0 2px 8px rgba(0,0,0,0.4);">C${idx + 1}</div>`,
    className: "",
    iconSize: [28, 22],
    iconAnchor: [14, 11],
  });

  return (
    <>
      {reliefCamps.map((c, i) => (
        <Marker key={`camp-${c.id}`} position={[c.lat, c.lng]} icon={getCampIcon(i)}>
          <Popup>
            <div className="text-sm font-semibold">Relief Camp {i + 1}</div>
            <div className="text-xs text-[#8F968E]">Candidate junction {c.id}</div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

// ── Cascade Animation Layer ───────────────────────────────────────────────────

function CascadeLayer({ cascadeSteps, graphGeojson }: { cascadeSteps: any[], graphGeojson: GeoJSON.FeatureCollection }) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  useEffect(() => {
    if (!cascadeSteps || cascadeSteps.length === 0) return;
    const interval = setInterval(() => {
      setCurrentStepIndex(prev => (prev + 1) % cascadeSteps.length);
    }, 1500);
    return () => clearInterval(interval);
  }, [cascadeSteps]);

  if (!cascadeSteps || cascadeSteps.length === 0) return null;

  const currentStep = cascadeSteps[currentStepIndex];
  
  const ablatedNodes = (currentStep.ablated || []).map((id: string) => {
    const f = graphGeojson.features.find((f: any) => f.properties?.id === id);
    if (!f || f.geometry.type !== "Point") return null;
    return { id, type: 'ablated', lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
  }).filter(Boolean);

  const stressedNodes = (currentStep.newly_stressed || []).map((n: any) => {
    const f = graphGeojson.features.find((f: any) => f.properties?.id === n.node_id);
    if (!f || f.geometry.type !== "Point") return null;
    return { id: n.node_id, type: 'stressed', lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
  }).filter(Boolean);

  const allNodes = [...ablatedNodes, ...stressedNodes] as { id: string, type: 'ablated' | 'stressed', lat: number, lon: number }[];

  const createPulseIcon = (type: 'ablated' | 'stressed') => {
    const color = type === 'ablated' ? '#D9534F' : '#D99B26';
    return L.divIcon({
      html: `
        <div style="position: relative; width: 24px; height: 24px;">
          <div style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border-radius: 50%; background: ${color}; opacity: 0.6; animation: cascade-pulse 1.5s infinite;"></div>
          <div style="position: absolute; top: 25%; left: 25%; width: 50%; height: 50%; border-radius: 50%; background: ${color}; border: 1px solid #F3EFE6;"></div>
        </div>
        <style>
          @keyframes cascade-pulse {
            0% { transform: scale(0.5); opacity: 0.8; }
            100% { transform: scale(2); opacity: 0; }
          }
        </style>
      `,
      className: "",
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
  };

  return (
    <>
      <div style={{ position: 'absolute', top: '12px', left: '50%', transform: 'translateX(-50%)', zIndex: 1000 }} className="bg-[#161918]/90 backdrop-blur-md border border-[#F3EFE6]/[0.1] rounded-full px-4 py-1.5 text-xs font-mono text-[#F3EFE6] flex items-center gap-2 shadow-lg">
        <span className="w-2 h-2 rounded-full bg-[#D99B26] animate-pulse"></span>
        <span>Cascade Step: <span className="text-[#D99B26] font-bold">{currentStep.iteration + 1}</span> / {cascadeSteps.length}</span>
      </div>
      {allNodes.map(n => (
        <Marker key={`${currentStepIndex}-${n.id}`} position={[n.lat, n.lon]} icon={createPulseIcon(n.type as any)}>
          <Popup>
            <div className="text-sm">
              <div className="font-semibold">{n.type === 'ablated' ? 'Ablated Node' : 'Stressed Node'}</div>
              <div>Node: {n.id}</div>
              <div className="text-xs text-gray-500">Cascade Step: {currentStep.iteration + 1}</div>
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  );
}
