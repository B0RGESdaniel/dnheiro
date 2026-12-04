"use client";

/**
 * CSS a page applies to the layout while it is on screen. Navigation keeps the previous page hidden in
 * `<Activity>` instead of unmounting it, so a `:has()` in the layout would still match it; the ref
 * cleanup runs when the page is hidden and turns the stylesheet off.
 */
export function PageStyle({ css }: { css: string }) {
  return (
    <style
      ref={(style) => {
        if (style) style.media = "";
        return () => {
          if (style) style.media = "not all";
        };
      }}
    >
      {css}
    </style>
  );
}
