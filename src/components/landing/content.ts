import {
  ActivityIcon,
  CalendarClockIcon,
  MailIcon,
  ScaleIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  TimerIcon,
  TrophyIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

import { APP_SEO_NAME } from "@/lib/brand";

/** Copy and media for the public landing page (see LandingPage.tsx). */

export type Feature = {
  id: string;
  icon: LucideIcon;
  title: string;
  blurb: string;
  points: string[];
  /** Optional deeper page for this feature. */
  link?: { href: string; label: string };
};

/** Native size of the captured screenshots, for next/image. */
export const SHOT_SIZE = { width: 1305, height: 924 };

export type Screenshot = { src: string; alt: string };

/** Shown beside the assistant mock-up in the MCP section. */
export const COURT_SCHEDULE_SHOT: Screenshot = {
  src: "/landing/court-schedule.jpg",
  alt: "Court schedule showing the match on court now and a held match",
};

/**
 * A walkthrough built from screenshots of the app (home, tournaments,
 * standings, court schedule, scoring, leaderboard, activity). The poster is
 * also the link-preview image set in the root layout.
 */
export const DEMO_VIDEO = {
  mp4: "/landing/demo.mp4",
  webm: "/landing/demo.webm",
  poster: "/landing/dashboard.jpg",
};

/** Search-result title and description for the home page (see app/page.tsx). */
export const HOME_TITLE = `Free Badminton Tournament Software for Clubs | ${APP_SEO_NAME}`;
export const HOME_DESCRIPTION =
  "Run club badminton tournaments free: skill-balanced pairs, group stage and knockout brackets, court planning and live scores. Open source.";

export const HEADLINE = "Free badminton tournament software for clubs";
export const SUBHEAD =
  "Run your club's badminton tournaments, fairly. Hit a smash pairs players by skill, plans the courts, keeps live scores and standings, and lets Claude or ChatGPT run it all for you. Free and open source.";

export const FEATURES: Feature[] = [
  {
    id: "formats",
    icon: TrophyIcon,
    title: "Every tournament format",
    blurb:
      "Singles, doubles or teams, as a group stage that feeds a knockout bracket.",
    points: [
      "Group + knockout with Final, Semifinal and Quarterfinal rounds and automatic byes",
      "Best of 3 set separately for the group stage and the knockout",
      "Forfeits, corrections that cascade, and a champion card when it's over",
    ],
    link: {
      href: "/round-robin-knockout",
      label: "How round robin plus knockout works",
    },
  },
  {
    id: "fair-draws",
    icon: ScaleIcon,
    title: "Skill-balanced draws",
    blurb:
      "Doubles pairs and teams are balanced from each player's skill, so every match is a contest.",
    points: [
      "Odd-player handling: a rotating trio, per-match lineups and reserve substitutes",
      "Reshuffle for genuinely different pairings, or allow a less balanced draw",
      "Publish a draft draw while members are still enrolling",
    ],
  },
  {
    id: "skill",
    icon: UsersIcon,
    title: "Skill ratings that hold up",
    blurb:
      "Self-assessment, private peer ratings and an admin override combine into one club skill.",
    points: [
      "Ratings are anonymous: only the average and count are shown",
      "Each entrant snapshots their skill, so a later change never rewrites a draw",
    ],
  },
  {
    id: "courts",
    icon: CalendarClockIcon,
    title: "Courts and time plan",
    blurb:
      "Queue matches on courts, plan them across sessions and see when every match should start.",
    points: [
      "Admins reorder a court's queue to bring matches forward",
      "Planned times recalculate as matches finish early or late",
      "Nobody is double-booked: clashing matches are refused, HELD or flagged OVERDUE",
    ],
  },
  {
    id: "live",
    icon: TimerIcon,
    title: "Live scoring",
    blurb:
      "Score point by point from the court. Standings and brackets update on their own.",
    points: [
      "Players see their own matches at the top of the schedule",
      "Confetti when your result decides the match",
    ],
  },
  {
    id: "social",
    icon: ActivityIcon,
    title: "Leaderboards and activity",
    blurb:
      "An all-time leaderboard per format and a club feed of results, streaks and milestones.",
    points: [
      "Emoji reactions and a while-you-were-away summary",
      "Overall, singles, doubles and team rankings",
    ],
  },
  {
    id: "clubs",
    icon: SmartphoneIcon,
    title: "Built for clubs, on phones",
    blurb:
      "Belong to several clubs, join with a short invite code, and run everything from your phone.",
    points: [
      "Onboarding tour and an admin setup checklist",
      "Mobile bottom bar, dark scoreboard theme and a light theme",
    ],
  },
  {
    id: "notify",
    icon: MailIcon,
    title: "Email when it matters",
    blurb:
      "Players hear about draws, results and start dates without anyone sending a group message.",
    points: ["Paced sending that respects provider rate limits"],
  },
  {
    id: "security",
    icon: ShieldCheckIcon,
    title: "Sign-in that's hard to abuse",
    blurb:
      "Google sign-in, magic links and passwords, with bot protection and account-hijack defences.",
    points: ["Membership checks on every club-scoped action"],
  },
];

export const MCP = {
  title: "Run your club from Claude or ChatGPT",
  blurb:
    "Hit a smash ships an MCP server. Add it as a connector, sign in once, and your assistant can check the schedule, create tournaments or record results. It only sees and changes what your account can.",
  steps: [
    {
      title: "Add the connector",
      body: "In Claude or ChatGPT, add a custom connector with your server's /mcp URL.",
    },
    {
      title: "Sign in and approve",
      body: "The assistant registers itself, you log in normally and approve read or read + write access.",
    },
    {
      title: "Just ask",
      body: "It acts as you, with your role in each club. Revoke it any time from your Profile page.",
    },
  ],
};

/** `coffee` adds the "Buy me a coffee" button under the answer. */
export const FAQ: { question: string; answer: string; coffee?: boolean }[] = [
  {
    question: "Is this software free to use?",
    answer:
      "Yes. Hit a smash is free badminton tournament software, free to use and open source (MIT). It covers singles, doubles and team tournaments: skill-balanced pairs, a group stage that feeds a knockout bracket, court planning, and scoring from a phone. Hosting and maintaining it costs time and money, so if it helps your club, I'd appreciate it if you'd buy me a coffee.",
    coffee: true,
  },
  {
    question: "What is the best badminton scoring app for tournaments?",
    answer:
      "That depends on your club, but a good one should do more than keep score. Hit a smash lets players score from the court on their phone (point by point in a straight knockout), checks every final score against badminton rules (21 points, win by 2, capped at 30), and updates the standings and bracket as results come in.",
  },
  {
    question: "Can I self-host it?",
    answer:
      "Yes. The source is on GitHub under the MIT licence. It is a Next.js app with a Postgres database (SQLite for local development), so you can run it for your club on your own server.",
  },
];

/** Illustrative transcript for the MCP mock-up (names from the demo club). */
export const MCP_CHAT = {
  user: "When's my next match, and who am I playing?",
  toolCall: "list_my_matches",
  answer:
    "You're on Court 1 now: Ana Ito & Finn Ng vs Ben Carter & Ella Fox, round 3 of the September 2026 Tournament. You lead the group at 1–0, and the top 2 go through to the knockout.",
};
