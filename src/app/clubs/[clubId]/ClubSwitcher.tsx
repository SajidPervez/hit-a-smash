"use client";

import { useRouter } from "next/navigation";

export default function ClubSwitcher({
  clubs,
  currentClubId,
}: {
  clubs: { id: string; name: string }[];
  currentClubId: string;
}) {
  const router = useRouter();

  return (
    <select
      defaultValue={currentClubId}
      onChange={(e) => router.push(`/clubs/${e.target.value}`)}
    >
      {clubs.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
