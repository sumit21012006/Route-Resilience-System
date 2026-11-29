import { cn } from "@/lib/utils";

interface BadgeProps {
  children: React.ReactNode;
  variant?: "default" | "danger" | "warning" | "success" | "muted";
  className?: string;
}

const VARIANTS = {
  default: "bg-[#D99B26]/10 text-[#D99B26] border-[#D99B26]/30",
  danger:  "bg-[#D9534F]/10 text-[#D9534F] border-[#D9534F]/30",
  warning: "bg-[#E09F3E]/10 text-[#E09F3E] border-[#E09F3E]/30",
  success: "bg-[#2E9B77]/15 text-[#4DC49C] border-[#2E9B77]/35",
  muted:   "bg-[#1E2320] text-[#8F968E] border-[#2A2F2C]",
};

export function Badge({ children, variant = "default", className }: BadgeProps) {
  return (
    <span className={cn(
      "inline-flex items-center px-2 py-0.5 rounded-sm text-xs font-mono border",
      VARIANTS[variant],
      className,
    )}>
      {children}
    </span>
  );
}
