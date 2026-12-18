import { describe, expect, it } from "vitest";
import { gameSettingsSchema } from "../../../schemas";
import { DEFAULT_SETTINGS } from "../constants";
import { effectivePoolSize } from "../pool";

describe("pool size", () => {
  it("is 20 by default, and the host can pick 10, 20 or 30", () => {
    expect(DEFAULT_SETTINGS.poolSize).toBe(20);
    const { poolSize: _ignored, ...older } = DEFAULT_SETTINGS;
    expect(gameSettingsSchema.parse(older).poolSize).toBe(20); // older clients don't send it
    for (const poolSize of [10, 20, 30]) {
      expect(gameSettingsSchema.parse({ ...DEFAULT_SETTINGS, poolSize }).poolSize).toBe(poolSize);
    }
    expect(gameSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, poolSize: 25 }).success).toBe(false);
  });

  it("uses the host's size when it covers everyone's slots", () => {
    expect(effectivePoolSize(20, 4, 5, 48)).toEqual({ size: 20, categorySize: 48, raised: false });
    expect(effectivePoolSize(10, 2, 5, 48)).toEqual({ size: 10, categorySize: 48, raised: false });
  });

  it("is raised to players × slots when that's more", () => {
    expect(effectivePoolSize(10, 3, 5, 48)).toEqual({ size: 15, categorySize: 48, raised: true });
    expect(effectivePoolSize(20, 4, 7, 48)).toEqual({ size: 28, categorySize: 48, raised: true });
  });

  it("never asks for more items than the category has", () => {
    expect(effectivePoolSize(30, 2, 5, 22)).toEqual({ size: 22, categorySize: 22, raised: false });
    expect(effectivePoolSize(20, 4, 7, 24)).toEqual({ size: 24, categorySize: 24, raised: true });
    expect(effectivePoolSize(20, 4, 7, 20)).toEqual({ size: 20, categorySize: 20, raised: false });
  });
});
