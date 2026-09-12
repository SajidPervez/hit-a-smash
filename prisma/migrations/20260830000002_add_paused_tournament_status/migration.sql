-- Extend the tournament lifecycle with a readable, write-frozen paused state.
ALTER TYPE "TournamentStatus" ADD VALUE 'PAUSED' AFTER 'ACTIVE';
