"use client";

import { useState } from "react";
import { generateReport } from "@/lib/api";

const REPORT_SECTIONS = [
  { id: "Global Resilience Score", label: "Network connectivity", desc: "Measured junction counts and connected network share" },
  { id: "Disaster Progression Timeline", label: "Disaster Progression Timeline", desc: "Day-by-day cascade and recovery modeling" },
];

export default function ReportsPage() {
  const [selectedSections, setSelectedSections] = useState<string[]>(
    REPORT_SECTIONS.map(s => s.id)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSection = (id: string) => {
    setSelectedSections(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  };

  const handleDownload = async () => {
    if (selectedSections.length === 0) {
      setError("Please select at least one section to include in the report.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const blob = await generateReport("Study area", selectedSections);

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Road_network_report.pdf";
      document.body.appendChild(a);
      a.click();

      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F1110] p-6 md:p-8 text-[#F3EFE6]">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="border-b border-[#2A2F2C] pb-6">
          <div className="font-mono text-xs text-[#D99B26] tracking-[0.2em] uppercase mb-2">
            06 / Dispatch &amp; Export
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[#F3EFE6]">
            Situation Reports
          </h1>
          <p className="text-[#8F968E] text-sm mt-1">
            Compile and export PDF survey bulletins from current graph telemetry and timeline models.
          </p>
        </div>

        {error && (
          <div className="bg-[#D9534F]/10 border border-[#D9534F]/40 rounded-sm p-4 text-[#F28B88] text-xs font-mono">
            {error}
          </div>
        )}

        <div className="bg-[#161918] border border-[#2A2F2C] rounded-sm overflow-hidden">
          <div className="p-6 border-b border-[#2A2F2C]">
            <h2 className="font-display text-xl font-medium text-[#F3EFE6] mb-4">Report Configuration</h2>

            <div className="space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-[0.16em] text-[#8F968E]">
                Include Sections
              </h3>

              <div className="space-y-2">
                {REPORT_SECTIONS.map((section, idx) => {
                  const isSelected = selectedSections.includes(section.id);
                  return (
                    <button
                      type="button"
                      key={section.id}
                      onClick={() => toggleSection(section.id)}
                      className={`w-full text-left flex items-start gap-3 p-4 rounded-sm border transition-colors ${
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
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-medium text-sm ${isSelected ? "text-[#F3EFE6]" : "text-[#C7C2B6]"}`}>
                            {section.label}
                          </span>
                          <span className="font-mono text-[11px] text-[#8F968E]">SEC-0{idx + 1}</span>
                        </div>
                        <div className="text-xs text-[#8F968E] mt-1">{section.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Future Scope */}
            <div className="mt-8 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-[0.16em] text-[#8F968E]">
                Future Scope (Disabled)
              </h3>

              <div className="flex items-start gap-3 p-4 rounded-sm border border-[#D9534F]/25 bg-[#D9534F]/5 opacity-70">
                <div className="mt-0.5 w-4 h-4 rounded-sm border border-[#D9534F]/60 flex items-center justify-center font-mono text-[10px] text-[#F28B88] shrink-0">
                  -
                </div>
                <div>
                  <div className="font-medium text-sm text-[#F28B88] line-through">
                    Multi-City Benchmarking
                  </div>
                  <div className="text-xs text-[#8F968E] mt-1">
                    Deferred outside the single-city road network scope.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 bg-[#0B0D0C] flex flex-wrap justify-between items-center gap-4">
            <div className="text-xs text-[#8F968E] font-mono">
              Target AOI: <span className="text-[#F3EFE6]">Loaded road network</span>
            </div>

            <button
              onClick={handleDownload}
              disabled={loading || selectedSections.length === 0}
              className="px-6 py-2.5 bg-[#D99B26] text-[#0F1110] font-mono text-xs font-semibold uppercase tracking-wider rounded-sm hover:bg-[#E0A93E] transition-colors disabled:opacity-50"
            >
              {loading ? "Generating PDF..." : "Generate Report"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
