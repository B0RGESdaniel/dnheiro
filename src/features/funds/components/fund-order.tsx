"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useTransition } from "react";
import { moveFund } from "../actions";

/** The fund's place in line with ▲▼ to move it. */
export function FundOrder({ id, name, position, last }: { id: string; name: string; position: number; last: boolean }) {
  const [pending, startTransition] = useTransition();
  const move = (direction: "up" | "down") => startTransition(async () => void (await moveFund(id, direction)));
  return (
    <span className="flex flex-col items-center gap-0.5">
      <button
        type="button"
        aria-label={`Subir ${name} na fila`}
        disabled={pending || position === 1}
        onClick={() => move("up")}
        className="text-faint hover:text-primary disabled:invisible"
      >
        <ChevronUp aria-hidden className="size-3.5" />
      </button>
      <span className="grid size-5.5 place-items-center rounded-full bg-brand-soft text-xs font-medium text-primary">{position}</span>
      <button
        type="button"
        aria-label={`Descer ${name} na fila`}
        disabled={pending || last}
        onClick={() => move("down")}
        className="text-faint hover:text-primary disabled:invisible"
      >
        <ChevronDown aria-hidden className="size-3.5" />
      </button>
    </span>
  );
}
