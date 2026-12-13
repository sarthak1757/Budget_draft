import { Link } from "react-router";
import { HeroTitle } from "../../components/brand/HeroTitle";
import { Hairline, Label, PillButton, PillLink } from "../../components/brand/primitives";
import { SpyScoreboard } from "../../components/spy/SpyScoreboard";
import { SpySessionAwards } from "../../components/spy/SpySessionAwards";
import { Card, CardTitle, PageShell } from "../../components/ui";
import { SPY } from "../../lib/routes";
import { useSpyLocalStore } from "../../store/spyLocalStore";

const MODES = [
  { to: `${SPY}/setup`, title: "Pass & Play", description: "3–20 players, one phone. Clues are said out loud." },
  { to: `${SPY}/online`, title: "Online Room", description: "Everyone on their own phone. Clues are typed, votes are secret." },
  { to: `${SPY}/solo`, title: "Solo vs AI", description: "Just you and 2–7 AI players. Easy, medium or hard." },
];

export function SpyHomePage() {
  const scoreboard = useSpyLocalStore((store) => store.scoreboard);
  const resetScores = useSpyLocalStore((store) => store.resetScores);
  const gameInProgress = useSpyLocalStore((store) => store.game !== null && store.step?.kind !== "results");

  return (
    <PageShell>
      <section className="grid gap-8">
        <HeroTitle words={["The", "Spy"]} />
        <div className="flex items-center gap-4">
          <Label className="text-ivory">One of you doesn't know the word</Label>
          <Hairline className="flex-1" />
        </div>
        <p className="max-w-xl text-mist">
          Everyone gets the secret word except the imposter. Take turns giving one-word clues, then vote out who you think is faking it.
        </p>
      </section>

      {gameInProgress && (
        <div className="mt-8">
          <PillLink to={`${SPY}/play`}>Back to your game →</PillLink>
        </div>
      )}

      <nav aria-label="Game modes" className="mt-14">
        <ul>
          {MODES.map((mode, index) => (
            <li key={mode.to} className="border-t border-mist/15 last:border-b">
              <Link
                to={mode.to}
                className="group -mx-3 grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 rounded-2xl px-3 py-6 transition hover:bg-ink-hover/40 sm:grid-cols-[4rem_1fr_auto]"
              >
                <Label className="text-mist/80">{String(index + 1).padStart(2, "0")}</Label>
                <span>
                  <span className="display-serif block text-4xl text-ivory sm:text-6xl">{mode.title}</span>
                  <span className="mt-2 block max-w-lg text-sm text-mist">{mode.description}</span>
                </span>
                <span
                  aria-hidden
                  className="grid size-11 place-items-center rounded-full text-mist ring-1 ring-mist/60 transition group-hover:bg-ivory group-hover:text-ink group-hover:ring-ivory"
                >
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-10 flex flex-wrap gap-3">
        <PillLink to="/join">Join with a code</PillLink>
      </div>

      {scoreboard.length > 0 && (
        <Card className="mt-10 grid max-w-xl gap-3">
          <CardTitle>Scores on this phone</CardTitle>
          <SpySessionAwards entries={scoreboard} />
          <SpyScoreboard entries={scoreboard} />
          <PillButton variant="ghost" className="justify-self-start" onClick={resetScores}>
            Reset scores
          </PillButton>
        </Card>
      )}
    </PageShell>
  );
}
