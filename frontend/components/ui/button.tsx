import { cn } from "@/lib/utils";
import { forwardRef } from "react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

const VARIANTS = {
  primary:   "bg-[#D99B26] text-[#0F1110] hover:bg-[#E5AC3B] font-semibold shadow-[0_6px_20px_-6px_rgba(217,155,38,0.5)]",
  secondary: "bg-[#F3EFE6]/[0.06] text-[#F3EFE6] hover:bg-[#F3EFE6]/[0.11] backdrop-blur-sm",
  danger:    "bg-[#D9534F]/15 text-[#F28B88] hover:bg-[#D9534F]/25",
  ghost:     "text-[#8F968E] hover:text-[#F3EFE6] hover:bg-[#F3EFE6]/[0.05]",
};

const SIZES = {
  sm: "px-3.5 py-1.5 text-xs rounded-full",
  md: "px-5 py-2.5 text-sm rounded-full",
  lg: "px-6 py-3 text-sm rounded-full",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading, disabled, children, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-body transition-all active:scale-[0.98]",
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
