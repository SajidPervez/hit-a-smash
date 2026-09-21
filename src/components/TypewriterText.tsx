"use client";

import { useEffect, useState } from "react";

const TYPE_INTERVAL_MS = 35;

/**
 * Types `text` character by character with a blinking caret. Screen readers
 * get the full sentence immediately via a visually-hidden copy; users with
 * reduced-motion preferences skip the animation entirely.
 */
export default function TypewriterText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const [visibleCount, setVisibleCount] = useState(0);
  const done = visibleCount >= text.length;

  useEffect(() => {
    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    if (media?.matches) {
      // Skip the animation; deferred a frame to avoid a cascading render.
      const frame = requestAnimationFrame(() => setVisibleCount(text.length));
      return () => cancelAnimationFrame(frame);
    }

    let shown = 0;
    const timer = setInterval(() => {
      shown += 1;
      setVisibleCount(shown);
      if (shown >= text.length) clearInterval(timer);
    }, TYPE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [text]);

  return (
    <p className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, visibleCount)}
        {!done && (
          <span className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.15em] animate-pulse bg-current" />
        )}
      </span>
    </p>
  );
}
