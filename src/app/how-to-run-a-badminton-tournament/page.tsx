import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { APP_NAME, APP_SEO_NAME } from "@/lib/brand";
import { SKILL_LEVELS } from "@/lib/skillLevels";
import PrintChecklistButton from "./PrintChecklistButton";

const TITLE = `How to Run a Badminton Tournament: Club Guide | ${APP_SEO_NAME}`;
const DESCRIPTION =
  "Plan a club badminton tournament step by step: pick a format, balance pairs by skill, schedule courts, keep score and crown a winner.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/how-to-run-a-badminton-tournament" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    images: [{ url: "/landing/dashboard.jpg", width: 1305, height: 924 }],
  },
};

const SECTIONS = [
  { id: "format", title: "Pick a format" },
  { id: "entries", title: "Collect entries and skill levels" },
  { id: "pairs", title: "Balance the doubles pairs" },
  { id: "courts", title: "Plan courts and start times" },
  { id: "scoring", title: "Scoring rules and best of 3" },
  { id: "no-shows", title: "Handle no-shows and late scores" },
  { id: "results", title: "Announce the results" },
  { id: "checklist", title: "Printable checklist" },
];

const CHECKLIST: { heading: string; items: string[] }[] = [
  {
    heading: "A week before",
    items: [
      "Choose the format and say how many entries you can take",
      "Book the hall and count your courts",
      "Open entries with a closing date",
      "Ask every player for a skill level from 1 to 5",
      "Decide the scoring rules: single game or best of 3",
    ],
  },
  {
    heading: "The day before",
    items: [
      "Close entries and check the numbers (an even count for doubles)",
      "Balance the pairs and publish the draw",
      "Work out the match plan: matches, courts, minutes per match",
      "Line up a reserve player in case of a no-show",
    ],
  },
  {
    heading: "On the night",
    items: [
      "Shuttles, scoresheets or a phone for entering scores",
      "Announce the order of play and where each court is",
      "Agree the late and no-show rule out loud",
      "Check scores are recorded as each match finishes",
    ],
  },
  {
    heading: "Afterwards",
    items: [
      "Confirm the final standings and the champion",
      "Share the results with the club",
      "Note who played with whom, so next time's pairs change",
    ],
  },
];

const FAQ = [
  {
    question: "How do you organize a badminton tournament?",
    answer:
      "Pick a format, open entries with a closing date, balance the pairs by skill, work out how many matches your courts and time allow, and agree the scoring and no-show rules before the first match. The steps above take you through each one.",
  },
  {
    question: "What is the format of a badminton tournament?",
    answer:
      "Most club tournaments use a knockout (lose and you are out), a round robin (everyone plays everyone), or both: a round robin that decides who goes through to a knockout. A match is usually the best of 3 games, each played to 21 points, and events are singles or doubles.",
  },
  {
    question: "How long does a club badminton tournament take?",
    answer:
      "Count the matches, divide by your courts, and multiply by the minutes per match. For example, 16 players in doubles make 8 pairs: a round robin plus a top-4 knockout is 31 matches, which fills 9 slots on 4 courts. At 25 minutes a slot, that is about 3 hours 45 minutes.",
  },
  {
    question: "Is this an alternative to tournamentsoftware.com?",
    answer:
      "For club nights, it can be. tournamentsoftware.com, from Visual Reality, is a general tournament planner that several national badminton federations use to register players, sanction events and publish results. Hit a smash is built for club nights instead: it balances pairs by skill, plans your courts and start times, and takes scores from a phone, with nothing to install. It is free and open source. If your event has to be sanctioned by a federation or counts towards its rankings, use the platform your federation requires: Hit a smash is not a sanctioning or ranking system.",
  },
];

const link =
  "font-medium text-primary underline underline-offset-4 hover:text-primary/80";
const body = "text-muted-foreground";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-3">
      <h2 className="font-heading text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function HowToRunABadmintonTournamentPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-10 print:hidden">
        <header className="flex flex-col gap-3">
          <h1 className="font-heading text-3xl font-semibold text-balance sm:text-5xl">
            How to run a badminton tournament at your club
          </h1>
          <p className="text-pretty text-muted-foreground sm:text-lg">
            A practical guide for the person who has been asked to organise
            club night: choose a format, build fair pairs, fit the matches
            onto your courts, and finish on time. Where {APP_NAME} does the
            work for you, the guide says so.
          </p>
          <nav aria-label="On this page" className="mt-2">
            <ol className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
              {SECTIONS.map((s, i) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className={link}>
                    {i + 1}. {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </header>

        <Section id="format" title="1. Pick a format">
          <p className={body}>
            There are three common formats. Count your entries and the time you
            have, then choose.
          </p>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <caption className="sr-only">
                Tournament formats compared, with the number of matches for 8
                entries
              </caption>
              <thead>
                <tr className="bg-elevated text-left">
                  {["Format", "Matches for 8 entries", "Good for", "Watch out for"].map(
                    (h) => (
                      <th key={h} scope="col" className="px-4 py-2.5 font-medium">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="align-top text-muted-foreground">
                <tr className="border-t border-border">
                  <th scope="row" className="px-4 py-3 text-left font-medium text-foreground">
                    Knockout
                  </th>
                  <td className="px-4 py-3">7 (one fewer than the entries)</td>
                  <td className="px-4 py-3">Big fields and short evenings</td>
                  <td className="px-4 py-3">
                    Half the field plays one match and goes home
                  </td>
                </tr>
                <tr className="border-t border-border">
                  <th scope="row" className="px-4 py-3 text-left font-medium text-foreground">
                    Round robin
                  </th>
                  <td className="px-4 py-3">28 (everyone plays everyone)</td>
                  <td className="px-4 py-3">Small fields, everyone gets plenty of play</td>
                  <td className="px-4 py-3">
                    Grows fast: 10 entries is 45 matches, 12 is 66
                  </td>
                </tr>
                <tr className="border-t border-border">
                  <th scope="row" className="px-4 py-3 text-left font-medium text-foreground">
                    Round robin, then knockout
                  </th>
                  <td className="px-4 py-3">31 (28, then a top-4 knockout of 3)</td>
                  <td className="px-4 py-3">8 to 12 entries: fair, with a proper final</td>
                  <td className="px-4 py-3">The longest night of the three</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className={body}>
            A rule of thumb: under 8 entries, play a round robin. From 8 to
            about 12, a round robin feeding a knockout gives everyone several
            matches and still finishes with a final. Beyond that, a straight
            knockout keeps the night to a sensible length. {APP_NAME} runs a
            knockout, or a round robin plus knockout, for singles, doubles or
            teams. The{" "}
            <Link href="/round-robin-knockout" className={link}>
              round robin plus knockout guide
            </Link>{" "}
            explains how the standings and the bracket work, and the{" "}
            <Link href="/badminton-bracket-generator" className={link}>
              free bracket generator
            </Link>{" "}
            draws either on paper.
          </p>
        </Section>

        <Section id="entries" title="2. Collect entries and skill levels">
          <p className={body}>
            Set a date and a closing date for entries, and cap the field at
            what your courts can handle. For doubles you need an even number of
            players. Ask every player for a skill level on a simple 1 to 5
            scale:
          </p>
          <ul className="grid gap-x-6 gap-y-1 text-muted-foreground sm:grid-cols-2">
            {SKILL_LEVELS.map((level) => (
              <li key={level.value}>
                <strong className="font-semibold text-foreground">
                  {level.value} {level.label}:
                </strong>{" "}
                {level.description}
              </li>
            ))}
          </ul>
          <p className={body}>
            People rate themselves generously or harshly, so a second opinion
            helps. In {APP_NAME} each player sets their own level, other
            members can rate them privately (only the average and the number of
            ratings are shown, never who rated), and an admin can override the
            result. Members enroll themselves, and an admin can enroll someone
            to even up the numbers.
          </p>
        </Section>

        <Section id="pairs" title="3. Balance the doubles pairs">
          <p className={body}>
            Lopsided pairs make lopsided matches. A simple way by hand: rank
            the players by skill, then pair the strongest with the weakest, the
            second strongest with the second weakest, and so on. Team strengths
            come out close, and it is worth changing partners from one
            tournament to the next.
          </p>
          <p className={body}>
            {APP_NAME} does this when the admin finalizes the draw. It balances
            the pairs by skill, counts the weaker partner more heavily, steers
            away from partners who have played together before, and lets the
            admin reshuffle until the draw feels right. With an odd number of
            players, the admin chooses between a rotating trio (three share two
            places, taking turns to sit out), a reserve who sits out, or
            waiting for one more entry.
          </p>
        </Section>

        <Section id="courts" title="4. Plan courts and start times">
          <p className={body}>
            Work backwards from the hall booking. Count the matches, divide by
            the number of courts to get the number of time slots, and multiply
            by the minutes you allow per match. As a rule of thumb, a single
            game to 21 takes about 15 to 20 minutes, so allow around 25 with
            warm-up and changeover, and about 45 for a best of 3.
          </p>
          <p className={body}>
            For example, 16 players in doubles make 8 pairs. A round robin is
            28 matches in 7 rounds of 4, and a top-4 knockout adds 2
            semifinals and a final: 31 matches, which fill 9 slots on 4 courts.
            At 25 minutes a slot, that is about 3 hours 45 minutes. Leave a
            gap between a player&apos;s matches so nobody plays back to back.
          </p>
          <p className={body}>
            In {APP_NAME} you give the tournament its courts and sessions and
            the minutes per match. It lays the matches onto the courts,
            recalculates the start times as results come in, warns when a
            player has no rest between matches, and holds a match back while a
            player&apos;s earlier match is still unscored.
          </p>
        </Section>

        <Section id="scoring" title="5. Scoring rules and best of 3">
          <p className={body}>
            Badminton uses rally scoring: every rally scores a point. A game is
            played to 21 and must be won by 2 points. At 29 all, the next point
            wins, so a game never goes past 30. Under the BWF laws there is a
            60-second break when the leader reaches 11 and a 2-minute break
            between games, and most clubs shorten these.
          </p>
          <p className={body}>
            Decide whether a match is a single game or the best of 3 (first to
            win 2 games). Best of 3 is fairer and takes about twice as long,
            so many clubs play a single game early and best of 3 for the
            semifinals and final. {APP_NAME} sets this per stage in a round
            robin plus knockout; a straight knockout is a single game per
            match. In a straight knockout, players can score point by point from
            their phone as they play. In a round robin plus knockout, they
            enter each game&apos;s final score when it finishes.
          </p>
        </Section>

        <Section id="no-shows" title="6. Handle no-shows and late scores">
          <p className={body}>
            Agree the rules before the first match, and say them out loud. A
            common one: wait 10 minutes past the start time, then the other
            side wins. Keep a reserve player so a late pull-out does not break
            a pair.
          </p>
          <p className={body}>
            In {APP_NAME}, if a player retires mid-match in the group stage,
            the match is recorded as a loss for them, and the games already
            finished still count towards the standings. An admin can enter
            scores that were written on paper, and a wrong score can be
            corrected by an admin or a player in that match. The bracket
            updates with it, until a later round has been played.
          </p>
        </Section>

        <Section id="results" title="7. Announce the results">
          <p className={body}>
            Finish with the final standings, the champion, and a thank you.
            Post the results where the club will see them. In {APP_NAME} the
            standings and bracket update on their own as scores come in, the
            champion gets a card when the final is decided, and every result
            feeds a club leaderboard and activity feed for next time.
          </p>
        </Section>
      </div>

      <section
        id="checklist"
        aria-labelledby="checklist-heading-screen"
        className="flex scroll-mt-20 flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <h2
            id="checklist-heading-screen"
            className="font-heading text-2xl font-semibold"
          >
            8. Printable checklist
          </h2>
          <PrintChecklistButton />
        </div>
        {/* Always paper-white, so it reads the same on screen and in print. */}
        <div className="rounded-xl bg-white p-6 text-black print:rounded-none print:p-0">
          <h3 className="font-heading text-xl font-semibold">
            Club badminton tournament checklist
          </h3>
          <div className="mt-4 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
            {CHECKLIST.map((group) => (
              <div key={group.heading} className="break-inside-avoid">
                <h4 className="text-sm font-semibold tracking-wide text-neutral-600 uppercase">
                  {group.heading}
                </h4>
                <ul className="mt-2 space-y-2">
                  {group.items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm">
                      <span
                        aria-hidden="true"
                        className="mt-0.5 block size-4 shrink-0 rounded-sm border border-neutral-500"
                      />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-10 print:hidden">
        <section className="max-w-3xl">
          <h2 className="font-heading text-2xl font-semibold">
            Frequently asked questions
          </h2>
          <div className="mt-6 space-y-6">
            {FAQ.map((item) => (
              <div key={item.question}>
                <h3 className="font-heading text-lg font-semibold">
                  {item.question}
                </h3>
                <p className={`mt-1.5 ${body}`}>{item.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col items-start gap-3 rounded-xl border border-border bg-elevated p-6">
          <h2 className="font-heading text-2xl font-semibold">
            Let the app do the sums
          </h2>
          <p className={`max-w-2xl ${body}`}>
            {APP_NAME} pairs players by skill, plans the courts, keeps live
            scores and builds the knockout for you. It is free and open source.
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
      </div>
    </main>
  );
}
