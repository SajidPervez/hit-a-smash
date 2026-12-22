"use client";

import { PrinterIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Prints the checklist: everything else on the page is hidden in print. */
export default function PrintChecklistButton() {
  return (
    <Button type="button" variant="outline" onClick={() => window.print()}>
      <PrinterIcon aria-hidden="true" />
      Print the checklist
    </Button>
  );
}
