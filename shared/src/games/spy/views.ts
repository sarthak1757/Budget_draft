import { getCurrentClueGiver, getSpyPlayer } from "./engine";
import type { SpyGameState, SpyPrivateView, SpyPublicState } from "./types";

// What every player (and spectator) may see. The secret word and the roles
// stay out until they're revealed; votes show who has voted, not for whom.
export function toSpyPublicState(state: SpyGameState): SpyPublicState {
  const over = state.phase === "finished";
  return {
    phase: state.phase,
    // The category would be a hint for the spy, so it stays hidden until the end.
    categorySlug: over ? state.categorySlug : null,
    categoryName: over ? state.categoryName : null,
    undercover: state.settings.undercover,
    cluesPerVote: state.settings.cluesPerVote,
    // Chaos: how many spies there are is never told, not even the host's setting.
    spyCount: state.settings.chaos ? null : state.settings.spyCount,
    chaos: state.settings.chaos,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      alive: player.alive,
      isConnected: player.isConnected,
      revealedRole: over || !player.alive ? player.role : null,
    })),
    round: state.round,
    lap: state.lap,
    turnOrder: state.turnOrder,
    currentPlayerId: getCurrentClueGiver(state),
    clues: state.clues,
    votedIds: Object.keys(state.votes),
    voteResults: state.voteResults,
    guess: state.guess === null ? null : { playerId: state.guess.playerId, guessed: state.guess.guessed, correct: state.guess.correct },
    emergencyMeeting: state.settings.emergencyMeeting,
    emergency: state.emergency ?? null,
    winner: state.winner,
    secretWord: over ? state.secretWord : null,
    scores: state.scores,
    deadline: state.deadline,
  };
}

// One player's own view: their word (or "you are the spy"), and the guess
// options if they're the spy who was just voted out. null for anyone not playing.
export function toSpyPrivateView(state: SpyGameState, playerId: string): SpyPrivateView | null {
  const player = getSpyPlayer(state, playerId);
  if (!player) {
    return null;
  }
  // Undercover: nobody knows their role until they're out or the game ends.
  const roleKnown = !state.settings.undercover || !player.alive || state.phase === "finished";
  const guessing = state.phase === "guess" && state.guess?.playerId === playerId;
  // The hint goes to spies only, and only while they know they're the spy.
  const hint = player.role === "spy" && !state.settings.undercover ? state.hint : null;
  return {
    word: player.word,
    role: roleKnown ? player.role : null,
    hint,
    guessOptions: guessing ? (state.guess?.options ?? null) : null,
    myVote: state.votes[playerId] ?? null,
  };
}
