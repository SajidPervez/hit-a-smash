import { Badge } from "@/components/ui/badge";

/**
 * "WINNER: <name>". Pair and team names can be long, and Badge is a fixed-height
 * no-wrap pill, so on a phone the name ran out of its card. This one stays
 * inside its container and wraps onto a second line instead.
 */
export default function WinnerBadge({ name }: { name: string }) {
  return (
    <Badge className="h-auto min-h-5.5 max-w-full justify-start whitespace-normal py-1 text-left leading-snug">
      WINNER: {name.toUpperCase()}
    </Badge>
  );
}
