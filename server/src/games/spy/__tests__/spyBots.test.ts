import { describe, expect, it } from "vitest";
import type { SpyGameState, SpyPlayer } from "@budget-draft/shared";
import { nextSpyBotAction } from "../spyBots";

function player(id: string, extra: Partial<SpyPlayer> = {}): SpyPlayer {
  return { id, name: id, avatar: "fox", role: "citizen", word: "Dog", alive: true, isConnected: true, ...extra } as SpyPlayer;
}

// Only the fields nextSpyBotAction reads.
function game(extra: Partial<SpyGameState>): SpyGameState {
  return {
    phase: "clues",
    players: [player("human"), player("bot1"), player("bot2")],
    turnOrder: ["human", "bot1", "bot2"],
    turnIndex: 0,
    votes: {},
    guess: null,
    ...extra,
  } as SpyGameState;
}

const BOTS = ["bot1", "bot2"];

describe("nextSpyBotAction", () => {
  it("gives a clue only on a bot's turn", () => {
    expect(nextSpyBotAction(game({ turnIndex: 0 }), BOTS)).toBeNull();
    expect(nextSpyBotAction(game({ turnIndex: 1 }), BOTS)).toEqual({ kind: "clue", playerId: "bot1" });
  });

  it("votes with each bot that hasn't voted yet", () => {
    expect(nextSpyBotAction(game({ phase: "voting", votes: { bot1: "human" } }), BOTS)).toEqual({ kind: "vote", playerId: "bot2" });
    expect(nextSpyBotAction(game({ phase: "voting", votes: { bot1: "human", bot2: "human" } }), BOTS)).toBeNull();
  });

  it("leaves the discussion to the people, unless nobody is left to talk", () => {
    expect(nextSpyBotAction(game({ phase: "discussion" }), BOTS)).toBeNull();
    const away = game({ phase: "discussion", players: [player("human", { isConnected: false }), player("bot1"), player("bot2")] });
    expect(nextSpyBotAction(away, BOTS)).toEqual({ kind: "endDiscussion" });
  });

  it("guesses when the voted-out spy is a bot", () => {
    const guessing = game({ phase: "guess", guess: { playerId: "bot2" } as SpyGameState["guess"] });
    expect(nextSpyBotAction(guessing, BOTS)).toEqual({ kind: "guess", playerId: "bot2" });
  });
});
