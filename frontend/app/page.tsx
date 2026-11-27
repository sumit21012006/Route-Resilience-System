"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Map, ScanLine } from "lucide-react";
import { getGraphSource, type GraphSourceResponse } from "@/lib/api";
import evaluation from "../public/road-pilot/evaluation.json";

export default function DashboardPage() {
  const [graph, setGraph] = useState<GraphSourceResponse["analysis_graph"]>(null);
  const [status, setStatus] = useState("Checking road network…");
  useEffect(() => {
    getGraphSource().then(r => {
      setGraph(r.analysis_graph);
      setStatus(r.analysis_graph ? "Loaded road network" : "Road network unavailable");
    }).catch(e => setStatus(e.message));
  }, []);
  return <div className="min-h-screen bg-[#101721] px-4 py-8 text-slate-100 sm:px-8 lg:px-12">
    <div className="mx-auto max-w-6xl space-y-7">
      <div className="flex items-center gap-3 border-b border-slate-700 pb-4">
        <Map className="text-teal-300" size={22} /><span className="font-semibold">Route Resilience</span>
      </div>
      <section className="grid gap-7 rounded-2xl border border-slate-700 bg-[#172330] p-6 lg:grid-cols-[1.15fr_1fr] lg:p-9">
        <div className="my-auto">
          <h1 className="max-w-xl font-display text-4xl font-semibold leading-tight md:text-5xl">Can the journey still be made?</h1>
          <p className="my-5 max-w-lg text-base leading-relaxed text-slate-300">Choose a trip on the mapped road network. Close a junction or apply a terrain-based flood scenario to see which route remains.</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/simulate" className="inline-flex items-center gap-2 rounded-lg bg-teal-300 px-4 py-3 font-semibold text-slate-950">Compare routes <ArrowRight size={17} /></Link>
            <Link href="/map" className="rounded-lg border border-slate-500 px-4 py-3">Explore the map</Link>
          </div>
        </div>
        <div className="rounded-xl border border-slate-600 bg-slate-950/60 p-5">
          <h2 className="mb-4 text-sm text-teal-200" role="status">{status}</h2>
          {graph && <>
            <dl className="grid grid-cols-2 gap-4 border-y border-slate-700 py-5">
              <div><dt className="text-sm text-slate-400">Junctions</dt><dd className="text-3xl font-semibold">{graph.nodes.toLocaleString()}</dd></div>
              <div><dt className="text-sm text-slate-400">Road segments</dt><dd className="text-3xl font-semibold">{graph.edges.toLocaleString()}</dd></div>
            </dl>
            <p className="mt-4 text-sm text-slate-300">OpenStreetMap drive network</p>
            {graph.aoi_bbox && <p className="mt-1 font-mono text-xs text-slate-400">{graph.aoi_bbox.south}°, {graph.aoi_bbox.west}° to {graph.aoi_bbox.north}°, {graph.aoi_bbox.east}°</p>}
            <p className="mt-2 font-mono text-xs text-slate-400">Graph {graph.fingerprint.slice(0, 16)}</p>
          </>}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-700 bg-slate-900/70 p-6">
        <div className="flex items-center gap-3"><ScanLine className="text-teal-300" /><h2 className="text-2xl font-semibold">Road extraction under review</h2></div>
        <p className="mb-4 mt-2 text-sm text-slate-300">A held-out Paris image shows where the trained U-Net finds roads and where it misses them. White pixels mark roads.</p>
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {[["tile", "Satellite image"], ["reference", "Reference roads"], ["prediction", "Model prediction"]].map(([file, label]) => <figure key={file}>
            <img src={`/road-pilot/${file}.png`} alt={label + " for " + evaluation.example} className="aspect-square max-h-56 w-full rounded-lg border border-slate-700 bg-black object-contain" />
            <figcaption className="mt-2 text-sm text-slate-300">{label}</figcaption></figure>)}
        </div>
        <p className="mt-4 text-sm text-slate-300">Across {evaluation.test_tiles} held-out tiles, the model recovered {(evaluation.recall * 100).toFixed(1)}% of labeled road pixels. This pilot requires human review.</p>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm"><Link className="font-semibold text-teal-300" href="/explain">Run a tile through the model →</Link>
          <a href={evaluation.source} className="text-slate-400 underline">SpaceNet 3 · {evaluation.license}</a></div>
      </section>
    </div>
  </div>;
}
