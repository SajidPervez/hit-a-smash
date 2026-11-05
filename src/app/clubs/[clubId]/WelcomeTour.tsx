"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * One-time spotlight tour of the club dashboard, shown right after the
 * skill-level onboarding step (see design_handoff_onboarding_tour). The steps
 * anchor to real elements of the page via `data-tour-anchor` attributes; a
 * step whose anchor is missing (e.g. the invite code only exists for admins)
 * is dropped automatically.
 *
 * Shown when the signed-in user has no `tourCompletedAt` yet — the page only
 * renders this component then, and finishing or skipping persists the flag.
 */

type TourStep = {
  anchor: string;
  title: string;
  body: string;
};

const ADMIN_STEPS: TourStep[] = [
  {
    anchor: "invite-code",
    title: "Your invite code lives here",
    body: "Share it with your crew — each joiner picks their own skill level. Tournaments unlock once the club has 4 active members.",
  },
  {
    anchor: "tournaments",
    title: "Tournaments start here",
    body: "Create one when the club is ready. Members enroll themselves, you finalize, and entrants are seeded by skill automatically.",
  },
  {
    anchor: "members",
    title: "Members and skill levels",
    body: "Every member's skill level is listed here. You can adjust anyone's level at any time — changes only affect future tournaments.",
  },
];

const MEMBER_STEPS: TourStep[] = [
  {
    anchor: "members",
    title: "You're all set",
    body: "Your skill level seeds balanced pairings for every tournament. You can change it here later — changes only affect future tournaments.",
  },
  {
    anchor: "tournaments",
    title: "Where tournaments live",
    body: "When one opens for enrollment, enroll yourself with one tap. An admin then finalizes to seed balanced teams.",
  },
];

const HOLE_PAD = 6;
const TIP_GAP = 12;
const TIP_MAX_WIDTH = 340;

type Rect = { top: number; left: number; width: number; height: number };

export default function WelcomeTour({ role }: { role: "ADMIN" | "MEMBER" }) {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [finished, setFinished] = useState(false);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipSize, setTipSize] = useState<{ width: number; height: number }>({
    width: TIP_MAX_WIDTH,
    height: 150,
  });

  const finish = useCallback(() => {
    // Fire-and-forget: the tour hides immediately; if the POST fails the tour
    // reappears on the next visit, which is the safer failure mode.
    void fetch("/api/user/tour-complete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }).catch(() => {});
    setFinished(true);
  }, []);

  // Resolve the step list once on the client — anchors only exist in the DOM.
  // State updates happen inside rAF callbacks, not synchronously in the
  // effect body (react-hooks/set-state-in-effect).
  useEffect(() => {
    const candidates = role === "ADMIN" ? ADMIN_STEPS : MEMBER_STEPS;
    const raf = requestAnimationFrame(() => {
      const present = candidates.filter((candidate) =>
        document.querySelector(`[data-tour-anchor="${candidate.anchor}"]`),
      );
      if (present.length === 0) {
        // Nothing to point at (unexpected layout) — never trap the user.
        finish();
        return;
      }
      setSteps(present);
    });
    return () => cancelAnimationFrame(raf);
  }, [role, finish]);

  const step = steps?.[index];

  // Bring the current anchor into view and track its position (resize + any
  // scroll, capture so inner scrollers count too); also measure the tooltip
  // so it can flip above the target when there's no room below.
  useEffect(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour-anchor="${step.anchor}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });

    const update = () => {
      const r = el.getBoundingClientRect();
      setTargetRect({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
      });
      const tip = tipRef.current;
      if (tip) {
        setTipSize({ width: tip.offsetWidth, height: tip.offsetHeight });
      }
    };
    const raf = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [step]);

  if (finished || !steps || !step) {
    return null;
  }

  const isLast = index === steps.length - 1;

  const holeStyle = targetRect
    ? {
        top: targetRect.top - HOLE_PAD,
        left: targetRect.left - HOLE_PAD,
        width: targetRect.width + HOLE_PAD * 2,
        height: targetRect.height + HOLE_PAD * 2,
      }
    : { display: "none" };

  let tipStyle: React.CSSProperties = { visibility: "hidden" };
  if (targetRect) {
    const belowTop = targetRect.top + targetRect.height + TIP_GAP;
    const aboveTop = targetRect.top - tipSize.height - TIP_GAP;
    const fitsBelow = belowTop + tipSize.height <= window.innerHeight;
    const left = Math.min(
      Math.max(targetRect.left, 16),
      Math.max(16, window.innerWidth - tipSize.width - 16),
    );
    tipStyle = {
      top: (fitsBelow ? belowTop : Math.max(16, aboveTop)),
      left,
      width: Math.min(TIP_MAX_WIDTH, window.innerWidth - 32),
      visibility: "visible",
    };
  }

  return (
    <div role="dialog" aria-label="Quick tour">
      {/* The hole frames the target; its huge spread dims everything else. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-50 rounded-xl border-2 border-primary shadow-[0_0_0_9999px_rgba(5,7,12,0.72),0_0_30px_rgba(91,127,255,0.35)] transition-all duration-200"
        style={holeStyle}
      />
      <div
        ref={tipRef}
        className="fixed z-50 rounded-xl border border-foreground/15 bg-elevated p-4 shadow-[0_16px_40px_rgba(0,0,0,0.6)]"
        style={tipStyle}
      >
        <p className="eyebrow text-primary">
          QUICK TOUR · {index + 1} OF {steps.length}
        </p>
        <h2 className="mt-1 font-heading text-base font-semibold">
          {step.title}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {step.body}
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={finish}>
            Skip
          </Button>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                Back
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => (isLast ? finish() : setIndex(index + 1))}
            >
              {isLast ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
