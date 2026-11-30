import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string | number;
  sub?: string;
  color?: "accent" | "danger" | "warning" | "success" | "muted";
  className?: string;
}

const COLORS = {
  accent:  "text-[#D99B26]",
  danger:  "text-[#D9534F]",
  warning: "text-[#E09F3E]",
  success: "text-[#4DC49C]",
  muted:   "text-[#8F968E]",
};

export function MetricCard({ label, value, sub, color = "accent", className }: MetricCardProps) {
  return (
    <div className={cn("surface-glass rounded-3xl p-5", className)}>
      <div className="text-xs text-[#8F968E] mb-1.5 font-body">{label}</div>
      <div className={cn("font-mono text-2xl font-semibold tabular-nums", COLORS[color])}>{value}</div>
      {sub && <div className="text-xs text-[#8F968E] mt-1">{sub}</div>}
    </div>
  );
}
