import type { ReactNode } from "react";

/**
 * The root of every @header page that renders something. On navigation Next lets one segment handle the scroll,
 * the first whose top-level nodes have a box; the slot comes before `<main>`, and its actions sit in the sticky
 * header, always "in view", so it would take the turn and the page would never scroll to the top (on iOS the
 * tab bar then jumps as the new page lays out). `display: contents` has no box: the page's segment scrolls.
 */
export function HeaderActions({ children }: { children: ReactNode }) {
  return <div className="contents">{children}</div>;
}
