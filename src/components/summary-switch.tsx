"use client";

import { useState, type ReactNode } from "react";
import { SEGMENTED, segment } from "./gauge-summary";

/** A summary card whose body switches between views kept on the client (Recorrentes / Parcelas). */
export function SummarySwitch({ label, views }: { label: string; views: { label: string; content: ReactNode }[] }) {
  const [current, setCurrent] = useState(0);
  return (
    <section aria-label={label} className="card relative pt-12">
      <div role="group" aria-label="Ver" className={`absolute top-3 right-3 ${SEGMENTED}`}>
        {views.map((view, i) => (
          <button key={view.label} type="button" aria-pressed={i === current} onClick={() => setCurrent(i)} className={segment(i === current)}>
            {view.label}
          </button>
        ))}
      </div>
      {views[current]?.content}
    </section>
  );
}
