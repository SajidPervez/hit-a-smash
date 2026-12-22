import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";

import { APP_TAGLINE, GITHUB_URL } from "@/lib/brand";
import BrandMark from "@/components/BrandMark";
import BuyMeCoffeeButton from "./BuyMeCoffeeButton";
import { buttonVariants } from "@/components/ui/button";
import {
  CtaLinks,
  DemoVideo,
  Eyebrow,
  GithubIcon,
  McpChat,
  ShotFrame,
} from "./LandingParts";
import {
  COURT_SCHEDULE_SHOT,
  FAQ,
  FEATURES,
  HEADLINE,
  MCP,
  SUBHEAD,
} from "./content";

const STATS: [value: string, label: string][] = [
  ["3", "Formats: singles, doubles, teams"],
  ["50+", "MCP tools for Claude & ChatGPT"],
  ["0", "Double-booked players"],
  ["MIT", "Open source, self-hostable"],
];

/**
 * The public landing page signed-out visitors see at "/". "Broadcast
 * scoreboard" styling: always dark, set like a sports broadcast, with a
 * wordmark hero over the demo, a live feature ticker and stat panels.
 */
export default function LandingPage() {
  const ticker = [...FEATURES.map((f) => f.title), MCP.title];

  return (
    // The `dark` class pins the dark palette whatever theme the visitor has.
    <div className="dark flex-1 bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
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
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklab,var(--primary)_28%,transparent),transparent_60%)]"
        />
        <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center gap-8 px-4 pt-16 pb-12 text-center sm:px-6 sm:pt-24">
          <div className="flex items-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 font-mono text-xs font-semibold tracking-[0.2em] text-destructive uppercase">
            <span className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" />
            Live · Open source
          </div>
          <BrandMark
            className="text-4xl sm:text-6xl lg:text-7xl"
            iconClassName="size-9 sm:size-14"
          />
          <p className="font-mono text-xs font-semibold tracking-[0.4em] text-muted-foreground uppercase">
            {APP_TAGLINE}
          </p>
          <h1 className="max-w-3xl font-heading text-3xl font-semibold text-balance sm:text-5xl">
            {HEADLINE}
          </h1>
          <p className="max-w-2xl text-base text-pretty text-muted-foreground sm:text-lg">
            {SUBHEAD}
          </p>
          <CtaLinks className="justify-center" />
          <DemoVideo className="mt-6 w-full max-w-5xl" />
        </div>

        {/* Ticker: rendered twice so the loop is seamless; the copy is hidden
            from screen readers. */}
        <div className="overflow-hidden border-t border-border bg-elevated py-3">
          <div className="flex w-max animate-[landing-ticker_40s_linear_infinite] gap-10 motion-reduce:animate-none">
            {[...ticker, ...ticker].map((label, i) => (
              <span
                key={i}
                aria-hidden={i >= ticker.length}
                className="flex items-center gap-3 font-mono text-xs font-semibold tracking-[0.2em] whitespace-nowrap text-muted-foreground uppercase"
              >
                <span className="size-1.5 rounded-full bg-gold" />
                {label}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Scoreboard stats */}
      <section className="mx-auto grid w-full max-w-6xl grid-cols-2 gap-3 px-4 py-12 sm:px-6 lg:grid-cols-4">
        {STATS.map(([value, label]) => (
          <div
            key={label}
            className="rounded-xl border border-border bg-card p-5 text-center"
          >
            <p className="font-brand text-3xl text-primary sm:text-4xl">
              {value}
            </p>
            <p className="mt-2 font-mono text-[0.6875rem] font-semibold tracking-[0.15em] text-muted-foreground uppercase">
              {label}
            </p>
          </div>
        ))}
      </section>

      {/* Features as broadcast panels */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
        <Eyebrow>Match programme</Eyebrow>
        <h2 className="mt-2 font-heading text-2xl font-semibold sm:text-4xl">
          Everything a club night needs
        </h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <article
              key={f.id}
              className="rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/50"
            >
              <div className="flex items-center justify-between">
                <f.icon className="size-5 text-primary" aria-hidden="true" />
                <span className="font-mono text-xs text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
              </div>
              <h3 className="mt-4 font-heading text-lg font-semibold">
                {f.title}
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{f.blurb}</p>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {f.points.map((p) => (
                  <li key={p} className="flex gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-2 size-1 shrink-0 rounded-full bg-gold"
                    />
                    {p}
                  </li>
                ))}
              </ul>
              {f.link && (
                <Link
                  href={f.link.href}
                  className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {f.link.label}
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* MCP split screen */}
      <section className="border-y border-border bg-elevated">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <div>
            <Eyebrow>New · MCP server</Eyebrow>
            <h2 className="mt-2 font-heading text-2xl font-semibold sm:text-4xl">
              {MCP.title}
            </h2>
            <p className="mt-4 text-muted-foreground">{MCP.blurb}</p>
            <ol className="mt-6 space-y-4">
              {MCP.steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary font-brand text-sm text-primary-foreground">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{s.title}</p>
                    <p className="text-sm text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex flex-col gap-4">
            <McpChat />
            <ShotFrame shot={COURT_SCHEDULE_SHOT} />
          </div>
        </div>
      </section>

      {/* FAQ: answers the questions people search for, as plain text. */}
      <section className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
        <Eyebrow>FAQ</Eyebrow>
        <h2 className="mt-2 font-heading text-2xl font-semibold sm:text-4xl">
          Frequently asked questions
        </h2>
        <div className="mt-8 space-y-6">
          {FAQ.map((item) => (
            <div key={item.question}>
              <h3 className="font-heading text-lg font-semibold">
                {item.question}
              </h3>
              <p className="mt-1.5 text-muted-foreground">{item.answer}</p>
              {item.coffee && <BuyMeCoffeeButton className="mt-4" />}
            </div>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 py-20 text-center sm:px-6">
        <h2 className="font-heading text-3xl font-semibold text-balance sm:text-5xl">
          Next match is on court. <span className="text-primary">Are you?</span>
        </h2>
        <CtaLinks className="justify-center" />
      </section>
    </div>
  );
}
