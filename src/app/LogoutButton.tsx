"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

export default function LogoutButton() {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="font-mono whitespace-nowrap"
      onClick={handleLogout}
      disabled={loggingOut}
      aria-busy={loggingOut}
    >
      {loggingOut ? "Logging out…" : "Log out"}
    </Button>
  );
}
