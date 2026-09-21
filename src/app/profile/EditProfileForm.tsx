"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function EditProfileForm({
  name: initialName,
  email: initialEmail,
}: {
  name: string;
  email: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [currentPassword, setCurrentPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const emailChanged = email.trim() !== initialEmail;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch("/api/user/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        ...(emailChanged ? { currentPassword } : {}),
      }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not save",
      );
      return;
    }

    setCurrentPassword("");
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Edit profile"
      className="flex max-w-md flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <Label className="eyebrow" htmlFor="profile-name">
          Name
        </Label>
        <Input
          id="profile-name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label className="eyebrow" htmlFor="profile-email">
          Email
        </Label>
        <Input
          id="profile-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>

      {emailChanged && (
        <div className="flex flex-col gap-2">
          <Label className="eyebrow" htmlFor="profile-current-password">
            Current password
          </Label>
          <Input
            id="profile-current-password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <p className="text-xs text-muted-foreground">
            Confirm your current password to change your email.
          </p>
        </div>
      )}

      {error && (
        <p
          className="text-sm text-destructive"
          role="alert"
          aria-live="polite"
        >
          {error}
        </p>
      )}

      <Button
        type="submit"
        size="sm"
        className="self-start"
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
