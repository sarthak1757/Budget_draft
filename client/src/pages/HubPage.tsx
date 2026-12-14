import { useState } from "react";
import { Link } from "react-router";
import { HeroTitle } from "../components/brand/HeroTitle";
import { Hairline, Label, PillLink } from "../components/brand/primitives";
import { NameField } from "../components/NameField";
import { PublicRoomsList } from "../components/PublicRoomsList";
import { OnlineCounter, QuickPlayButtons, QuickPlayError, SearchingSheet, useOpenMatchedRoom } from "../components/QuickPlay";
import { PageShell } from "../components/ui";
import { HUB_GAMES } from "../lib/hubGames";
import { getStoredName } from "../lib/playerStorage";

// GameVerse's home: one card per game, in the same editorial style as each game's own home.
export function HubPage() {
  const [nickname, setNickname] = useState(getStoredName);
  useOpenMatchedRoom();
  return (
    <PageShell>
      <section className="grid gap-8">
        <HeroTitle words={["Game", "Verse"]} />
        <div className="flex items-center gap-4">
          <Label className="text-ivory">Party games for one phone or many</Label>
          <Hairline className="flex-1" />
        </div>
        <p className="max-w-xl text-mist">Pick a game. Play it passed around one phone, or online with everyone on their own.</p>
      </section>

      {/* Quick Play: play online with strangers, no room code. */}
      <section aria-label="Quick Play" className="mt-10 grid gap-3 sm:max-w-sm">
        <OnlineCounter />
        <NameField value={nickname} onChange={setNickname} label="Nickname for Quick Play" />
        <QuickPlayError />
      </section>

      <nav aria-label="Games" className="mt-8">
        <ul className="grid gap-4 sm:grid-cols-2">
          {HUB_GAMES.map((game, index) => (
            <li key={game.to} className="grid gap-3">
              <Link
                to={game.to}
                className="group grid h-full gap-5 rounded-[1.75rem] border border-mist/15 bg-ink-raised p-6 transition hover:-translate-y-0.5 hover:border-gold sm:p-8"
              >
                <span className="flex items-center justify-between">
                  <Label className="text-mist/80">{String(index + 1).padStart(2, "0")}</Label>
                  <span aria-hidden className="text-4xl">
                    {game.emoji}
                  </span>
                </span>
                <span>
                  <span className="display-serif block text-5xl text-ivory sm:text-6xl">{game.title}</span>
                  <span className="mt-3 block text-mist">{game.description}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {game.tags.map((tag) => (
                    <Label key={tag} className="rounded-full px-3 py-1 text-mist ring-1 ring-mist/30">
                      {tag}
                    </Label>
                  ))}
                  <span
                    aria-hidden
                    className="ml-auto grid size-11 place-items-center rounded-full text-mist ring-1 ring-mist/60 transition group-hover:bg-ivory group-hover:text-ink group-hover:ring-ivory"
                  >
                    →
                  </span>
                </span>
              </Link>
              <QuickPlayButtons game={game.gameType} nickname={nickname} />
            </li>
          ))}
        </ul>
      </nav>

      <PublicRoomsList nickname={nickname} />

      <div className="mt-10 flex flex-wrap gap-3">
        <PillLink to="/join">Join a room with a code</PillLink>
      </div>
      <SearchingSheet />
    </PageShell>
  );
}
