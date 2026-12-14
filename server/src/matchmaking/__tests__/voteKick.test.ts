import { describe, expect, it } from "vitest";
import { castKickVote, emptyVoteKicks, expireKickVotes, votesNeeded, type VoteKickState } from "../voteKick";

const WINDOW = 60_000;

function vote(state: VoteKickState, voterId: string, targetId: string, eligible: string[], now = 0) {
  return castKickVote(state, { voterId, targetId, eligibleVoterIds: eligible, now, windowMs: WINDOW });
}

describe("votesNeeded", () => {
  it("is a strict majority, never fewer than 2", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(votesNeeded)).toEqual([2, 2, 2, 3, 3, 4, 4]);
  });
});

describe("castKickVote", () => {
  // Five people: the target "t" and four who can vote.
  const eligible = ["a", "b", "c", "d"];

  it("passes on a strict majority of the others", () => {
    const first = vote(emptyVoteKicks(), "a", "t", eligible);
    expect(first.ok && first.passed).toBe(false);
    if (!first.ok) throw new Error(first.error);
    const second = vote(first.state, "b", "t", eligible);
    expect(second.ok && second.passed).toBe(false); // 2 of 4 is not a majority
    if (!second.ok) throw new Error(second.error);
    const third = vote(second.state, "c", "t", eligible);
    expect(third.ok && third.passed).toBe(true);
    if (third.ok) expect(third.state.votes).toEqual([]);
  });

  it("refuses double votes, self-votes, outsiders, and rooms too small to vote", () => {
    const first = vote(emptyVoteKicks(), "a", "t", eligible);
    if (!first.ok) throw new Error(first.error);
    expect(vote(first.state, "a", "t", eligible)).toEqual({ ok: false, error: "You already voted" });
    expect(vote(first.state, "a", "a", eligible).ok).toBe(false);
    expect(vote(first.state, "zz", "t", eligible).ok).toBe(false);
    // Two people: one can't remove the other alone.
    expect(vote(emptyVoteKicks(), "a", "t", ["a"])).toEqual({ ok: false, error: "A vote-kick needs at least 3 players" });
  });

  it("counts only voters who can still vote", () => {
    const first = vote(emptyVoteKicks(), "a", "t", eligible);
    const second = first.ok ? vote(first.state, "b", "t", eligible) : first;
    if (!second.ok) throw new Error(second.error);
    // "a" left: b and c are 2 of the 3 still here, a majority.
    const third = vote(second.state, "c", "t", ["b", "c", "d"]);
    expect(third.ok && third.passed).toBe(true);
  });

  it("puts a 60s cooldown on the target after a vote runs out, and on whoever started one", () => {
    const first = vote(emptyVoteKicks(), "a", "t", eligible, 0);
    if (!first.ok) throw new Error(first.error);
    expect(vote(first.state, "a", "b", eligible, 1000)).toEqual({ ok: false, error: "You can start another vote-kick in 59s." });

    const expired = expireKickVotes(first.state, WINDOW, WINDOW);
    expect(expired.votes).toEqual([]);
    expect(vote(expired, "b", "t", eligible, WINDOW + 1000)).toEqual({
      ok: false,
      error: "There was just a vote on them. Try again in 59s.",
    });
    expect(vote(expired, "b", "t", eligible, 2 * WINDOW).ok).toBe(true);
    expect(expireKickVotes(expired, WINDOW + 5, WINDOW)).toBe(expired);
  });
});
