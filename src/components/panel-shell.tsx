"use client";

import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

/** Below lg the panel opens over the list; above it, it is a column on the right (or over Início). */
const BELOW_LG = "(width < 64rem)";

const column = (open: boolean, overlay: boolean) =>
  `flex flex-col bg-card max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:h-[92dvh] max-lg:pb-[env(safe-area-inset-bottom)] max-lg:rounded-t-2xl max-lg:border max-lg:border-border max-lg:shadow-xl lg:fixed lg:inset-y-0 lg:right-0 lg:z-20 lg:w-(--detail-panel) lg:border-l lg:border-border ${open ? "" : "max-lg:hidden"} ${overlay ? "lg:shadow-xl" : ""}`;

type Props = {
  open: boolean;
  label: string;
  overlay: boolean;
  /** How the sheet closes on the phone (tap outside, Esc): a callback, or the URL without the selection. */
  onClose?: () => void;
  closeHref?: string;
  children: ReactNode;
};

/**
 * The detail panel's container. From lg a column on the right; below lg, while something is open, a modal
 * sheet from the bottom (92% of the height, over the tab bar): backdrop, Esc, focus kept inside, the page
 * behind doesn't scroll. Before hydration it is the column's fixed bottom sheet, which looks the same.
 */
export function PanelShell({ open, label, overlay, onClose, closeHref, children }: Props) {
  const belowLg = useMediaQuery(BELOW_LG);
  const router = useRouter();

  if (!(belowLg && open && (onClose || closeHref)))
    return (
      <aside aria-label={label} className={column(open, overlay)}>
        {children}
      </aside>
    );

  function close() {
    if (onClose) onClose();
    else if (closeHref) router.push(closeHref, { scroll: false });
  }

  return (
    <Dialog.Root open onOpenChange={(next) => !next && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none" />
        <Dialog.Content
          aria-describedby={undefined}
          // The sheet takes focus itself: focusing its first control would open a select or the keyboard.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus();
          }}
          // A toast's Desfazer is not a click outside.
          onPointerDownOutside={(event) => {
            if (event.target instanceof Element && event.target.closest("[data-sonner-toaster]")) event.preventDefault();
          }}
          className="fixed inset-x-0 bottom-0 z-50 flex h-[92dvh] flex-col rounded-t-2xl border border-b-0 border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=open]:duration-300 motion-reduce:animate-none"
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          <div aria-hidden className="mx-auto mt-2 h-1.25 w-9 shrink-0 rounded-full bg-input" />
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
