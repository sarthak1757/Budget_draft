import { useEffect, useRef, useState } from "react";
import { HOW_TO_PLAY_BY_GAME } from "../lib/howToPlay";
import { useHelpStore } from "../store/helpStore";
import { ChromeBlob, type ChromeShape } from "./brand/ChromeBlob";
import { ICON_STROKE, Label } from "./brand/primitives";
import { Sheet } from "./Sheet";
import { Button } from "./ui";

const BLOB_SHAPES: ChromeShape[] = ["ring", "pebble", "ribbon", "ring"];

// The game's how-to-play cards, one at a time: a bottom sheet on phones,
// a centred dialog on wider screens.
export function HowToPlay() {
  const open = useHelpStore((store) => store.open);
  const hide = useHelpStore((store) => store.hide);
  const game = useHelpStore((store) => store.game);
  const cards = HOW_TO_PLAY_BY_GAME[game] ?? [];
  const [index, setIndex] = useState(0);
  const nextButton = useRef<HTMLButtonElement>(null);

  // Start from the first card each time, with focus on Next.
  // (The sheet handles Esc and keeps focus inside.)
  useEffect(() => {
    if (!open) {
      return;
    }
    setIndex(0);
    nextButton.current?.focus();
  }, [open, game]);

  const card = cards[index];
  if (!card) {
    return null;
  }
  const isLast = index === cards.length - 1;
  const { Icon } = card;

  function next() {
    if (isLast) {
      hide();
    } else {
      setIndex(index + 1);
    }
  }

  return (
    <Sheet open={open} onClose={hide} title={`How to play · ${index + 1} / ${cards.length}`} className="isolate overflow-hidden">
      <div className="relative text-center">
        {/* A different chrome shape for each card, behind the text. The layer
            ends at the sheet's edges (its padding), so the shape is cut there
            and the sheet never scrolls sideways. */}
        <div aria-hidden className="pointer-events-none absolute -inset-x-5 -top-24 bottom-0 -z-10 overflow-hidden md:-inset-x-7">
          <ChromeBlob
            shape={BLOB_SHAPES[index % BLOB_SHAPES.length] ?? "ring"}
            className="absolute top-8 -right-9 w-40 opacity-90 md:-right-7"
          />
        </div>
        <Icon size={40} strokeWidth={ICON_STROKE} className="mx-auto mt-4 text-gold" aria-hidden />
        {card.section !== undefined && <Label className="mt-4 block text-gold">{card.section}</Label>}
        <h2
          id="how-to-play-title"
          className={`display-serif text-ivory ${card.section === undefined ? "mt-4" : "mt-1"} ${card.title.length > 24 ? "text-4xl" : "text-5xl"}`}
        >
          {card.title}
        </h2>
        <p className="mt-4 text-mist">{card.text}</p>

        {/* One dash per card; shorter dashes when there are many, so they fit a phone. */}
        <div className={`my-6 flex justify-center ${cards.length > 6 ? "gap-1" : "gap-2"}`} aria-hidden>
          {cards.map((shown, dot) => (
            <span key={shown.title} className={`h-px ${cards.length > 6 ? "w-3" : "w-8"} ${dot === index ? "bg-ivory" : "bg-mist/15"}`} />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          {index === 0 ? (
            <Button variant="ghost" onClick={hide}>
              Skip
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setIndex(index - 1)}>
              Back
            </Button>
          )}
          <Button ref={nextButton} onClick={next}>
            {isLast ? "Let's play" : "Next"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
