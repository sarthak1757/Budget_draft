import { describe, expect, it, vi } from "vitest";
import { isTypingTarget, shortcutFor, type KeyEventLike } from "./shortcuts";

function key(value: string, overrides: Partial<KeyEventLike> = {}): KeyEventLike {
  return { key: value, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: { tagName: "BODY" }, ...overrides };
}

describe("shortcutFor", () => {
  const buy = vi.fn();
  const help = vi.fn();
  const shortcuts = { b: buy, "?": help };

  it("finds the shortcut for a key, upper or lower case", () => {
    expect(shortcutFor(key("b"), shortcuts, false)).toBe(buy);
    expect(shortcutFor(key("B"), shortcuts, false)).toBe(buy);
    expect(shortcutFor(key("?"), shortcuts, false)).toBe(help);
    expect(shortcutFor(key("x"), shortcuts, false)).toBeNull();
  });

  it("leaves the key alone while typing", () => {
    expect(shortcutFor(key("b", { target: { tagName: "INPUT" } }), shortcuts, false)).toBeNull();
    expect(shortcutFor(key("b", { target: { tagName: "TEXTAREA" } }), shortcuts, false)).toBeNull();
    expect(shortcutFor(key("b", { target: { tagName: "SELECT" } }), shortcuts, false)).toBeNull();
    expect(shortcutFor(key("b", { target: { tagName: "DIV", isContentEditable: true } }), shortcuts, false)).toBeNull();
  });

  it("leaves browser shortcuts, held keys and open dialogs alone", () => {
    expect(shortcutFor(key("b", { ctrlKey: true }), shortcuts, false)).toBeNull();
    expect(shortcutFor(key("b", { metaKey: true }), shortcuts, false)).toBeNull();
    expect(shortcutFor(key("b", { altKey: true }), shortcuts, false)).toBeNull();
    expect(shortcutFor(key("b", { repeat: true }), shortcuts, false)).toBeNull();
    expect(shortcutFor(key("b"), shortcuts, true)).toBeNull();
  });
});

describe("isTypingTarget", () => {
  it("is false for buttons and the page", () => {
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
