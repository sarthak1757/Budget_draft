import { describe, expect, it } from "vitest";
import { isProfane } from "../profanity";

describe("isProfane", () => {
  it("catches swearing, including l33t and stretched spellings", () => {
    for (const text of ["fuck", "what the f*ck", "sh1t", "fuuuck", "bitch", "you dick"]) {
      expect(isProfane(text), text).toBe(true);
    }
  });

  it("lets real words and names from the games through", () => {
    for (const text of [
      "Anushka Sharma",
      "Pat Cummins",
      "Cumin",
      "Wankhede",
      "Moby Dick",
      "Cockpit",
      "Class",
      "Assassin",
      "Scunthorpe",
      "Hello",
    ]) {
      expect(isProfane(text), text).toBe(false);
    }
  });
});
