// Vote-kick in public rooms, as pure functions over plain data.
//
// - Any seated person can start a vote against another seated person.
// - It passes on a strict majority of the people who can vote (everyone
//   connected except the target and bots), with at least 2 votes, so one
//   person can never remove another alone.
// - A vote stays open for 60 seconds. If it runs out, nobody can vote on that
//   player again for 60 seconds; and whoever starts a vote can't start
//   another for 60 seconds.

export interface KickVote {
  targetId: string;
  voterIds: string[];
  expiresAt: number;
}

export interface VoteKickState {
  votes: KickVote[];
  targetCooldownUntil: Record<string, number>; // targetId -> no new vote before this
  starterCooldownUntil: Record<string, number>; // voterId -> can't start another before this
}

export function emptyVoteKicks(): VoteKickState {
  return { votes: [], targetCooldownUntil: {}, starterCooldownUntil: {} };
}

// Strict majority of those who can vote, and never fewer than 2.
export function votesNeeded(eligibleVoters: number): number {
  return Math.max(2, Math.floor(eligibleVoters / 2) + 1);
}

export interface KickVoteInput {
  voterId: string;
  targetId: string;
  eligibleVoterIds: readonly string[]; // connected people, the target and bots left out
  now: number;
  windowMs: number; // how long a vote stays open, and the cooldowns
}

export type KickVoteResult = { ok: false; error: string } | { ok: true; state: VoteKickState; passed: boolean };

function secondsLeft(until: number, now: number): number {
  return Math.max(1, Math.ceil((until - now) / 1000));
}

export function castKickVote(state: VoteKickState, input: KickVoteInput): KickVoteResult {
  const { voterId, targetId, eligibleVoterIds, now, windowMs } = input;
  if (voterId === targetId) {
    return { ok: false, error: "You can't vote to kick yourself" };
  }
  if (!eligibleVoterIds.includes(voterId)) {
    return { ok: false, error: "Only players in this game can vote" };
  }
  const needed = votesNeeded(eligibleVoterIds.length);
  if (eligibleVoterIds.length < needed) {
    return { ok: false, error: "A vote-kick needs at least 3 players" };
  }

  const open = state.votes.find((vote) => vote.targetId === targetId);
  let vote: KickVote;
  let starterCooldownUntil = state.starterCooldownUntil;
  if (open) {
    if (open.voterIds.includes(voterId)) {
      return { ok: false, error: "You already voted" };
    }
    vote = { ...open, voterIds: [...open.voterIds, voterId] };
  } else {
    const targetCooldown = state.targetCooldownUntil[targetId] ?? 0;
    if (targetCooldown > now) {
      return { ok: false, error: `There was just a vote on them. Try again in ${secondsLeft(targetCooldown, now)}s.` };
    }
    const starterCooldown = state.starterCooldownUntil[voterId] ?? 0;
    if (starterCooldown > now) {
      return { ok: false, error: `You can start another vote-kick in ${secondsLeft(starterCooldown, now)}s.` };
    }
    vote = { targetId, voterIds: [voterId], expiresAt: now + windowMs };
    starterCooldownUntil = { ...starterCooldownUntil, [voterId]: now + windowMs };
  }

  // Only votes from people who can still vote count (someone may have left).
  const counted = vote.voterIds.filter((id) => eligibleVoterIds.includes(id)).length;
  const passed = counted >= needed;
  const others = state.votes.filter((other) => other.targetId !== targetId);
  return {
    ok: true,
    passed,
    state: { ...state, starterCooldownUntil, votes: passed ? others : [...others, vote] },
  };
}

// Votes that ran out are dropped, and their target gets the cooldown.
// Returns the same state object when nothing expired.
export function expireKickVotes(state: VoteKickState, now: number, cooldownMs: number): VoteKickState {
  const expired = state.votes.filter((vote) => vote.expiresAt <= now);
  if (expired.length === 0) {
    return state;
  }
  const targetCooldownUntil = { ...state.targetCooldownUntil };
  for (const vote of expired) {
    targetCooldownUntil[vote.targetId] = now + cooldownMs;
  }
  return { ...state, targetCooldownUntil, votes: state.votes.filter((vote) => vote.expiresAt > now) };
}
