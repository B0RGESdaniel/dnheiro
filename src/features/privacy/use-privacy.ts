"use client";

import { useSyncExternalStore } from "react";
import { PRIVACY_CLASS } from "./privacy";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/**
 * Whether privacy mode is on, for text built in the client after an interaction (chart tooltips).
 * What is on the page at load uses `<Money>`, which needs no state.
 */
export function usePrivacy() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains(PRIVACY_CLASS),
    () => false,
  );
}
