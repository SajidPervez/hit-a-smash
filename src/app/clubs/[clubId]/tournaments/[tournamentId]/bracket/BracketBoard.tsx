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
      <div className="empty-state">
        <p className="empty-state-title">Bracket not generated yet</p>
        <p className="empty-state-subtitle">
          The bracket appears when the tournament reaches knockout play.
        </p>
      </div>
    );
  }

  return (
    <div className="bracket-scroll" aria-label="Tournament bracket">
      <div className="bracket-board">
        {rounds.map((round) => (
          <section className="bracket-round" key={round.round}>
            <h2 className="bracket-round-title">{round.label}</h2>
            <div className="bracket-round-matches">
              {round.matches.map((match) => (
                <article className="bracket-match" key={match.id}>
                  <div
                    className={`bracket-entrant${
                      match.winnerName === match.entrantAName ? " winner" : ""
                    }`}
                  >
                    <span>{match.entrantAName}</span>
                    <span className="bracket-score">
                      {match.scoreA ?? "—"}
                    </span>
                  </div>
                  <div
                    className={`bracket-entrant${
                      match.winnerName === match.entrantBName ? " winner" : ""
                    }`}
                  >
                    <span>{match.entrantBName}</span>
                    <span className="bracket-score">
                      {match.scoreB ?? "—"}
                    </span>
                  </div>
                  <span className="bracket-status">
                    {match.winnerName
                      ? `${match.winnerName} advances`
                      : "Awaiting result"}
                  </span>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
