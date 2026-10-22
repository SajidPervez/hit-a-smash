import { prisma } from "@/lib/prisma";
import { MembershipStatus } from "@/generated/prisma/enums";
import {
  buildTournamentStartDateEmail,
  isEmailDeliveryConfigured,
  sendEmails,
} from "@/server/email/emailService";

/**
 * Formats a tournament start date for display in the UI and email. Dates are
 * stored as UTC midnight, so formatting pins UTC to keep the shown day stable
 * no matter which timezone the server renders in.
 */
export function formatTournamentStartDate(startsAt: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(startsAt);
}

/**
 * Emails every active member of the club that the tournament now has a start
 * date (or a changed one). Best-effort and unconfigured-delivery-safe: the
 * sender skips itself when Resend isn't set up, so enrollment never breaks
 * because an email couldn't be sent.
 */
export async function notifyMembersOfTournamentStartDate(input: {
  tournamentId: string;
  startsAt: Date;
  /** Origin of the request that set the date, for the tournament link. */
  origin: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) return;

  const club = await prisma.club.findUnique({
    where: { id: tournament.clubId },
    include: {
      memberships: {
        where: { status: MembershipStatus.ACTIVE },
        include: { user: { select: { email: true } } },
      },
    },
  });
  if (!club) return;

  if (!isEmailDeliveryConfigured()) {
    console.log(
      `[email] delivery not configured — skipped tournament start-date notice for ${club.memberships.length} member(s)`,
    );
  }

  const startsAtLabel = formatTournamentStartDate(input.startsAt);
  const url = `${input.origin}/clubs/${club.id}/tournaments/${tournament.id}`;

  await sendEmails(
    club.memberships.map((membership) =>
      buildTournamentStartDateEmail({
        to: membership.user.email,
        clubName: club.name,
        tournamentTitle: tournament.title,
        startsAtLabel,
        url,
      }),
    ),
  );
}
