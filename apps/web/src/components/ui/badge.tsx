import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * برچسب — «پیل» اپل.
 *
 * در HIG برچسب‌های وضعیت، پُررنگِ توپُر نیستند: یک ته‌رنگِ کم‌اشباع با متنِ
 * هم‌خانواده. توپُر فقط برای شمارنده‌های اعلان می‌ماند. بنابراین همه‌ی
 * گونه‌ها ته‌رنگی‌اند و اندازه‌شان یک پله کوچک‌تر از متنِ بدنه است.
 */
const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap transition-colors [&>svg]:pointer-events-none [&>svg]:size-3.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
  {
    variants: {
      variant: {
        default: "bg-[var(--apple-blue-tint)] text-primary",
        secondary: "bg-muted text-muted-foreground",
        destructive: "bg-[var(--apple-red-tint)] text-destructive",
        success: "bg-[var(--apple-green-tint)] text-success",
        warning: "bg-[var(--apple-orange-tint)] text-warning",
        outline:
          "border-[var(--separator-strong)] bg-transparent text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span"

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
