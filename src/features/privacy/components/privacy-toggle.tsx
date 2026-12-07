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
