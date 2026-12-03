import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * ورودی متن — فیلدِ اپل.
 *
 * گوشه‌ی ۱۰px (نه قرصی: در HIG فقط دکمه‌ها قرصی‌اند)، پس‌زمینه‌ی سطح، خطِ
 * مویی و حلقه‌ی فوکوسِ آبی ۳px. متنِ راهنما با رنگ Label 2.
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 w-full min-w-0 rounded-[10px] border border-[var(--separator-strong)] bg-card px-3 py-1 text-sm shadow-xs",
        "transition-[border-color,box-shadow] duration-150 outline-none",
        "placeholder:text-muted-foreground/80",
        "file:text-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium",
        "selection:bg-primary selection:text-primary-foreground",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20",
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Input }
