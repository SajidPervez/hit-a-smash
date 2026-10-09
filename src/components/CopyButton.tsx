"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function CopyButton({
  value,
  label = "Copy",
  ariaLabel,
}: {
  value: string;
  label?: string;
  /** Accessible name; defaults to `Copy ${label}` for short labels. */
  ariaLabel?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can fail (permissions, non-secure context); the
      // code is visible on screen either way.
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleCopy}
      aria-label={ariaLabel ?? `Copy ${label}`}
    >
      {copied ? (
        <CheckIcon className="size-3.5 text-emerald-400" aria-hidden="true" />
      ) : (
        <CopyIcon className="size-3.5" aria-hidden="true" />
      )}
      {copied ? "Copied" : label}
    </Button>
  );
}
