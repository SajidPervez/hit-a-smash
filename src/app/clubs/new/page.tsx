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

export default function NewClubPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch("/api/clubs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not create club",
      );
      return;
    }

    const body = await response.json();
    // Re-fetch server components so the layout's nav (club list) reflects
    // the club that was just created.
    router.push(`/clubs/${body.club.id}`);
    router.refresh();
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Link
        href="/clubs"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        All your clubs
      </Link>

      <Card>
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <span className="eyebrow text-primary">NEW CLUB</span>
          <CardTitle as="h1" className="text-2xl">
            Create a club
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-5 pt-6">
            <div className="flex flex-col gap-2">
              <Label className="eyebrow" htmlFor="name">
                Club name
              </Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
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
              {submitting ? "Creating…" : "Create club"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
