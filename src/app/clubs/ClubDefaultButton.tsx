"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StarIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Marks a club as the user's default (persisted active club). */
export default function ClubDefaultButton({ clubId }: { clubId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      disabled={pending}
      aria-busy={pending}
      onClick={async () => {
        setPending(true);
        await fetch("/api/clubs/active", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ clubId }),
        });
        setPending(false);
        router.refresh();
      }}
    >
      <StarIcon className="size-3" data-icon="inline-start" />
      {pending ? "Setting…" : "Set as default"}
    </Button>
  );
}
