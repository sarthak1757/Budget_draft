import type { AvatarId } from "../budget-draft/avatars";

export type SpyRole = "citizen" | "spy";
export type SpyTeam = "citizens" | "spies";
// Chaos: with no spies at all, voting out a citizen means nobody wins.
export type SpyWinner = SpyTeam | "nobody";

export interface SpySettings {
  spyCount: number; // 1–5, at most a third of the players
  undercover: boolean; // spies get a similar word instead of being told
  cluesPerVote: number; // clue rounds before each vote, 1–3
  clueSeconds: number; // online: seconds per clue
  discussionMinutes: number | null; // a timed discussion after the clues, before each vote (1–5 min), or none
  excludedPacks: string[]; // word packs (category slugs) the host turned off; [] = every pack
  noRepeats: boolean; // words dealt earlier in the session aren't picked again until all have been
  imposterHint: boolean; // the spy is told one vague hint word (never with Undercover)
  speedRound: boolean; // 10s clues, 30s discussion, 15s votes and guesses, one clue round
  chaos: boolean; // a random number of spies (0 up to the most allowed), and nobody is told how many
  emergencyMeeting: boolean; // once per game, any player still in can call an early vote during the clues
}

// One word of the seed data.
export interface SpyWordEntry {
  word: string;
  categorySlug: string;
  similar: string[];
  clues: string[]; // related one-word clues, for the AI players ([] for some custom words)
  hint: string | null; // one vague word for the imposter hint (never the pack name)
}

export interface SpyNewPlayer {
  id: string;
  name: string;
  avatar: AvatarId;
}

export interface SpyPlayer extends SpyNewPlayer {
  role: SpyRole;
  word: string | null; // what they were told: the secret, the undercover word, or nothing (spy)
  alive: boolean;
  isConnected: boolean;
}

export interface SpyClue {
  playerId: string;
  text: string | null; // null: their time ran out
  round: number; // which vote this clue led up to
}

export type SpyPhase = "clues" | "discussion" | "voting" | "guess" | "finished";

// The result of one vote, revealed once everyone has voted.
export interface SpyVoteResult {
  round: number;
  votes: Record<string, string | null>; // voter -> target (null: didn't vote)
  tally: Record<string, number>;
  eliminatedId: string | null; // null on a tie (or nobody voted)
  eliminatedRole: SpyRole | null;
  noImposter: boolean; // Chaos: "No imposter" got the most votes, which ends the game
}

export interface SpyEmergency {
  playerId: string; // who called it
  round: number; // the round it cut short
}

export interface SpyGuess {
  playerId: string;
  options: string[]; // shown only to the guesser
  guessed: string | null;
  correct: boolean | null;
}

// Online timers, in milliseconds. null in pass-and-play (no clocks).
export interface SpyClocks {
  clueMs: number;
  voteMs: number;
  guessMs: number;
}

// The full game. Lives only on the server (online) or in the one phone
// (pass-and-play). Never sent as it is: see toSpyPublicState / toSpyPrivateView.
export interface SpyGameState {
  phase: SpyPhase;
  settings: SpySettings;
  categorySlug: string; // the secret word's category: never shown until the game is over
  categoryName: string;
  secretWord: string;
  hint: string | null; // Imposter hint: the secret's hint word, only ever sent to a spy
  guessOptions: string[]; // the 8 words an eliminated spy picks from (never sent to anyone else)
  players: SpyPlayer[]; // seat order
  round: number; // 1-based, one per vote
  lap: number; // 1..cluesPerVote within the round
  starterId: string; // who gave the first clue of the game
  turnOrder: string[]; // alive players, this round's order
  turnIndex: number;
  clues: SpyClue[];
  votes: Record<string, string>; // this round's votes so far (secret until all are in)
  voteResults: SpyVoteResult[];
  guess: SpyGuess | null;
  emergency: SpyEmergency | null; // this game's emergency meeting, once called (once per game)
  winner: SpyWinner | null;
  scores: Record<string, number>; // this game's points
  clocks: SpyClocks | null;
  deadline: number | null; // when the current clue, vote or guess runs out
}

// ---- What players are sent ----

export interface SpyPublicPlayer {
  id: string;
  name: string;
  avatar: AvatarId;
  alive: boolean;
  isConnected: boolean;
  revealedRole: SpyRole | null; // only once eliminated, or when the game is over
}

export interface SpyPublicGuess {
  playerId: string;
  guessed: string | null;
  correct: boolean | null;
}

// Everyone gets this. It never holds the secret word (until the end) or an unrevealed role.
export interface SpyPublicState {
  phase: SpyPhase;
  categorySlug: string | null; // only when the game is over
  categoryName: string | null; // only when the game is over
  undercover: boolean;
  cluesPerVote: number;
  spyCount: number | null; // null in Chaos: nobody knows how many
  chaos: boolean; // the vote has a "No imposter" option
  players: SpyPublicPlayer[];
  round: number;
  lap: number;
  turnOrder: string[];
  currentPlayerId: string | null;
  clues: SpyClue[];
  votedIds: string[]; // who has voted this round, not for whom
  voteResults: SpyVoteResult[];
  guess: SpyPublicGuess | null;
  emergencyMeeting: boolean; // the setting is on
  emergency: SpyEmergency | null;
  winner: SpyWinner | null;
  secretWord: string | null; // only when the game is over
  scores: Record<string, number>;
  deadline: number | null;
}

// One player's own secret, sent only to them.
// With Undercover on, nobody is told their role: a spy gets a similar word and
// sees exactly what a citizen sees, until they're eliminated or the game ends.
export interface SpyPrivateView {
  word: string | null; // null: "You are the spy" (no category)
  role: SpyRole | null; // null while they can't know it (Undercover)
  hint: string | null; // Imposter hint: a spy's one vague word; always null for citizens
  guessOptions: string[] | null; // only for the eliminated spy, while they guess
  myVote: string | null; // who they voted for this round
}

// The Spy part of an online room's snapshot.
export interface SpyRoomSnapshot {
  settings: SpySettings;
  game: SpyPublicState | null; // null in the lobby
  scoreboard: SpyScoreboardEntry[]; // the running total across rematches
  customWordCount: number | null; // the host's own word list is in use (its words are never sent)
}

export interface SpyScoreboardEntry {
  playerId: string;
  name: string;
  points: number;
  games: number;
  // Session stats, for the end-of-session awards (0 on entries saved before them).
  imposterGames: number; // games played as a spy
  imposterWins: number; // ...and won
  correctVotes: number; // votes for a spy (or a right "No imposter")
  votesReceived: number; // votes against this player, every round
}

export interface SpySessionAwards {
  bestImposter: SpyScoreboardEntry | null; // most wins as a spy
  bestDetective: SpyScoreboardEntry | null; // most correct votes
  mostSuspected: SpyScoreboardEntry | null; // most votes received
}

// ---- Admin ----

export interface SpyAdminCategory {
  slug: string;
  name: string;
  emoji: string;
  wordCount: number;
}

export interface SpyAdminWord {
  id: string;
  word: string;
  similar: string[];
  clues: string[];
  hint: string;
}
