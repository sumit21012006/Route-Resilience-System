import { cn } from "@/lib/utils";

interface BadgeProps {
  children: React.ReactNode;
  variant?: "default" | "danger" | "warning" | "success" | "muted";
  className?: string;
}

const VARIANTS = {
  default: "bg-[#D99B26]/12 text-[#D99B26]",
  danger:  "bg-[#D9534F]/14 text-[#F28B88]",
  warning: "bg-[#E09F3E]/14 text-[#E09F3E]",
  success: "bg-[#2E9B77]/16 text-[#4DC49C]",
  muted:   "bg-[#F3EFE6]/[0.06] text-[#8F968E]",
};

export function Badge({ children, variant = "default", className }: BadgeProps) {
  return (
    <span className={cn(
      "inline-flex items-center px-3 py-1 rounded-full text-xs font-body font-medium",
      VARIANTS[variant],
      className,
    )}>
      {children}
    </span>
  );
}
