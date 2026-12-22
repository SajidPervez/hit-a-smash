import { CoffeeIcon } from "lucide-react";

import { BUY_ME_A_COFFEE_URL } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * Buy Me a Coffee's yellow button, built in place. Their embed script writes
 * the button with document.write, which wipes a React page when it runs after
 * load, and it loads third-party code and fonts on every visit. This is the
 * same link with the same look (#FFDD00, black Cookie lettering), and the
 * font is self-hosted by next/font (see layout.tsx).
 */
export default function BuyMeCoffeeButton({
  className,
}: {
  className?: string;
}) {
  return (
    <a
      href={BUY_ME_A_COFFEE_URL}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "inline-flex h-[60px] min-w-[210px] items-center gap-2 rounded-xl bg-[#FFDD00] px-6 font-[family-name:var(--font-cookie)] text-[28px] leading-none whitespace-nowrap text-black outline-none hover:brightness-95 focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <CoffeeIcon className="size-7 shrink-0" aria-hidden="true" />
      Buy me a coffee
    </a>
  );
}
