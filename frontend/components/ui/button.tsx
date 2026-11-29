import { cn } from "@/lib/utils";
import { forwardRef } from "react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

const VARIANTS = {
  primary:   "bg-[#D99B26] text-[#0F1110] hover:bg-[#E5AC3B] font-semibold",
  secondary: "bg-[#1E2320] text-[#F3EFE6] hover:bg-[#272D29] border border-[#2A2F2C]",
  danger:    "bg-[#D9534F]/15 text-[#F28B88] hover:bg-[#D9534F]/25 border border-[#D9534F]/35",
  ghost:     "text-[#8F968E] hover:text-[#F3EFE6] hover:bg-[#1E2320]",
};

const SIZES = {
  sm: "px-3 py-1.5 text-xs rounded-sm",
  md: "px-4 py-2 text-sm rounded-sm",
  lg: "px-5 py-2.5 text-sm rounded-sm",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading, disabled, children, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-body transition-colors",
        "disabled:opacity-40 disabled:cursor-not-allowed",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading && (
        <span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
      )}
      {children}
    </button>
  ),
);
Button.displayName = "Button";
