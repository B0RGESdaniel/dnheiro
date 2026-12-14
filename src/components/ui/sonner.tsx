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
      // Above the home indicator on the phone (the viewport is `cover`).
      mobileOffset={{ bottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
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
        } as CSSProperties
      }
      {...props}
    />
  );
}
