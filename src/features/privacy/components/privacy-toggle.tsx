"use client";

import { Eye, EyeOff } from "lucide-react";
import { useEffect } from "react";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { PRIVACY_CLASS, PRIVACY_KEY } from "../privacy";

function toggle() {
  const on = document.documentElement.classList.toggle(PRIVACY_CLASS);
  try {
    localStorage.setItem(PRIVACY_KEY, on ? "1" : "0");
  } catch {
    // Private browsing without storage: the mode still holds until the page reloads.
  }
}

/** Hides every amount (⌥H). The icon and label come from the `privacy` class, like the theme toggle. */
export function PrivacyToggle() {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // `code`, not `key`: on a Mac ⌥H types "˙".
      if (event.code === "KeyH" && event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
        event.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <SidebarMenuButton type="button" onClick={toggle} tooltip="Esconder ou mostrar valores (⌥H)">
      <EyeOff className="privacy:hidden" aria-hidden />
      <Eye className="hidden privacy:block" aria-hidden />
      <span className="privacy:hidden">Esconder valores</span>
      <span className="hidden privacy:inline">Mostrar valores</span>
    </SidebarMenuButton>
  );
}

/** The same toggle as a row of the phone's Mais sheet, with a switch drawn from the `privacy` class. ⌥H stays with the sidebar's. */
export function PrivacyRow({ className }: { className: string }) {
  return (
    <button type="button" onClick={toggle} className={className}>
      <EyeOff className="privacy:hidden" aria-hidden />
      <Eye className="hidden privacy:block" aria-hidden />
      <span className="privacy:hidden">Esconder valores</span>
      <span className="hidden privacy:inline">Mostrar valores</span>
      <span aria-hidden className="relative ml-auto h-6.5 w-10.5 shrink-0 rounded-full bg-input transition-colors privacy:bg-primary motion-reduce:transition-none">
        <span className="absolute top-0.5 left-0.5 size-5.5 rounded-full bg-foreground transition-transform privacy:translate-x-4 motion-reduce:transition-none" />
      </span>
    </button>
  );
}
