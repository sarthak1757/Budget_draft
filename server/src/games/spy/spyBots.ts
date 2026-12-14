import {
  aiClueFor,
  aiGuessFor,
  aiVoteFor,
  castSpyVote,
  endDiscussion,
  getCurrentClueGiver,
  skipClue,
  submitClue,
  submitGuess,
  type SpyAiContext,
  type SpyGameState,
} from "@budget-draft/shared";

// Quick Play bots in Spy: what a bot does next, and doing it. Same AI as
// Spy solo (shared/src/games/spy/ai.ts), so the rules are exactly the same.

export type SpyBotAction =
  { kind: "clue"; playerId: string } | { kind: "vote"; playerId: string } | { kind: "guess"; playerId: string } | { kind: "endDiscussion" }; // nobody left to talk: on to the vote

export function nextSpyBotAction(game: SpyGameState, botIds: readonly string[]): SpyBotAction | null {
  const isBot = (id: string) => botIds.includes(id);
  if (game.phase === "clues") {
    const giver = getCurrentClueGiver(game);
    return giver !== null && isBot(giver) ? { kind: "clue", playerId: giver } : null;
  }
  if (game.phase === "discussion") {
    const humanHere = game.players.some((player) => player.alive && player.isConnected && !isBot(player.id));
    return humanHere ? null : { kind: "endDiscussion" };
  }
  if (game.phase === "voting") {
    const voter = game.players.find((player) => player.alive && isBot(player.id) && game.votes[player.id] === undefined);
    return voter ? { kind: "vote", playerId: voter.id } : null;
  }
  if (game.phase === "guess" && game.guess !== null && isBot(game.guess.playerId)) {
    return { kind: "guess", playerId: game.guess.playerId };
  }
  return null;
}

// The new state after the bot's move. Never leaves the game stuck: if the AI's
// choice is refused, the bot skips its clue, votes for someone else, or picks the first word.
export function playSpyBot(game: SpyGameState, action: SpyBotAction, ctx: SpyAiContext, now: number): SpyGameState {
  if (action.kind === "endDiscussion") {
    return endDiscussion(game, now);
  }
  const first =
    action.kind === "clue"
      ? submitClue(game, action.playerId, aiClueFor(game, action.playerId, ctx), now)
      : action.kind === "vote"
        ? castSpyVote(game, action.playerId, aiVoteFor(game, action.playerId, ctx) ?? "", now)
        : submitGuess(game, action.playerId, aiGuessFor(game, action.playerId, ctx), now);
  if (first.ok) {
    return first.state;
  }
  if (action.kind === "clue") {
    return skipClue(game, now);
  }
  if (action.kind === "vote") {
    const other = game.players.find((player) => player.alive && player.id !== action.playerId)?.id ?? "";
    const fallback = castSpyVote(game, action.playerId, other, now);
    return fallback.ok ? fallback.state : game;
  }
  const fallback = submitGuess(game, action.playerId, game.guess?.options[0] ?? "", now);
  return fallback.ok ? fallback.state : game;
}
