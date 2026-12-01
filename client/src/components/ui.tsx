import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Link, useLocation } from "react-router";
import type { GameType } from "@budget-draft/shared";
import { BD, SPY, gameFromPath } from "../lib/routes";
import { HelpButton } from "./HelpButton";
import { MuteButton } from "./MuteButton";
import { Hairline, Label, PILL_CLASSES, UrgentNote, type PillVariant } from "./brand/primitives";

const NAV_LINK_CLASS = "label-caps inline-flex min-h-11 min-w-11 items-center justify-center text-mist hover:text-ivory";

interface NavLinkInfo {
  to: string;
  label: string;
}

const HUB_LINKS: NavLinkInfo[] = [
  { to: "/", label: "Games" },
  { to: "/join", label: "Join a room" },
];

// The header's links for each game, shown on that game's pages.
const GAME_NAV: Record<GameType, { name: string; home: string; tagline: string; links: NavLinkInfo[] }> = {
  "budget-draft": {
    name: "Budget Draft",
    home: BD,
    tagline: "Build the best team with $20",
    links: [
      { to: BD, label: "Play" },
      { to: `${BD}/daily`, label: "Daily" },
      { to: `${BD}/leaderboard`, label: "Leaderboard" },
      { to: `${BD}/stats`, label: "Stats" },
      { to: `${BD}/games`, label: "My games" },
    ],
  },
  spy: {
    name: "Spy",
    home: SPY,
    tagline: "One of you doesn't know the word",
    links: [
      { to: SPY, label: "Play" },
      { to: "/join", label: "Join a room" },
    ],
  },
};

// Small building blocks shared by every page, so buttons and cards look the same everywhere.
// They use the editorial theme tokens (see /style-guide).

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

// "danger" has no red to use: it's an outlined pill with a gold ring.
const DANGER_CLASSES = "ring-1 ring-gold text-ivory hover:bg-ink-hover disabled:text-mist/40 disabled:ring-mist/15";

function variantClasses(variant: ButtonVariant): string {
  if (variant === "danger") {
    return DANGER_CLASSES;
  }
  const pill: PillVariant = variant;
  return PILL_CLASSES[pill];
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  ref?: Ref<HTMLButtonElement>; // React 19 passes ref as a normal prop
}

export function Button({ variant = "primary", className = "", ...rest }: ButtonProps) {
  const classes = `min-h-11 rounded-full px-6 py-3 font-body font-medium transition active:scale-[0.96] enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:active:scale-100 ${variantClasses(variant)} ${className}`;
  return <button type="button" className={classes} {...rest} />;
}

export function PageShell({ title, children, backTo }: { title?: string; children: ReactNode; backTo?: string }) {
  const game = gameFromPath(useLocation().pathname);
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="label-caps sr-only z-50 rounded-full bg-gold px-4 py-3 text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {/* Padded by the notch / status bar height when installed full-screen. */}
      <header className="border-b border-mist/15 bg-ink-raised pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-1.5 sm:gap-5 sm:px-8 sm:py-2">
          {backTo !== undefined && (
            <Link to={backTo} className="label-caps -ml-2 inline-flex min-h-11 items-center px-2 text-mist hover:text-ivory">
              ← Back
            </Link>
          )}
          <Link to="/" className="display-serif inline-flex min-h-11 items-center text-2xl text-ivory">
            GameVerse
          </Link>
          {game !== null && (
            <Link to={GAME_NAV[game].home} className="label-caps hidden min-h-11 items-center text-gold sm:inline-flex">
              {GAME_NAV[game].name}
            </Link>
          )}
          <nav className="ml-auto hidden items-center gap-6 sm:flex" aria-label="Main">
            {(game === null ? HUB_LINKS : GAME_NAV[game].links).map((link) => (
              <Link key={link.to} to={link.to} className={NAV_LINK_CLASS}>
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:ml-0">
            <MuteButton />
            {game !== null && <HelpButton game={game} />}
          </div>
        </div>
      </header>

      {/* The page title sits inside <main>, so screen readers find it with the content. */}
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-4 pb-16 outline-none sm:px-8 sm:pt-12">
        {title !== undefined && <h1 className="display-serif mb-10 text-5xl text-ivory sm:text-7xl">{title}</h1>}
        <div className="flex-1">{children}</div>
      </main>

      <footer className="border-t border-mist/15 bg-ink-raised">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8">
          <Label>{game === null ? "Party games for one phone or many" : GAME_NAV[game].tagline}</Label>
          <Label className="text-mist/70">No. 20</Label>
        </div>
      </footer>
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`[&.grid]:grid-cols-[minmax(0,1fr)] rounded-[1.75rem] border border-mist/15 bg-ink-raised p-5 sm:p-6 ${className}`}>
      {children}
    </div>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-12 text-mist">
      <span className="size-5 animate-spin rounded-full border border-mist/15 border-t-ivory" />
      <Label>{label}</Label>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="grid justify-items-start gap-4 rounded-[1.75rem] bg-ink-raised p-5 ring-1 ring-gold">
      <UrgentNote>{message}</UrgentNote>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

// A hairline-separated heading used inside cards ("Players", "Rules").
export function CardTitle({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-3">
      <Label className="text-ivory">{children}</Label>
      <Hairline />
    </div>
  );
}
