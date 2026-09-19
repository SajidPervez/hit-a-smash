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

function BracketRow({
  name,
  score,
  isWinner,
  decided,
}: {
  name: string;
  score: number | null;
  isWinner: boolean;
  decided: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 px-2.5 py-1.5 text-[0.8125rem]",
        isWinner
          ? "font-semibold text-primary"
          : decided
            ? "text-muted-foreground"
            : "text-foreground",
      )}
    >
      <span className="min-w-0 truncate">{name}</span>
      <span
        className={cn(
          "font-heading text-base font-bold tabular-nums tracking-tight",
          isWinner ? "text-primary" : "text-muted-foreground",
        )}
      >
        {score ?? "–"}
      </span>
    </div>
  );
}

export default function BracketBoard({ rounds }: { rounds: BracketRound[] }) {
  if (rounds.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        <p className="font-heading text-base font-semibold text-foreground">
          Bracket not generated yet
        </p>
        <p className="mt-1">
          The bracket appears when the tournament reaches knockout play.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto" aria-label="Tournament bracket">
      <div className="flex min-w-max gap-6 pb-2">
        {rounds.map((round, roundIndex) => (
          <section className="flex w-60 flex-col gap-3" key={round.round}>
            <div className="flex items-center justify-between">
              <h2 className="eyebrow">{round.label}</h2>
              <span className="font-mono text-[0.625rem] text-muted-foreground">
                R{roundIndex + 1}
              </span>
            </div>
            <div className="flex flex-col justify-around gap-3">
              {round.matches.map((match) => {
                const decided = match.winnerName !== null;
                const winnerIsA = match.winnerName === match.entrantAName;
                const winnerIsB = match.winnerName === match.entrantBName;
                return (
                  <article
                    className={cn(
                      "divide-y divide-border/60 overflow-hidden rounded-lg border bg-elevated",
                      decided ? "border-border" : "border-border border-dashed",
                    )}
                    key={match.id}
                  >
                    <BracketRow
                      name={match.entrantAName}
                      score={match.scoreA}
                      isWinner={winnerIsA}
                      decided={decided}
                    />
                    <BracketRow
                      name={match.entrantBName}
                      score={match.scoreB}
                      isWinner={winnerIsB}
                      decided={decided}
                    />
                    <p
                      className={cn(
                        "px-2.5 py-1.5 font-mono text-[0.625rem] uppercase tracking-[0.08em]",
                        decided ? "text-primary" : "text-muted-foreground",
                      )}
                    >
                      {match.winnerName
                        ? `${match.winnerName} advances`
                        : "Awaiting result"}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
