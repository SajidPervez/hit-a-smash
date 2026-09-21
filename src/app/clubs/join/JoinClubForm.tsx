"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function JoinClubForm() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch("/api/clubs/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inviteCode }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not join club",
      );
      return;
    }

    const body = await response.json();
    if (body.membership.status === "PENDING") {
      router.push(`/onboarding/${body.membership.id}`);
    } else {
      router.push(`/clubs/${body.membership.clubId}`);
    }
    // Re-fetch server components so the layout's nav (club list) reflects
    // the club that was just joined.
    router.refresh();
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Card>
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <Link
            href="/clubs"
            className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
            All your clubs
          </Link>
          <span className="eyebrow text-primary">INVITE CODE</span>
          <CardTitle as="h1" className="text-2xl">
            Join a club
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-5 pt-6" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-2">
              <Label className="eyebrow" htmlFor="inviteCode">
                Invite code
              </Label>
              <Input
                id="inviteCode"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                className="h-11 text-center font-mono text-lg font-semibold tracking-[0.2em] uppercase"
                placeholder="5M752D"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                required
              />
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting ? "Joining…" : "Join club"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
