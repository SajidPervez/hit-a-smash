import { cn } from "@/lib/utils";

type BracketMatch = {
  id: string;
  entrantAName: string;
  entrantBName: string;
  scoreA: number | null;
  scoreB: number | null;
  winnerName: string | null;
};

type BracketRound = {
  round: number;
  label: string;
  matches: BracketMatch[];
};

export default function BracketBoard({ rounds }: { rounds: BracketRound[] }) {
  if (rounds.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Bracket not generated yet</p>
        <p className="mt-1">
          The bracket appears when the tournament reaches knockout play.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto" aria-label="Tournament bracket">
      <div className="flex min-w-max gap-6 pb-2">
        {rounds.map((round) => (
          <section className="flex w-56 flex-col gap-3" key={round.round}>
            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {round.label}
            </h2>
            <div className="flex flex-col gap-3">
              {round.matches.map((match) => (
                <article
                  className="rounded-md border border-border bg-card p-3 text-sm"
                  key={match.id}
                >
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2 rounded px-1 py-0.5",
                      match.winnerName === match.entrantAName &&
                        "bg-primary/10 font-medium text-primary",
                    )}
                  >
                    <span>{match.entrantAName}</span>
                    <span className="font-mono tabular-nums">
                      {match.scoreA ?? "—"}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2 rounded px-1 py-0.5",
                      match.winnerName === match.entrantBName &&
                        "bg-primary/10 font-medium text-primary",
                    )}
                  >
                    <span>{match.entrantBName}</span>
                    <span className="font-mono tabular-nums">
                      {match.scoreB ?? "—"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {match.winnerName
                      ? `${match.winnerName} advances`
                      : "Awaiting result"}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
