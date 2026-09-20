"use client";

import confetti from "canvas-confetti";

const BRAND_COLORS = ["#5b7fff", "#f2b705", "#4ade80", "#ff4d4d", "#f2f4f8"];

/**
 * Celebration burst for the recorder when their fresh score entry decides a
 * match in their favor. Skipped entirely for reduced-motion users.
 */
export function fireWinConfetti(): void {
  if (typeof window === "undefined") return;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }

  const base: confetti.Options = {
    colors: BRAND_COLORS,
    disableForReducedMotion: true,
    zIndex: 9999,
  };

  // Center burst...
  confetti({
    ...base,
    particleCount: 90,
    spread: 75,
    startVelocity: 42,
    origin: { y: 0.6 },
  });

  // ...then two side cannons for a second.
  const end = Date.now() + 1100;
  (function frame() {
    confetti({
      ...base,
      particleCount: 3,
      angle: 60,
      spread: 60,
      origin: { x: 0, y: 0.7 },
    });
    confetti({
      ...base,
      particleCount: 3,
      angle: 120,
      spread: 60,
      origin: { x: 1, y: 0.7 },
    });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}

/** "A" if the user is a member of entrant A, "B" for entrant B, else null. */
export function sideForUser(
  isOnSideA: boolean,
  isOnSideB: boolean,
): "A" | "B" | null {
  if (isOnSideA) return "A";
  if (isOnSideB) return "B";
  return null;
}
