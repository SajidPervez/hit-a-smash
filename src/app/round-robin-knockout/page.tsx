import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { COURT_SCHEDULE_SHOT } from "@/components/landing/content";
import { ShotFrame } from "@/components/landing/LandingParts";
import { APP_NAME, APP_SEO_NAME } from "@/lib/brand";
import { generateRoundRobinSchedule } from "@/server/tournaments/roundRobinSchedule";

const TITLE = `Round Robin + Knockout Badminton Tournaments | ${APP_SEO_NAME}`;
const DESCRIPTION =
  "Run a badminton round robin that feeds a knockout bracket. Automatic standings, seeding into the draw, forfeits, score fixes and best-of-3 games.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/round-robin-knockout" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    images: [{ url: "/landing/dashboard.jpg", width: 1305, height: 924 }],
  },
};

// The worked example: 16 players in doubles, 4 courts, top 4 into the
// knockout. The match counts come from the same schedule the app generates,
// so the page cannot drift from it.
const PLAYERS = 16;
const PAIRS = PLAYERS / 2;
const COURTS = 4;
const CUTOFF = 4;
const schedule = generateRoundRobinSchedule(
  Array.from({ length: PAIRS }, (_, i) => String(i)),
);
const GROUP_ROUNDS = schedule.length;
const GROUP_MATCHES = schedule.reduce(
  (sum, round) => sum + round.pairings.filter((p) => p.entrantBId !== null).length,
  0,
);
const MATCHES_PER_ROUND = GROUP_MATCHES / GROUP_ROUNDS;
const SEMIFINALS = CUTOFF / 2;
const TOTAL_MATCHES = GROUP_MATCHES + SEMIFINALS + 1;
// A round of 4 matches fills 4 courts in one slot; the semifinals fit one
// slot and the final another.
const SLOTS = GROUP_ROUNDS * Math.ceil(MATCHES_PER_ROUND / COURTS) + 2;

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const body = "text-muted-foreground";

export default function RoundRobinKnockoutPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3">
        <h1 className="font-heading text-3xl font-semibold text-balance sm:text-5xl">
          Round robin, then a knockout bracket
        </h1>
        <p className="text-pretty text-muted-foreground sm:text-lg">
          Everyone plays everyone once. The standings pick the top few, and
          they go into a knockout bracket that builds itself the moment the
          last round robin match is scored. {APP_NAME} runs this format from
          the draw to the champion, for singles, doubles and teams.
        </p>
      </header>

      <Section title="How the group stage works">
        <p className={body}>
          The group stage is a single round robin: every entrant plays every
          other entrant once. With n entrants that is n × (n − 1) ÷ 2
          matches, so 8 entrants play 28 matches over 7 rounds. When the
          number of entrants is odd, one entrant sits out each round (a rest
          round, which counts as neither a win nor a loss).
        </p>
        <p className={body}>
          An entrant is one player in singles, a pair in doubles, or a team of
          the size you choose. In doubles and teams, the app proposes pairs and
          teams balanced by each player&apos;s skill when the admin finalizes
          the draw, and the admin can reshuffle them before confirming.
        </p>
      </Section>

      <Section title="Standings and tiebreakers">
        <p className={body}>
          Entrants are ranked by match wins. When entrants are level on wins:
        </p>
        <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
          <li>
            <strong className="font-semibold text-foreground">
              Two entrants level:
            </strong>{" "}
            the result of the match between them decides it.
          </li>
          <li>
            <strong className="font-semibold text-foreground">
              Three or more level:
            </strong>{" "}
            point ratio decides it: points won divided by points lost, across
            every game played in the group stage.
          </li>
          <li>
            <strong className="font-semibold text-foreground">
              Still exactly level:
            </strong>{" "}
            a coin toss. It is worked out from the tournament and the tied
            entrants alone, so it gives the same answer every time it is
            recalculated, and nobody can re-roll it.
          </li>
        </ol>
      </Section>

      <Section title="Who goes through to the knockout">
        <p className={body}>
          When you create the tournament you choose how many entrants go
          through, any power of 2 (2, 4, 8, 16 and so on), so the bracket is
          fixed from the start. The tournament needs at least that many
          entrants. The bracket is a full one with no byes: 4 go through to
          semifinals and a final, 8 to quarterfinals, semifinals and a final.
        </p>
        <p className={body}>
          The top entrants by group rank are seeded into the bracket the
          standard way: rank 1 plays the lowest-ranked qualifier, and ranks 1
          and 2 can only meet in the final. There is no manual step. The
          bracket appears automatically as soon as the last group match has a
          result.
        </p>
      </Section>

      <Section title="Single game or best of 3">
        <p className={body}>
          A game is played to 21, win by 2, capped at 30. Each stage is set
          separately: the group stage can be a single game or best of 3 (first
          to win 2 games), and so can the knockout, final included. A club
          might play a single game in the group stage to keep the night
          moving, then best of 3 in the knockout.
        </p>
      </Section>

      <Section title="Forfeits and score corrections">
        <p className={body}>
          If an entrant retires mid-match in the group stage, the match is a
          loss for them. Games already finished still count toward point ratio.
          An unfinished game is discarded and counts for neither side.
        </p>
        <p className={body}>
          A match result can be entered by a player in that match or a club
          admin. If a score was wrong, an admin or either player in the match
          can correct it, and everything built from it updates. Correct a group
          match after the knockout has been drawn and the bracket is redrawn
          from the new standings, as long as no knockout match has been decided
          yet. Once a knockout result is in, an earlier score can no longer be
          changed underneath it.
        </p>
      </Section>

      <Section
        title={`Worked example: ${PLAYERS} players on ${COURTS} courts`}
      >
        <p className={body}>
          {PLAYERS} players in doubles make {PAIRS} pairs, and the top{" "}
          {CUTOFF} go through to the knockout.
        </p>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[28rem] border-collapse text-sm">
            <caption className="sr-only">
              Matches and time slots for {PLAYERS} players on {COURTS} courts
            </caption>
            <thead>
              <tr className="bg-elevated text-left">
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Stage
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Matches
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Slots on {COURTS} courts
                </th>
              </tr>
            </thead>
            <tbody className="text-muted-foreground">
              <tr className="border-t border-border">
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-foreground">
                  Round robin
                </th>
                <td className="px-4 py-2.5">
                  {GROUP_MATCHES} ({GROUP_ROUNDS} rounds of {MATCHES_PER_ROUND})
                </td>
                <td className="px-4 py-2.5">{GROUP_ROUNDS}, a full round at a time</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-foreground">
                  Semifinals
                </th>
                <td className="px-4 py-2.5">{SEMIFINALS}</td>
                <td className="px-4 py-2.5">1</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-foreground">
                  Final
                </th>
                <td className="px-4 py-2.5">1</td>
                <td className="px-4 py-2.5">1</td>
              </tr>
              <tr className="border-t border-border bg-elevated font-medium text-foreground">
                <th scope="row" className="px-4 py-2.5 text-left font-medium">
                  Total
                </th>
                <td className="px-4 py-2.5">{TOTAL_MATCHES}</td>
                <td className="px-4 py-2.5">{SLOTS}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className={body}>
          Multiply the {SLOTS} slots by the minutes you allow per match to
          estimate the night. A slot is one match on each court, so a best of 3
          match needs a longer slot than a single game. The app lays matches
          onto your courts and sessions, recalculates start times as results
          come in, and holds a match back if one of its players is still
          waiting on a score from another.
        </p>
        <ShotFrame shot={COURT_SCHEDULE_SHOT} />
      </Section>

      <section className="flex flex-col items-start gap-3 rounded-xl border border-border bg-elevated p-6">
        <h2 className="font-heading text-2xl font-semibold">
          Start a tournament
        </h2>
        <p className={`max-w-2xl ${body}`}>
          Create a club, set up a group-stage-plus-knockout tournament, and let
          members enroll. {APP_NAME} is free and open source.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/signup" className={buttonVariants({ size: "lg" })}>
            Create a free account
          </Link>
          <Link
            href="/badminton-bracket-generator"
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            Try the free bracket generator
          </Link>
        </div>
      </section>
    </main>
  );
}
