import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SPY_SETTINGS, SPY_CATEGORY_SLUGS, SPY_NO_IMPOSTER } from "@budget-draft/shared";
import { loadAllSpySeedFiles } from "../../../seed/spyWords";
import { readyAll, SocketTestHarness } from "../../../test/socketTestUtils";
import {
  createSpyRoom as createRoomOn,
  game,
  playClues,
  secretOf,
  seat as seatOn,
  spiesOf,
  startSpyGame as startOn,
  voteAll,
  waitFor,
  type Seat,
} from "./spyTestUtils";

const harness = new SocketTestHarness();

// Long enough that a slow test machine never misses a turn (the timeout test has its own file).
const createSpyRoom = () => createRoomOn(harness);
const seat = (code: string, name: string) => seatOn(harness, code, name);
const startSpyGame = (names: string[], settings?: Parameters<typeof startOn>[2]) => startOn(harness, names, settings);

beforeAll(() => harness.start({ timers: { turnSeconds: 10, bidSeconds: 10, voteSeconds: 10 } }));
afterEach(() => harness.disconnectAll());
afterAll(() => harness.stop());

describe("online Spy", () => {
  it("creates a Spy room with up to 20 seats", async () => {
    const code = await createSpyRoom();
    const info = (await (await fetch(`${harness.url}/api/rooms/${code}`)).json()) as { gameType: string; maxPlayers: number };
    expect(info).toMatchObject({ gameType: "spy", maxPlayers: 20 });
  });

  it("never sends the secret word, its category or anyone's role to the spy while the game runs", async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"]);
    const [spy] = spiesOf(seats);
    if (!spy) throw new Error("no spy");
    const secret = secretOf(seats);
    expect(secret.length).toBeGreaterThan(0);
    expect(spy.view).toEqual({ word: null, role: "spy", hint: null, guessOptions: null, myVote: null });
    expect(game(spy).categoryName).toBeNull();

    // Citizens are voted out until the spy wins, so the spy never gets the guess options.
    while (game(spy).phase !== "finished") {
      await playClues(seats);
      const victim = seats.find((s) => s !== spy && game(spy).players.find((p) => p.id === s.id)?.alive);
      if (!victim) throw new Error("no victim");
      await voteAll(seats, (voter) => (voter === victim ? spy.id : victim.id));
    }
    expect(game(spy).winner).toBe("spies");

    // Everything the spy received before the final reveal.
    const finishedAt = spy.events.findIndex((e) => e.event === "room:update" && e.json.includes('"phase":"finished"'));
    const beforeEnd = spy.events.slice(0, finishedAt);
    expect(beforeEnd.length).toBeGreaterThan(10);
    // The category is only known now, at the end; it was never sent before.
    const category = { name: game(spy).categoryName ?? "", slug: game(spy).categorySlug ?? "" };
    expect(category.name.length).toBeGreaterThan(0);
    // Whole words only: a short word like "Bed" can turn up inside a random player id.
    const wholeWord = (value: string) => new RegExp(`(?<![a-z0-9])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "i");
    for (const { json } of beforeEnd) {
      expect(json).not.toMatch(wholeWord(secret));
      expect(json).not.toMatch(wholeWord(category.name));
      expect(json).not.toContain(`"${category.slug}"`);
    }
    // Other players' roles were never in a snapshot before they were revealed.
    for (const { event, json } of beforeEnd) {
      if (event === "room:update") {
        expect(json).not.toMatch(/"revealedRole":"spy"/);
      }
    }
    // At the end the word and the spy are revealed to everyone (and the check above would spot them).
    expect(game(spy).secretWord).toBe(secret);
    const finished = spy.events[finishedAt]?.json ?? "";
    expect(finished).toMatch(wholeWord(secret));
    expect(finished).toMatch(wholeWord(category.name));
    expect(spy.events.some((e) => e.json.includes(`"categoryName":"${category.name}"`))).toBe(true);
    expect(spy.room.spy?.scoreboard.find((entry) => entry.playerId === spy.id)?.points).toBe(4);
  });

  it("rejects an empty clue, or one containing the secret word, and a clue out of turn", async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"]);
    const watcher = seats[0] as Seat;
    const current = seats.find((s) => s.id === game(watcher).currentPlayerId) as Seat;
    const other = seats.find((s) => s !== current) as Seat;
    expect(await other.client.emitWithAck("spy:clue", { text: "hello" })).toEqual({ ok: false, error: "It's not your turn" });
    expect(await current.client.emitWithAck("spy:clue", { text: "   " })).toEqual({ ok: false, error: "Type a clue first" });
    expect(await current.client.emitWithAck("spy:clue", { text: 42 } as never)).toEqual({ ok: false, error: "Type a one-word clue" });
    if (current.view?.word) {
      expect(await current.client.emitWithAck("spy:clue", { text: current.view.word.replace(/\s/g, "").toUpperCase() })).toEqual({
        ok: false,
        error: "Your clue can't contain the secret word",
      });
    }
    expect(await current.client.emitWithAck("spy:clue", { text: "Fine" })).toEqual({ ok: true, data: null });
  });

  it("Speed Round: 10-second clues, then a 15-second vote after a single clue round", async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"], { speedRound: true, cluesPerVote: 3, clueSeconds: 60 });
    const [a] = seats as [Seat];
    expect(game(a).cluesPerVote).toBe(1);
    const clueLeft = (game(a).deadline ?? 0) - Date.now();
    expect(clueLeft).toBeGreaterThan(5_000);
    expect(clueLeft).toBeLessThanOrEqual(10_000);
    await playClues(seats);
    await waitFor(() => game(a).phase === "discussion");
    const talkLeft = (game(a).deadline ?? 0) - Date.now();
    expect(talkLeft).toBeGreaterThan(25_000);
    expect(talkLeft).toBeLessThanOrEqual(30_000);
    expect(await a.client.emitWithAck("spy:endDiscussion")).toEqual({ ok: true, data: null });
    await waitFor(() => game(a).phase === "voting");
    const voteLeft = (game(a).deadline ?? 0) - Date.now();
    expect(voteLeft).toBeGreaterThan(10_000);
    expect(voteLeft).toBeLessThanOrEqual(15_000);
  });

  it("Discussion: a timed chat after the clues for players still in, and only the host ends it early", async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"], { discussionMinutes: 2 });
    const [host, guest] = seats as [Seat, Seat];
    expect(game(host).deadline).not.toBeNull();
    // No chat during the clues.
    expect(await guest.client.emitWithAck("chat:send", { text: "psst" })).toEqual({ ok: false, error: "Chat opens during the discussion" });
    await playClues(seats);
    await waitFor(() => seats.every((s) => game(s).phase === "discussion"));
    const left = (game(host).deadline ?? 0) - Date.now();
    expect(left).toBeGreaterThan(100_000);
    expect(left).toBeLessThanOrEqual(120_000);
    expect(await guest.client.emitWithAck("spy:vote", { targetId: host.id })).toEqual({ ok: false, error: "It's not time to vote" });
    expect(await guest.client.emitWithAck("chat:send", { text: "It's Ben, surely" })).toEqual({ ok: true, data: null });
    await waitFor(() => host.room.chat.some((message) => message.text === "It's Ben, surely"));
    expect(await guest.client.emitWithAck("spy:endDiscussion")).toEqual({ ok: false, error: "Only the host can start the vote early" });
    expect(await host.client.emitWithAck("spy:endDiscussion")).toEqual({ ok: true, data: null });
    await waitFor(() => seats.every((s) => game(s).phase === "voting"));
    expect(await host.client.emitWithAck("spy:endDiscussion")).toEqual({ ok: false, error: "There's no discussion to end" });
    expect(await guest.client.emitWithAck("chat:send", { text: "too late" })).toEqual({
      ok: false,
      error: "Chat opens during the discussion",
    });
  });

  it('Chaos with 6 players: the number of spies is never sent, and only Chaos takes a "No imposter" vote', async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev", "Esha", "Farid"], { chaos: true, spyCount: 2 });
    const [a] = seats as [Seat];
    expect(game(a).chaos).toBe(true);
    await playClues(seats);
    // Everyone votes "No imposter": the game ends either way, and only then are roles shown.
    await voteAll(seats, () => SPY_NO_IMPOSTER);
    await waitFor(() => seats.every((s) => game(s).phase === "finished"));
    const spies = game(a).players.filter((player) => player.revealedRole === "spy").length;
    expect(game(a).winner).toBe(spies === 0 ? "citizens" : "spies");
    for (const s of seats) {
      // Until the end, no snapshot carries a count, and nobody's role but your own.
      const before = s.events.filter((e) => !e.json.includes('"phase":"finished"'));
      for (const { event, json } of before) {
        if (event === "room:update" && json.includes('"round"')) {
          expect(json).toContain('"spyCount":null');
          expect(json).not.toMatch(/"revealedRole":"(spy|citizen)"/);
        }
      }
    }
  });

  it('a "No imposter" vote is turned down outside Chaos', async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"]);
    await playClues(seats);
    const [a] = seats as [Seat];
    expect(await a.client.emitWithAck("spy:vote", { targetId: SPY_NO_IMPOSTER })).toEqual({
      ok: false,
      error: "Vote for someone still in the game",
    });
  });

  it("Emergency meeting: once per game, anyone still in calls an early vote", async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"], { emergencyMeeting: true });
    const [a] = seats as [Seat];
    const caller = seats.find((s) => s.id !== game(a).currentPlayerId) as Seat;
    expect(await caller.client.emitWithAck("spy:emergency")).toEqual({ ok: false, error: "Wait for the first clue of the round" });
    const first = seats.find((s) => s.id === game(a).currentPlayerId) as Seat;
    expect((await first.client.emitWithAck("spy:clue", { text: "Hmm" })).ok).toBe(true);
    await waitFor(() => game(a).clues.length === 1);
    expect(await caller.client.emitWithAck("spy:emergency")).toEqual({ ok: true, data: null });
    await waitFor(() => seats.every((s) => game(s).phase === "voting"));
    expect(game(a).emergency).toEqual({ playerId: caller.id, round: 1 });
    expect(await first.client.emitWithAck("spy:emergency")).toEqual({ ok: false, error: "The emergency meeting has already been called" });
  });

  it("keeps votes secret until everyone has voted", async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"]);
    await playClues(seats);
    const [a, b] = seats as [Seat, Seat];
    expect(await a.client.emitWithAck("spy:vote", { targetId: a.id })).toEqual({ ok: false, error: "You can't vote for yourself" });
    expect(await a.client.emitWithAck("spy:vote", { targetId: "x" })).toEqual({ ok: false, error: "Pick a player" });
    expect(await a.client.emitWithAck("spy:vote", { targetId: b.id })).toEqual({ ok: true, data: null });
    await waitFor(() => game(b).votedIds.includes(a.id));
    expect(game(b).voteResults).toEqual([]);
    expect(JSON.stringify(b.room)).not.toContain(`"${a.id}":"${b.id}"`);
    expect(a.view?.myVote).toBe(b.id);
    expect(b.view?.myVote).toBeNull();
  });

  it("Undercover with 2 spies: spies get a similar word, nobody is told their role, and only the voted-out spy sees the guess options", async () => {
    const { seats, host } = await startSpyGame(["Asha", "Ben", "Chen", "Dev", "Esi", "Femi"], { spyCount: 2, undercover: true });
    for (const s of seats) {
      expect(s.view?.role).toBeNull();
      expect(s.view?.word).toBeTruthy();
    }
    // Words differ between the two teams; the majority word is the secret.
    const counts = new Map<string, number>();
    for (const s of seats) counts.set(s.view?.word ?? "", (counts.get(s.view?.word ?? "") ?? 0) + 1);
    const secret = [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "";
    const spies = seats.filter((s) => s.view?.word !== secret);
    expect(spies).toHaveLength(2);
    const [spy] = spies as [Seat];

    await playClues(seats);
    await voteAll(seats, (voter) => (voter === spy ? (seats.find((s) => s.view?.word === secret)?.id ?? "") : spy.id));
    await waitFor(() => game(host).phase === "guess" && (spy.view?.guessOptions ?? null) !== null);
    expect(spy.view?.role).toBe("spy");
    expect(spy.view?.guessOptions).toHaveLength(8);
    expect(spy.view?.guessOptions).toContain(secret);
    for (const other of seats.filter((s) => s !== spy)) {
      expect(other.view?.guessOptions).toBeNull();
    }
    const wrong = spy.view?.guessOptions?.find((word) => word !== secret) ?? "";
    const citizen = seats.find((s) => s.view?.word === secret) as Seat;
    expect(await citizen.client.emitWithAck("spy:guess", { word: secret })).toEqual({
      ok: false,
      error: "Only the imposter who was voted out can guess",
    });
    expect(await spy.client.emitWithAck("spy:guess", { word: wrong })).toEqual({ ok: true, data: null });
    // One spy is still in: the game goes on.
    await waitFor(() => game(host).phase === "clues" && game(host).round === 2);
    expect(game(host).guess).toBeNull();
  });

  it("Imposter hint: the spy gets one hint word, and no citizen ever receives it", async () => {
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"], { imposterHint: true });
    const [spy] = spiesOf(seats);
    if (!spy) throw new Error("no spy");
    const hint = spy.view?.hint ?? "";
    expect(hint.length).toBeGreaterThan(0);
    expect(hint).not.toBe(secretOf(seats));
    await playClues(seats);
    for (const citizen of seats.filter((s) => s !== spy)) {
      expect(citizen.view?.hint).toBeNull();
      for (const { json } of citizen.events) {
        expect(json).not.toContain(JSON.stringify(hint));
      }
    }
  });

  it("deals only from the packs the host left on, and never says which one", async () => {
    const onlyAnime = SPY_CATEGORY_SLUGS.filter((slug) => slug !== "anime");
    const { seats } = await startSpyGame(["Asha", "Ben", "Chen", "Dev"], { excludedPacks: onlyAnime });
    const secret = secretOf(seats);
    const anime = loadAllSpySeedFiles().find((category) => category.slug === "anime");
    expect(anime?.words.some((entry) => entry.word === secret)).toBe(true);
    // The lobby's pack list is public, but the game itself never names the pack.
    for (const s of seats) {
      expect(game(s).categorySlug).toBeNull();
      expect(game(s).categoryName).toBeNull();
    }
  });

  it("No repeats: a rematch deals a new word, and the used words never reach a player", async () => {
    const { seats, host } = await startSpyGame(["Asha", "Ben", "Chen"], { noRepeats: true });
    const firstWord = secretOf(seats);
    const spy = spiesOf(seats)[0] as Seat;
    await playClues(seats);
    // Everyone votes the spy out; the spy votes for someone else and then guesses wrong.
    const other = seats.find((s) => s !== spy) as Seat;
    await voteAll(seats, (voter) => (voter === spy ? other.id : spy.id));
    await waitFor(() => spy.view?.guessOptions !== null && spy.view?.guessOptions !== undefined);
    const wrong = spy.view?.guessOptions?.find((option) => option !== firstWord) ?? "";
    expect((await spy.client.emitWithAck("spy:guess", { word: wrong })).ok).toBe(true);
    await waitFor(() => game(host).phase === "finished");
    // The session table: the citizens caught the spy, and the spy got 2 votes.
    const board = host.room.spy?.scoreboard ?? [];
    expect(board.find((entry) => entry.playerId === spy.id)).toMatchObject({
      games: 1,
      imposterGames: 1,
      imposterWins: 0,
      votesReceived: 2,
    });
    expect(board.find((entry) => entry.playerId === other.id)).toMatchObject({ imposterGames: 0, correctVotes: 1, votesReceived: 1 });

    await waitFor(() => seats.every((s) => game(s).phase === "finished"));
    // Wait for each player's private view of the new game: the first one after its first snapshot.
    const marks = seats.map((s) => s.events.length);
    expect(await host.client.emitWithAck("game:rematch")).toEqual({ ok: true, data: null });
    await waitFor(() =>
      seats.every((s, i) => {
        const since = s.events.slice(marks[i]);
        const dealt = since.findIndex((e) => e.event === "room:update" && e.json.includes('"phase":"clues"'));
        return dealt !== -1 && since.slice(dealt + 1).some((e) => e.event === "spy:private");
      }),
    );
    expect(secretOf(seats)).not.toBe(firstWord);
    for (const s of seats) {
      expect(s.events.some((e) => e.json.includes("usedWords"))).toBe(false);
    }
  });

  it("custom words: host only, never sent to players, and the secret comes from the list", async () => {
    const custom = [
      "Mango",
      "Chai",
      "Rickshaw",
      "Monsoon",
      "Cricket",
      "Diwali",
      "Samosa",
      "Kite",
      "Lantern",
      "Pillow",
      "Hammock",
      "Teapot",
    ];
    const words = custom.map((word) => ({ word, clues: [] }));
    const code = await createSpyRoom();
    const seats = [await seat(code, "Asha"), await seat(code, "Ben"), await seat(code, "Chen"), await seat(code, "Dev")];
    const [host, guest] = seats as [Seat, Seat];
    expect(await guest.client.emitWithAck("spy:customWords", { words })).toEqual({
      ok: false,
      error: "Only the host can change the word list",
    });
    expect((await host.client.emitWithAck("spy:customWords", { words: words.slice(0, 5) })).ok).toBe(false);
    expect(await host.client.emitWithAck("spy:customWords", { words })).toEqual({ ok: true, data: null });
    await waitFor(() => guest.room.spy?.customWordCount === custom.length);

    await readyAll(seats.map((s) => s.client));
    expect(await host.client.emitWithAck("game:start")).toEqual({ ok: true, data: null });
    await waitFor(() => seats.every((s) => (s.room.spy?.game ?? null) !== null && s.view !== null));
    const secret = secretOf(seats);
    expect(custom).toContain(secret);
    // Nobody ever received the list: a word that isn't the secret appears in no event
    // (the eliminated spy's guess options would be the only place, and nobody was voted out).
    const others = custom.filter((word) => word !== secret);
    const spy = spiesOf(seats)[0] as Seat;
    for (const s of seats) {
      for (const { json } of s.events) {
        for (const word of others) {
          expect(json).not.toContain(`"${word}"`);
        }
        if (s === spy) {
          expect(json).not.toContain(`"${secret}"`);
        }
      }
    }
    expect(await host.client.emitWithAck("spy:customWords", { words: null })).toEqual({
      ok: false,
      error: "The word list is locked once the game starts",
    });
  });

  it("checks the spy count when the game starts, and only the host changes settings", async () => {
    const code = await createSpyRoom();
    const seats = [await seat(code, "Asha"), await seat(code, "Ben"), await seat(code, "Chen")];
    const [host, guest] = seats as [Seat, Seat];
    expect(await guest.client.emitWithAck("spy:settings", DEFAULT_SPY_SETTINGS)).toEqual({
      ok: false,
      error: "Only the host can change settings",
    });
    expect((await host.client.emitWithAck("spy:settings", { ...DEFAULT_SPY_SETTINGS, clueSeconds: 25 })).ok).toBe(false);
    expect(await host.client.emitWithAck("spy:settings", { ...DEFAULT_SPY_SETTINGS, spyCount: 2 })).toEqual({ ok: true, data: null });
    await readyAll(seats.map((s) => s.client));
    expect(await host.client.emitWithAck("game:start")).toEqual({ ok: false, error: "3 players can only have 1 imposter" });
    // Budget Draft events are refused in a Spy room.
    expect((await host.client.emitWithAck("room:settings", {} as never)).ok).toBe(false);
  });
});
