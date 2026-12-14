"use client";

import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/** The app's toasts: dark only, bottom center (clear of the detail panel), one at a time. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-center"
      visibleToasts={1}
      // Above the tab bar and the home indicator on the phone (the viewport is `cover`); sonner's mobile
      // offset stops at 600px, the tab bar at 768px, so both offsets read the same variable.
      offset={{ bottom: "max(24px, calc(var(--bottom-chrome) + 12px))" }}
      mobileOffset={{ bottom: "calc(var(--bottom-chrome) + 12px)" }}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast: "!gap-4 !border-input !shadow-lg",
          title: "!text-sm !font-normal",
          description: "!text-[13px] !text-muted-foreground",
          actionButton:
            "!h-8 !rounded-md !bg-muted !px-3 !text-[13px] !font-medium !text-foreground hover:!bg-input",
          error: "!text-negative",
        },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--input)",
          "--border-radius": "var(--radius)",
          // A modal (the panel sheet on the phone) turns pointer events off on <body>; the toaster inherits it
          // and Desfazer stops answering.
          pointerEvents: "auto",
        } as CSSProperties
      }
      {...props}
    />
  );
}
