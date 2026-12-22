import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon, NetworkIcon, WrenchIcon } from "lucide-react";

import { GITHUB_URL, LIVE_APP_URL } from "@/lib/brand";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DEMO_VIDEO, MCP_CHAT, SHOT_SIZE, type Screenshot } from "./content";

/** lucide dropped brand marks, so the GitHub logo is drawn inline. */
export function GithubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
      className={cn("size-4", className)}
    >
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

/** The landing page's calls to action: the free tool, the live app, the source. */
export function CtaLinks({
  className,
  size = "lg",
}: {
  className?: string;
  size?: "default" | "lg";
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <Link
        href="/badminton-bracket-generator"
        className={buttonVariants({ size, variant: "outline" })}
      >
        <NetworkIcon />
        Free bracket generator
      </Link>
      {/* Straight to sign-in: the bare domain is this landing page itself
          for anyone signed out. */}
      <a href={`${LIVE_APP_URL}/login`} className={buttonVariants({ size })}>
        Open the live app
        <ArrowRightIcon data-icon="inline-end" />
      </a>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noreferrer"
        className={buttonVariants({ size, variant: "outline" })}
      >
        <GithubIcon />
        View source on GitHub
      </a>
    </div>
  );
}

/**
 * Looping, muted walkthrough of the app. People who ask for reduced motion
 * get the still poster instead of an autoplaying video.
 */
export function DemoVideo({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-black/30",
        className,
      )}
    >
      <BrowserChrome />
      <video
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster={DEMO_VIDEO.poster}
        aria-label="A walkthrough of Hit a smash: club home, tournaments, court schedule, scoring, leaderboard and activity feed"
        className="block aspect-[1280/906] w-full motion-reduce:hidden"
      >
        <source src={DEMO_VIDEO.webm} type="video/webm" />
        <source src={DEMO_VIDEO.mp4} type="video/mp4" />
      </video>
      <Image
        src={DEMO_VIDEO.poster}
        alt="Hit a smash club home screen"
        {...SHOT_SIZE}
        className="hidden h-auto w-full motion-reduce:block"
      />
    </div>
  );
}

/** A screenshot dressed in a minimal browser frame. */
export function ShotFrame({
  shot,
  className,
}: {
  shot: Screenshot;
  className?: string;
}) {
  return (
    <figure
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card shadow-xl shadow-black/20",
        className,
      )}
    >
      <BrowserChrome />
      <Image
        src={shot.src}
        alt={shot.alt}
        {...SHOT_SIZE}
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="h-auto w-full"
      />
    </figure>
  );
}

function BrowserChrome() {
  return (
    <div
      aria-hidden="true"
      className="flex items-center gap-1.5 border-b border-border bg-elevated px-3 py-2"
    >
      <span className="size-2.5 rounded-full bg-[#ff5f57]" />
      <span className="size-2.5 rounded-full bg-[#febc2e]" />
      <span className="size-2.5 rounded-full bg-[#28c840]" />
    </div>
  );
}

/**
 * A mock assistant conversation showing an MCP tool call. Illustrative only:
 * labelled as such so nobody mistakes it for a real product screenshot.
 */
export function McpChat({ className }: { className?: string }) {
  return (
    <figure
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm shadow-xl shadow-black/20",
        className,
      )}
    >
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-primary-foreground">
        {MCP_CHAT.user}
      </div>
      <div className="flex w-fit items-center gap-2 rounded-md border border-border bg-muted px-2.5 py-1.5 font-mono text-xs text-muted-foreground">
        <WrenchIcon className="size-3.5" aria-hidden="true" />
        hit-a-smash · {MCP_CHAT.toolCall}
        <span className="text-success">✓</span>
      </div>
      <div className="max-w-[92%] rounded-2xl rounded-bl-sm bg-secondary px-3.5 py-2 text-secondary-foreground">
        {MCP_CHAT.answer}
      </div>
      <figcaption className="text-xs text-muted-foreground">
        Illustration of an assistant using the Hit a smash connector.
      </figcaption>
    </figure>
  );
}

/** Small uppercase label above a section heading. */
export function Eyebrow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "font-mono text-xs font-semibold uppercase tracking-[0.2em] text-primary",
        className,
      )}
    >
      {children}
    </p>
  );
}
