import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SPY_CATEGORIES } from "@budget-draft/shared";
import { createApp } from "../../app";
import { SpyWordModel } from "../../models/SpyWord";
import { RoomStore } from "../../rooms/roomStore";
import { startMemoryMongo } from "../../test/memoryMongo";

const PASSWORD = "test-admin-password";
const app = createApp({ clientUrl: "http://localhost:5173", adminPassword: PASSWORD, rooms: new RoomStore() });
let stopMongo: () => Promise<void>;

beforeAll(async () => {
  stopMongo = await startMemoryMongo();
  await SpyWordModel.syncIndexes();
});

afterAll(async () => {
  await stopMongo();
});

function admin() {
  return {
    get: (path: string) => request(app).get(path).set("x-admin-password", PASSWORD),
    post: (path: string, body: object) => request(app).post(path).set("x-admin-password", PASSWORD).send(body),
    put: (path: string, body: object) => request(app).put(path).set("x-admin-password", PASSWORD).send(body),
    delete: (path: string) => request(app).delete(path).set("x-admin-password", PASSWORD),
  };
}

const mango = {
  word: "Mango",
  similar: ["Papaya", "Peach", "Apricot"],
  clues: ["Alphonso", "Summer", "Yellow", "Pulp", "Juicy"],
  hint: "Royal",
};

describe("admin Spy words", () => {
  it("needs the admin password", async () => {
    expect((await request(app).get("/api/admin/spy/categories")).status).toBe(401);
  });

  it("adds, lists, edits and deletes words", async () => {
    const created = await admin().post("/api/admin/spy/categories/fruits/words", mango);
    expect(created.status).toBe(201);
    const id: string = created.body.id;
    expect((await admin().post("/api/admin/spy/categories/fruits/words", { ...mango, word: "MANGO" })).status).toBe(409);
    expect((await admin().post("/api/admin/spy/categories/fruits/words", { ...mango, word: "Kiwi", similar: ["Lime"] })).status).toBe(400);
    // Clue words and hints can't name a pack.
    expect((await admin().post("/api/admin/spy/categories/fruits/words", { ...mango, hint: "Fruits" })).status).toBe(400);
    expect((await admin().post("/api/admin/spy/categories/nope/words", mango)).status).toBe(404);

    const categories = await admin().get("/api/admin/spy/categories");
    expect(categories.body).toHaveLength(SPY_CATEGORIES.length);
    expect(categories.body.find((c: { slug: string }) => c.slug === "fruits")).toMatchObject({ name: "Fruits", wordCount: 1 });

    const edited = await admin().put(`/api/admin/spy/words/${id}`, { ...mango, similar: ["Papaya", "Guava", "Peach"] });
    expect(edited.status).toBe(200);
    expect((await admin().get("/api/admin/spy/categories/fruits/words")).body).toEqual([
      { id, ...mango, similar: ["Papaya", "Guava", "Peach"] },
    ]);

    expect((await admin().delete(`/api/admin/spy/words/${id}`)).status).toBe(204);
    expect((await admin().delete(`/api/admin/spy/words/${id}`)).status).toBe(404);
    expect((await admin().put("/api/admin/spy/words/bad-id", mango)).status).toBe(400);
  });

  it("imports a CSV all-or-nothing and exports it again", async () => {
    await admin().post("/api/admin/spy/categories/sports/words", {
      word: "Cricket",
      similar: ["Baseball", "Golf", "Hockey"],
      clues: ["Bat", "Wicket", "Pitch", "Overs", "Stumps"],
      hint: "Gentleman",
    });
    const bad = await admin().post("/api/admin/spy/categories/sports/import", {
      csv: "word,similar,clues,hint\nTennis,Squash|Badminton|Padel,Racket|Court|Serve|Net|Ace,Love\nChess,Go,King|Queen|Board|Pawn|Rook,Calm\n",
    });
    expect(bad.status).toBe(422);
    expect(bad.body.lineErrors[0].line).toBe(3);
    expect(await SpyWordModel.countDocuments({ categorySlug: "sports" })).toBe(1);

    const good = await admin().post("/api/admin/spy/categories/sports/import", {
      csv: "word,similar,clues,hint\ncricket,Baseball|Rounders|Softball,Bat|Wicket|Pitch|Overs|Stumps,Gentleman\nTennis,Squash|Badminton|Padel,Racket|Court|Serve|Net|Ace,Love\n",
    });
    expect(good.body).toEqual({ added: 1, updated: 1 });

    const csv = await admin().get("/api/admin/spy/categories/sports/export.csv");
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.text).toBe(
      "word,similar,clues,hint\r\nCricket,Baseball|Rounders|Softball,Bat|Wicket|Pitch|Overs|Stumps,Gentleman\r\nTennis,Squash|Badminton|Padel,Racket|Court|Serve|Net|Ace,Love\r\n",
    );
  });

  it("lists every word publicly, for pass-and-play", async () => {
    const response = await request(app).get("/api/spy/words");
    expect(response.status).toBe(200);
    expect(response.body.map((entry: { word: string }) => entry.word)).toEqual(["Cricket", "Tennis"]);
    expect(response.body[0]).toMatchObject({
      categorySlug: "sports",
      similar: ["Baseball", "Rounders", "Softball"],
      clues: ["Bat", "Wicket", "Pitch", "Overs", "Stumps"],
      hint: "Gentleman",
    });
  });
});
