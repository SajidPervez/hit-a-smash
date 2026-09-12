"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function BracketLiveRefresh() {
  const router = useRouter();

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    };
    const intervalId = window.setInterval(refresh, 5000);
    return () => window.clearInterval(intervalId);
  }, [router]);

  return null;
}
