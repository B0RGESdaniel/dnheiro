"use client";

import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

// Two contexts: the page only takes the (stable) setter, so filling the spot never re-renders it.
const NodeContext = createContext<ReactNode>(null);
const SetContext = createContext<Dispatch<SetStateAction<ReactNode>> | null>(null);

/**
 * A spot in the top bar before the page title that the page's client content fills (Transações'
 * "select the page"). Unlike the @header slot it can hold state that lives in the page.
 */
export function HeaderLeadProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<ReactNode>(null);
  return (
    <SetContext value={setNode}>
      <NodeContext value={node}>{children}</NodeContext>
    </SetContext>
  );
}

export function HeaderLead() {
  return useContext(NodeContext);
}

/** Puts `node` before the title while the caller is mounted (and visible: hidden pages run their cleanups). */
export function useHeaderLead(node: ReactNode) {
  const setNode = useContext(SetContext);
  useEffect(() => {
    if (!setNode) return;
    setNode(node);
    return () => setNode(null);
  }, [setNode, node]);
}
