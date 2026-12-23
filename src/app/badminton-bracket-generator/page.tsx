import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { APP_SEO_NAME } from "@/lib/brand";
import { parseShareParams } from "@/lib/bracketDraw";
import { SKILL_LEVELS } from "@/lib/skillLevels";
import BracketGenerator from "./BracketGenerator";

const TITLE = `Free Badminton Bracket Generator | ${APP_SEO_NAME}`;
const DESCRIPTION = `Make a badminton tournament bracket or draw in seconds. Knockout, or group stage plus knockout. Print or share it, then run it live in ${APP_SEO_NAME}.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // Share links carry the draw in the query; they all count as this one page.
  alternates: { canonical: "/badminton-bracket-generator" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    images: [{ url: "/landing/dashboard.jpg", width: 1305, height: 924 }],
  },
};

const FAQ = [
  {
    question: "How do byes work?",
    answer:
      "A knockout bracket needs a field of 2, 4, 8, 16, 32 or 64. When you have fewer entries than that, the empty places are byes. The top seeds get them, so they skip round one and wait in round two, and the lowest seeds play the first round.",
  },
  {
    question: "How many players fit a 16-draw?",
    answer:
      "Up to 16 entries. With 9 to 15 entries the spare places become byes: 11 entries in a 16-draw leave 5 byes, which go to seeds 1 to 5. With 8 or fewer entries, an 8-draw is smaller and has no byes. This generator handles 2 to 64 entries.",
  },
];

export default async function BracketGeneratorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initial = parseShareParams(await searchParams);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3 print:hidden">
        <h1 className="font-heading text-3xl font-semibold text-balance sm:text-5xl">
          Free badminton bracket generator
        </h1>
        <p className="max-w-2xl text-pretty text-muted-foreground sm:text-lg">
          Enter your players or pairs, choose how to seed them, and get a
          knockout draw, or a group stage that feeds a knockout, to print or
          share. No sign-in needed.
        </p>
      </header>

      <BracketGenerator initial={initial} />

      <div className="grid gap-8 print:hidden lg:grid-cols-2">
        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-2xl font-semibold">
            How seeding and byes work
          </h2>
          <p className="text-muted-foreground">
            Seed 1 is the strongest entry. The bracket is filled out to the
            next full size (8, 16, 32 or 64), and the spare places are byes
            that go to the top seeds. Seeds are placed so seeds 1 and 2 can
            only meet in the final, and seeds 1 to 4 cannot meet before the
            semifinals.
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
            <li>
              <strong className="font-semibold text-foreground">As listed:</strong>{" "}
              the first line is seed 1, the second is seed 2, and so on.
            </li>
            <li>
              <strong className="font-semibold text-foreground">Random shuffle:</strong>{" "}
              a random order. The share link keeps the shuffle, so everyone
              sees the same draw until you shuffle again.
            </li>
            <li>
              <strong className="font-semibold text-foreground">By skill:</strong>{" "}
              give each player a level after their name, like
              &ldquo;Ana #2 / Ben #4&rdquo; (
              {SKILL_LEVELS.map((l) => `${l.value} ${l.label.toLowerCase()}`).join(", ")}
              ). A pair counts as the average of its players. The highest
              averages take the top seeds, ties are shuffled, and entries
              without levels go last.
            </li>
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-2xl font-semibold">
            Group stage, then knockout
          </h2>
          <p className="text-muted-foreground">
            Pick &ldquo;Group stage, then knockout&rdquo; and the entries are
            dealt into groups in a snake order by seed, so every group has
            strong and weaker entries. Each group plays a round robin: everyone
            meets everyone else in their group once. You need at least 6
            entries, with 3 or more in each group, and up to 8 groups.
          </p>
          <p className="text-muted-foreground">
            The winner of each group, or the top two, go through to a knockout.
            With two going through, each group winner plays the runner-up of a
            different group in the first round. The knockout is printed with
            places like &ldquo;Winner Group A&rdquo; for you to fill in once
            the groups are played.
          </p>
          <h2 className="mt-4 font-heading text-2xl font-semibold">
            Single game or best of 3
          </h2>
          <p className="text-muted-foreground">
            Choose single game or best of 3 separately for the group matches,
            the knockout rounds before the semifinals, and the semifinals and
            final. The printed sheet has one score box per game: one for a
            single game, three for best of 3.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-2xl font-semibold">
            Singles, doubles and teams
          </h2>
          <p className="text-muted-foreground">
            Each line is one entry, so the same tool draws all three. Type a
            single player for singles, a pair like &ldquo;Ana / Ben&rdquo; for
            doubles, or a team name. To seed doubles by skill, give each
            player their own level.
          </p>
          <h2 className="mt-4 font-heading text-2xl font-semibold">
            Printing and sharing
          </h2>
          <p className="text-muted-foreground">
            Print gives a clean black-on-white draw with the rest of the page
            hidden. Choose landscape for 16 entries or more. Copy share link
            builds a link that holds your names, seeding and shuffle, so you
            can send the exact same draw to anyone. The draw lives in the
            link, not in an account.
          </p>
        </section>
      </div>

      <section className="flex flex-col items-start gap-3 rounded-xl border border-border bg-elevated p-6 print:hidden">
        <h2 className="font-heading text-2xl font-semibold">Run it live</h2>
        <p className="max-w-3xl text-muted-foreground">
          This tool draws the bracket. {APP_SEO_NAME} runs the whole tournament:
          skill-balanced pairs, a group stage that feeds a knockout, court
          planning, scoring from a phone, and standings that update as
          results come in. It is free and open source.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/signup" className={buttonVariants({ size: "lg" })}>
            Create a free account
          </Link>
          <Link
            href="/"
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            See how it works
          </Link>
        </div>
      </section>

      <section className="max-w-3xl print:hidden">
        <h2 className="font-heading text-2xl font-semibold">
          Frequently asked questions
        </h2>
        <div className="mt-6 space-y-6">
          {FAQ.map((item) => (
            <div key={item.question}>
              <h3 className="font-heading text-lg font-semibold">
                {item.question}
              </h3>
              <p className="mt-1.5 text-muted-foreground">{item.answer}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
