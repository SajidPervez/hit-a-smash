import Link from "next/link";
import {
  BookOpenIcon,
  GitPullRequestIcon,
  ScaleIcon,
  TerminalIcon,
} from "lucide-react";

import { GITHUB_URL } from "@/lib/brand";
import BrandMark from "@/components/BrandMark";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CtaLinks,
  DemoVideo,
  Eyebrow,
  GithubIcon,
  McpChat,
} from "./LandingParts";
import {
  FEATURES,
  MCP,
  QUICKSTART,
  STACK,
  SUBHEAD,
  type Feature,
} from "./content";

/**
 * The public landing page signed-out visitors see at "/". Open-source first:
 * written for people arriving from GitHub, with a terminal quick start, a
 * bento grid led by the MCP server, the stack and the architecture docs.
 */
export default function LandingPage() {
  return (
    <div className="flex-1 bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <BrandMark className="text-lg" iconClassName="size-5" />
        <nav className="flex items-center gap-1 sm:gap-2">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <GithubIcon />
            <span className="hidden sm:inline">GitHub</span>
          </a>
          <Link
            href="/login"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Sign in
          </Link>
        </nav>
      </header>

      {/* Hero */}
      <section className="mx-auto grid w-full max-w-6xl gap-10 px-4 pt-8 pb-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:pt-14">
        {/* min-w-0 lets the terminal scroll instead of widening the column. */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 font-mono text-xs text-muted-foreground hover:text-foreground"
            >
              <GithubIcon className="size-3.5" />
              SajidPervez/hit-a-smash
            </a>
            <a
              href={`${GITHUB_URL}/blob/main/LICENSE`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 font-mono text-xs text-muted-foreground hover:text-foreground"
            >
              <ScaleIcon className="size-3.5" aria-hidden="true" />
              MIT licensed
            </a>
          </div>
          <h1 className="mt-6 font-heading text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            The open-source tournament app for badminton clubs.
          </h1>
          <p className="mt-4 max-w-xl text-pretty text-muted-foreground sm:text-lg">
            {SUBHEAD}
          </p>
          <CtaLinks className="mt-7" />

          {/* Terminal */}
          <div className="mt-8 overflow-hidden rounded-xl border border-border bg-[#0b0d12] text-[#e4e7ee] shadow-xl">
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2 font-mono text-xs text-[#8a93a3]">
              <TerminalIcon className="size-3.5" aria-hidden="true" />
              Run it locally on SQLite, no accounts or keys needed
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-[0.8125rem] leading-6">
              {QUICKSTART.map((line) => (
                <div key={line}>
                  <span className="text-[#5b7fff] select-none">$ </span>
                  {line}
                </div>
              ))}
            </pre>
          </div>
        </div>
        <DemoVideo />
      </section>

      {/* Bento */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
        <Eyebrow>What&apos;s in the box</Eyebrow>
        <div className="mt-6 grid gap-4 md:grid-cols-6">
          {/* The MCP server is the headline tile. */}
          <article className="rounded-2xl border border-primary/40 bg-[linear-gradient(160deg,color-mix(in_oklab,var(--primary)_14%,var(--card)),var(--card)_60%)] p-6 md:col-span-4 md:row-span-2">
            <div className="flex items-center gap-2 text-primary">
              <MCP.icon className="size-5" aria-hidden="true" />
              <span className="font-mono text-xs font-semibold tracking-[0.2em] uppercase">
                MCP server · /mcp
              </span>
            </div>
            <h2 className="mt-3 font-heading text-2xl font-semibold text-balance sm:text-3xl">
              {MCP.title}
            </h2>
            <p className="mt-3 text-muted-foreground">{MCP.blurb}</p>
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <div>
                <ul className="space-y-2 text-sm">
                  {MCP.facts.map((f) => (
                    <li key={f} className="flex gap-2">
                      <MCP.factIcon
                        className="mt-0.5 size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      {f}
                    </li>
                  ))}
                </ul>
                <ul className="mt-5 flex flex-wrap gap-1.5">
                  {MCP.toolSample.map((t) => (
                    <li
                      key={t}
                      className="rounded-md border border-border bg-background/60 px-2 py-0.5 font-mono text-xs text-muted-foreground"
                    >
                      {t}
                    </li>
                  ))}
                  <li className="px-2 py-0.5 font-mono text-xs text-muted-foreground">
                    …and more
                  </li>
                </ul>
              </div>
              <McpChat />
            </div>
          </article>

          {FEATURES.map((f, i) => (
            <BentoTile
              key={f.id}
              feature={f}
              // Two tiles sit beside the MCP tile and the rest fill rows of
              // three, so the last one would be stranded: let it span the row.
              className={
                i === FEATURES.length - 1 ? "md:col-span-6" : "md:col-span-2"
              }
            />
          ))}
        </div>
      </section>

      {/* Stack + docs */}
      <section className="border-y border-border bg-elevated">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
          <div>
            <Eyebrow>Stack</Eyebrow>
            <ul className="mt-4 flex flex-wrap gap-2">
              {STACK.map((s) => (
                <li
                  key={s}
                  className="rounded-md border border-border bg-card px-3 py-1.5 font-mono text-xs"
                >
                  {s}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <a
              href={`${GITHUB_URL}/tree/main/docs/adr`}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-border bg-card p-5 hover:border-primary/50"
            >
              <BookOpenIcon className="size-5 text-primary" aria-hidden="true" />
              <p className="mt-3 font-semibold">Architecture decisions</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Balanced pairing, the court planner and MCP OAuth, written up as
                ADRs.
              </p>
            </a>
            <a
              href={`${GITHUB_URL}/pulls`}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-border bg-card p-5 hover:border-primary/50"
            >
              <GitPullRequestIcon
                className="size-5 text-primary"
                aria-hidden="true"
              />
              <p className="mt-3 font-semibold">Contribute</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Issues and pull requests welcome. Tests run on a throwaway
                SQLite database.
              </p>
            </a>
          </div>
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 py-20 text-center sm:px-6">
        <h2 className="font-heading text-3xl font-semibold text-balance sm:text-4xl">
          Use it, fork it, make it yours.
        </h2>
        <CtaLinks className="justify-center" />
      </section>
    </div>
  );
}

function BentoTile({
  feature,
  className,
}: {
  feature: Feature;
  className?: string;
}) {
  return (
    <article
      className={cn("rounded-2xl border border-border bg-card p-5", className)}
    >
      <feature.icon className="size-5 text-primary" aria-hidden="true" />
      <h3 className="mt-3 font-heading text-lg font-semibold">
        {feature.title}
      </h3>
      <p className="mt-1.5 text-sm text-muted-foreground">{feature.blurb}</p>
      <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
        {feature.points.map((p) => (
          <li key={p} className="flex gap-2">
            <span
              aria-hidden="true"
              className="mt-2 size-1 shrink-0 rounded-full bg-primary"
            />
            {p}
          </li>
        ))}
      </ul>
    </article>
  );
}
