"use client";

import { useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import ManageSkillDialog, {
  type SkillEnrollmentNotice,
} from "./ManageSkillDialog";
import MemberActionsMenu from "./MemberActionsMenu";
import { skillLevelName } from "@/lib/skillLevels";

export type MemberListMember = {
  id: string;
  name: string;
  role: string;
  status: string;
  /** Effective club skill (admin override when set, otherwise calculated). */
  skillLevel: number | null;
  /** The active admin override, or null. */
  skillOverride: number | null;
  /** The rounded calculated average, for override context in the dialog. */
  calculatedSkill: number | null;
  peerRatingAverage: number | null;
  peerRatingCount: number;
};

/**
 * The club roster with one skill-management entry point per row. Club skill
 * is the primary indicator; member ratings (average + count) are secondary
 * and are never shown as zero for an unrated player — "No member ratings
 * yet" distinguishes missing ratings from a missing club skill.
 */
export default function MemberList({
  clubId,
  clubName,
  viewerMembershipId,
  viewerIsAdmin,
  members,
  myRatingByMember,
  enrollmentNoticesByMember,
}: {
  clubId: string;
  clubName: string;
  viewerMembershipId: string;
  viewerIsAdmin: boolean;
  members: MemberListMember[];
  /** The viewer's own peer rating per membership id (absent = not rated). */
  myRatingByMember: Record<string, number | null>;
  enrollmentNoticesByMember: Record<string, SkillEnrollmentNotice[]>;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "no-skill">("all");
  const [sort, setSort] = useState<"name" | "skill">("name");

  const visibleMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = members.filter((member) => {
      if (query && !member.name.toLowerCase().includes(query)) return false;
      if (filter === "no-skill" && member.skillLevel !== null) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sort === "skill") {
        const skillA = a.skillLevel ?? -1;
        const skillB = b.skillLevel ?? -1;
        if (skillA !== skillB) return skillB - skillA;
      }
      return a.name.localeCompare(b.name);
    });
  }, [members, search, filter, sort]);

  const missingSkillCount = members.filter(
    (member) => member.skillLevel === null,
  ).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="member-search" className="text-muted-foreground">
            Search players
          </Label>
          <Input
            id="member-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name"
            className="sm:w-56"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="member-filter" className="text-muted-foreground">
            Show
          </Label>
          <Select
            value={filter}
            onValueChange={(value) => {
              if (value === "all" || value === "no-skill") setFilter(value);
            }}
          >
            <SelectTrigger id="member-filter" className="w-full sm:w-44" aria-label="Filter members">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All members</SelectItem>
              <SelectItem value="no-skill">
                Skill not set
                {missingSkillCount > 0 ? ` (${missingSkillCount})` : ""}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="member-sort" className="text-muted-foreground">
            Sort by
          </Label>
          <Select
            value={sort}
            onValueChange={(value) => {
              if (value === "name" || value === "skill") setSort(value);
            }}
          >
            <SelectTrigger id="member-sort" className="w-full sm:w-40" aria-label="Sort members">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="skill">Club skill</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {members.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-elevated px-4 py-8 text-center text-sm text-muted-foreground">
          No members yet. Share the invite code to bring your crew in.
        </p>
      ) : visibleMembers.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-elevated px-4 py-8 text-center text-sm text-muted-foreground">
          {filter === "no-skill"
            ? "Every member has a club skill set."
            : `No players match “${search.trim()}”.`}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {visibleMembers.map((member) => {
            const isSelf = member.id === viewerMembershipId;
            const isActive = member.status === "ACTIVE";
            // Server-side rules mirrored for the UI: the club-skill override
            // section is admin-on-other-member only (a player's own
            // self-assessment is edited on the Profile page), and active
            // members rate other active members (never themselves).
            const canSetOverride = isActive && viewerIsAdmin && !isSelf;
            const canRate = isActive && !isSelf;
            const showSkillDialog = canSetOverride || canRate;
            const triggerLabel = viewerIsAdmin ? "Manage skill" : "Rate skill";
            const canPromote =
              viewerIsAdmin && isActive && member.role !== "ADMIN";
            const canRemove = viewerIsAdmin && member.role !== "ADMIN";

            return (
              <li
                key={member.id}
                className="flex flex-col gap-2.5 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {member.name}
                    </span>
                    {member.role === "ADMIN" && (
                      <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                        Admin
                      </span>
                    )}
                    {member.status === "PENDING" && (
                      <span className="rounded-md bg-gold/10 px-1.5 py-0.5 text-xs font-medium text-gold">
                        Pending setup
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-col gap-0.5 text-sm text-muted-foreground sm:flex-row sm:items-baseline sm:gap-3">
                    <span>
                      <span className="font-medium text-foreground">
                        Club skill:{" "}
                        {member.skillLevel === null
                          ? "not set"
                          : `${member.skillLevel} — ${skillLevelName(member.skillLevel)}`}
                      </span>
                      {member.skillOverride != null && (
                        <span className="ml-1.5 rounded-md bg-gold/10 px-1.5 py-0.5 text-xs font-medium text-gold">
                          Admin override
                        </span>
                      )}
                    </span>
                    <span aria-hidden="true" className="hidden sm:inline">
                      ·
                    </span>
                    <span>
                      Member ratings:{" "}
                      {member.peerRatingCount > 0
                        ? `${member.peerRatingAverage?.toFixed(1)} average · ${member.peerRatingCount} ${member.peerRatingCount === 1 ? "rating" : "ratings"}`
                        : "No member ratings yet"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {showSkillDialog && (
                    <ManageSkillDialog
                      membershipId={member.id}
                      memberName={member.name}
                      triggerLabel={triggerLabel}
                      canManageClubSkill={canSetOverride}
                      canRate={canRate}
                      clubSkill={member.skillLevel}
                      calculatedSkill={member.calculatedSkill}
                      skillOverride={member.skillOverride}
                      myRating={myRatingByMember[member.id] ?? null}
                      enrollmentNotices={
                        enrollmentNoticesByMember[member.id] ?? []
                      }
                    />
                  )}
                  {viewerIsAdmin && (
                    <MemberActionsMenu
                      clubId={clubId}
                      clubName={clubName}
                      membershipId={member.id}
                      memberName={member.name}
                      canPromote={canPromote}
                      canRemove={canRemove}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}