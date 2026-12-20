"use client"

import type { CSSProperties, ReactNode } from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CheckIcon, InfoIcon, TriangleAlertIcon, XIcon, Loader2Icon } from "lucide-react"

import { cn } from "@/lib/utils"

// Notifications that stand out on the bright app: a dark, rounded card (a light
// one in dark mode) with the message in clear 14px text and a round coloured
// icon for its kind — green done, blue info, amber warning, red error. Top
// centre, just under the header, clear of the quotation's Copy reply button and
// the package bar along the bottom. They fade out on their own after a few
// seconds (or close with ×), at most two at a time, and sit below menus and
// dialogs (z-index 40) so they never cover an open dropdown's options.
//
// Sonner's own styles use attribute selectors, so most overrides below need
// the important (!) modifier to win.

function ToastIcon({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className={cn("flex size-7 items-center justify-center rounded-full shadow-sm", className)}>
      {children}
    </span>
  )
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system", resolvedTheme } = useTheme()
  const dark = resolvedTheme === "dark"

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="top-center"
      offset={{ top: 84 }}
      mobileOffset={{ top: 68 }}
      duration={3500}
      visibleToasts={2}
      closeButton
      gap={8}
      icons={{
        success: (
          <ToastIcon className="bg-success text-white">
            <CheckIcon className="size-4" strokeWidth={3} />
          </ToastIcon>
        ),
        info: (
          <ToastIcon className="bg-primary text-primary-foreground">
            <InfoIcon className="size-4" strokeWidth={2.5} />
          </ToastIcon>
        ),
        warning: (
          <ToastIcon className="bg-warning text-[oklch(0.3_0.06_70)]">
            <TriangleAlertIcon className="size-4" strokeWidth={2.5} />
          </ToastIcon>
        ),
        error: (
          <ToastIcon className="bg-destructive text-white">
            <XIcon className="size-4" strokeWidth={3} />
          </ToastIcon>
        ),
        loading: (
          <ToastIcon className="bg-current/15">
            <Loader2Icon className="size-4 animate-spin" />
          </ToastIcon>
        ),
      }}
      style={
        {
          "--normal-bg": dark ? "oklch(0.97 0.006 260)" : "oklch(0.24 0.035 264)",
          "--normal-text": dark ? "oklch(0.2 0.03 264)" : "oklch(0.99 0 0)",
          "--normal-border": dark ? "oklch(1 0 0 / 0.7)" : "oklch(1 0 0 / 0.08)",
          "--toast-muted": dark ? "oklch(0.45 0.02 264)" : "oklch(1 0 0 / 0.72)",
          "--border-radius": "16px",
          "--width": "380px",
          zIndex: 40,
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "cn-toast !items-center !gap-3 !py-3 !pr-11 !pl-3.5 !shadow-[0_22px_48px_-16px_oklch(0.18_0.05_264/0.55),0_4px_12px_-4px_oklch(0.18_0.05_264/0.25)]",
          icon: "!m-0 !size-7 shrink-0 [&_svg]:!m-0",
          content: "min-w-0 gap-0.5",
          title: "!text-[14px] !font-semibold !leading-snug tracking-[-0.005em]",
          description: "!text-[color:var(--toast-muted)] !text-[12.5px] !leading-snug line-clamp-2",
          closeButton:
            "!top-1/2 !right-2.5 !left-auto !size-7 !-translate-y-1/2 ![transform:none] !border-0 !bg-transparent !text-current opacity-60 transition-opacity hover:!bg-current/10 hover:opacity-100 focus-visible:opacity-100",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
