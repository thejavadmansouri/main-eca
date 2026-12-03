import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * دکمه‌ی Apple HIG.
 *
 * سه قاعده‌ی HIG که این‌جا رعایت شده:
 *   ۱. شکل: دکمه‌های برجسته (Filled) قرصی‌اند؛ برجستگی از رنگ می‌آید نه از سایه.
 *   ۲. وزن: فونت ۱۳px با وزن ۵۰۰ — نه Bold. سلسله‌مراتب با رنگ و اندازه ساخته
 *      می‌شود، نه با ضخامتِ حروف.
 *   ۳. لمس: فشردن، مقیاسِ ۰٫۹۷ می‌دهد. این تنها «بازخورد حرکت»ِ مجاز است؛
 *      دکمه‌ها بالا نمی‌پرند.
 */
const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full",
    "text-[13px] font-medium leading-none",
    "transition-[background-color,color,box-shadow,transform] duration-150",
    "active:scale-[0.97]",
    "disabled:pointer-events-none disabled:opacity-40",
    "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
    "aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-xs hover:bg-[var(--apple-blue-hover)]",
        destructive:
          "bg-destructive text-destructive-foreground shadow-xs hover:brightness-110",
        outline:
          "border border-[var(--separator)] bg-card text-foreground shadow-xs hover:bg-muted",
        secondary:
          "bg-muted text-foreground hover:bg-secondary",
        ghost:
          "text-foreground hover:bg-[var(--fill-quaternary)]",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 gap-1 px-3 text-xs",
        lg: "h-10 px-5 text-[14px]",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
