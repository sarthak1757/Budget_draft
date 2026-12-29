import { Check, Crown, Lock, Share2, UserX } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  MAX_PLAYERS_BY_GAME,
  MAX_SLOTS,
  MIN_HUMANS_FOR_VOTE,
  MIN_SLOTS,
  SPY_MIN_PLAYERS,
  type AvatarId,
  type Category,
  type GameType,
  type RoomSnapshot,
  type SeriesLength,
} from "@budget-draft/shared";
import { useLayoutAnimations } from "../lib/layoutAnimations";
import { DISTANCE, enterTransition, exitTransition, SPRING } from "../lib/motion";
import { isTouchDevice } from "../lib/useMediaQuery";
import { Avatar } from "./Avatar";
import { AvatarPicker } from "./AvatarPicker";
import { PoolSizePicker } from "./PoolSizePicker";
import { RulesPanel } from "./RulesPanel";
import { Sheet } from "./Sheet";
import { Stepper } from "./Stepper";
import { TimerSettings } from "./TimerSettings";
import { LobbyChat } from "./LobbyChat";
import { isFourDigits, PinField } from "./PinField";
import { ICON_STROKE, INPUT_CLASS, Label, PillButton, UrgentNote } from "./brand/primitives";
import { Button, Card, CardTitle } from "./ui";

interface LobbyViewProps {
  room: RoomSnapshot;
  playerId: string | null;
  categories: Category[];
  busy: boolean;
  onChangeSettings: (settings: RoomSnapshot["settings"]) => void;
  onBestOf: (bestOf: SeriesLength) => void;
  hostPin: string | null; // the PIN this host set in this session, if any
  onSetPin: (pin: string | null) => void;
  onReady: (ready: boolean) => void;
  onKick: (playerId: string) => void;
  onMakeHost: (playerId: string) => void;
  onChat: (text: string) => Promise<boolean>;
  onAvatar: (avatar: AvatarId) => void;
  onStart: () => void;
  onLeave: () => void;
  // Another game's settings (Spy). When set, it replaces Budget Draft's settings card.
  gameSettings?: ReactNode;
}

const GAME_NAMES: Record<GameType, string> = { "budget-draft": "Budget Draft", spy: "Spy" };
const MIN_TO_START: Record<GameType, number> = { "budget-draft": 2, spy: SPY_MIN_PLAYERS };

export function LobbyView({
  room,
  playerId,
  categories,
  busy,
  onChangeSettings,
  onBestOf,
  hostPin,
  onSetPin,
  onReady,
  onKick,
  onMakeHost,
  onChat,
  onAvatar,
  onStart,
  onLeave,
  gameSettings,
}: LobbyViewProps) {
  const [pickingAvatar, setPickingAvatar] = useState(false);
  // The player whose host controls (Make host / Remove) are open.
  const [managingId, setManagingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showingLink, setShowingLink] = useState(false);
  const isHost = room.hostId !== null && room.hostId === playerId;
  // Quick Play rooms have fixed settings, no PIN and no host kick: the server refuses all three.
  const isQuickPlay = room.publicRoom !== null;
  const canEdit = isHost && !isQuickPlay;
  // The countdown deals on its own, so there's nothing to get ready for.
  const countingDown = isQuickPlay && room.publicRoom?.startsAt !== null;
  const connected = room.players.filter((player) => player.isConnected);
  const connectedCount = connected.length;
  const readyCount = connected.filter((player) => player.isReady).length;
  const allReady = readyCount === connectedCount;
  const me = room.players.find((player) => player.id === playerId);
  const iAmReady = me !== undefined && me.isReady;
  const managing = room.players.find((player) => player.id === managingId);
  const inviteLink = `${window.location.origin}/join/${room.code}`;
  const settings = room.settings;
  const minToStart = MIN_TO_START[room.gameType];
  // The rows slide up into a gap with a layout animation. RoomPage starts
  // that download; if the rows were already showing when it arrived, they
  // mount again to pick it up (initial={false}: no entrance plays, so it's invisible).
  const layoutReady = useLayoutAnimations() !== null;

  // Phones get the system share sheet (WhatsApp, Messages...). Laptops copy.
  const canShare = typeof navigator.share === "function" && isTouchDevice();

  async function shareLink() {
    if (canShare) {
      try {
        const gameName = GAME_NAMES[room.gameType];
        await navigator.share({ title: gameName, text: `Join my ${gameName} room: ${room.code}`, url: inviteLink });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return; // closed the share sheet without picking anything
        }
        // Sharing failed for another reason: copy instead.
      }
    }
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked (e.g. plain http on a phone). Show the link instead.
      setShowingLink(true);
    }
  }

  const category = categories.find((c) => c.slug === settings.categorySlug);

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <Card className="grid justify-items-center gap-4 text-center">
        {/* The lobby's page heading: "Room code ABC123". */}
        <h1 className="grid max-w-full justify-items-center gap-4">
          <Label>Room code</Label>
          <span className="display-serif max-w-full text-6xl tracking-[0.08em] text-ivory sm:text-8xl sm:tracking-[0.12em]">
            {room.code}
          </span>
        </h1>
        <Button variant="secondary" onClick={shareLink} className="w-full">
          {copied && (
            <>
              <Check size={15} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
              Link copied
            </>
          )}
          {!copied && canShare && (
            <>
              <Share2 size={15} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
              Share invite link
            </>
          )}
          {!copied && !canShare && "Copy invite link"}
        </Button>
        <RoomPinControl hasPin={room.hasPin} hostPin={hostPin} isHost={canEdit} busy={busy} onSetPin={onSetPin} />
      </Card>
      <Sheet open={showingLink} onClose={() => setShowingLink(false)} title="Invite link">
        <p className="text-mist">Copying is blocked here. Press and hold the link to copy it.</p>
        <input readOnly value={inviteLink} aria-label="Invite link" onFocus={(event) => event.target.select()} className={INPUT_CLASS} />
      </Sheet>

      <Card className="grid gap-5">
        <CardTitle>
          Players ({room.players.length}/{MAX_PLAYERS_BY_GAME[room.gameType]})
        </CardTitle>
        {/* New players slide in; someone who leaves or is removed fades out
            and the rows below slide up into the gap. */}
        {/* Big Spy groups (up to 20) get two columns on wider screens and tighter rows. */}
        <ul className={room.players.length > 8 ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "grid grid-cols-1 gap-4"}>
          <AnimatePresence key={layoutReady ? "layout" : "plain"} initial={false} mode="popLayout">
            {room.players.map((player) => (
              <m.li
                key={player.id}
                layout="position"
                initial={{ opacity: 0, x: -DISTANCE.row }}
                animate={{ opacity: 1, x: 0, transition: enterTransition }}
                exit={{ opacity: 0, transition: exitTransition }}
              >
                <LobbyPlayerRow
                  player={player}
                  isMe={player.id === playerId}
                  showReady={!countingDown}
                  // The host can manage everyone else.
                  onManage={isHost && player.id !== playerId ? () => setManagingId(player.id) : null}
                />
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
        {room.players.length < 2 && <p className="mt-4 text-sm text-mist">Waiting for at least one more player…</p>}
        {isHost && room.players.length > 1 && (
          <p className="text-sm text-mist">
            {isQuickPlay ? "Tap a player to make them host." : "Tap a player to make them host or remove them."}
          </p>
        )}
        {me && (
          <Button variant="secondary" className="w-full" onClick={() => setPickingAvatar(true)} disabled={busy}>
            <span className="mr-3 inline-flex align-middle">
              <Avatar name={me.name} avatar={me.avatar} size="sm" />
            </span>
            Change avatar
          </Button>
        )}
      </Card>
      <Sheet open={pickingAvatar} onClose={() => setPickingAvatar(false)} title="Pick your avatar">
        <AvatarPicker
          value={me?.avatar}
          disabled={busy}
          onChange={(avatar) => {
            onAvatar(avatar);
            setPickingAvatar(false);
          }}
        />
      </Sheet>
      <Sheet open={managing !== undefined} onClose={() => setManagingId(null)} title={managing ? managing.name : "Player"}>
        {managing && (
          <div className="grid gap-3">
            <Button
              variant="secondary"
              disabled={busy || !managing.isConnected}
              onClick={() => {
                onMakeHost(managing.id);
                setManagingId(null);
              }}
            >
              <Crown size={16} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
              {managing.isConnected ? "Make host" : "Make host (offline)"}
            </Button>
            {!isQuickPlay && (
              <>
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    onKick(managing.id);
                    setManagingId(null);
                  }}
                >
                  <UserX size={16} strokeWidth={ICON_STROKE} className="mr-2 inline" aria-hidden />
                  Remove from room
                </Button>
                <p className="text-sm text-mist">A removed player can't come back into this room.</p>
              </>
            )}
          </div>
        )}
      </Sheet>

      <LobbyChat messages={room.chat} playerId={playerId} onSend={onChat} />

      <Card className="grid gap-5">
        <CardTitle>Settings{isQuickPlay ? " · set by Quick Play" : !isHost && " · host decides"}</CardTitle>
        {gameSettings ?? (
          <>
            {room.customItemCount !== null ? (
              <p className="flex items-baseline justify-between gap-4">
                <Label>Category</Label>
                <span className="display-serif text-2xl text-ivory">Custom list · {room.customItemCount} items</span>
              </p>
            ) : canEdit ? (
              <label className="flex items-center justify-between gap-4">
                <Label>Category</Label>
                <select
                  value={settings.categorySlug}
                  onChange={(event) => onChangeSettings({ ...settings, categorySlug: event.target.value })}
                  disabled={busy}
                  className={`${INPUT_CLASS} min-h-11 w-auto bg-ink-raised`}
                >
                  {categories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.emoji} {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="flex items-baseline justify-between gap-4">
                <Label>Category</Label>
                <span className="display-serif text-2xl text-ivory">
                  {category ? `${category.emoji} ${category.name}` : settings.categorySlug}
                </span>
              </p>
            )}
            <SeriesPicker bestOf={room.bestOf} isHost={canEdit} disabled={busy} onPick={onBestOf} />
            <Stepper
              label="Budget"
              value={settings.startingBudget}
              min={5}
              max={50}
              format={(v) => `$${v}`}
              disabled={!canEdit || busy}
              onChange={(value) => onChangeSettings({ ...settings, startingBudget: value })}
            />
            <Stepper
              label="Slots"
              value={settings.slotCount}
              min={MIN_SLOTS}
              max={MAX_SLOTS}
              disabled={!canEdit || busy}
              onChange={(value) => onChangeSettings({ ...settings, slotCount: value })}
            />
            <PoolSizePicker
              poolSize={settings.poolSize}
              playerCount={room.players.length}
              slotCount={settings.slotCount}
              categorySize={room.customItemCount ?? category?.itemCount ?? null}
              canEdit={canEdit}
              disabled={busy}
              onChange={(poolSize) => onChangeSettings({ ...settings, poolSize })}
            />
            <RulesPanel
              settings={settings}
              categoryRoles={category ? category.roles : []}
              disabled={!canEdit || busy}
              onChange={onChangeSettings}
            />
            <TimerSettings
              settings={settings}
              isHost={canEdit}
              disabled={busy}
              // Online rooms have no bots, so everyone here is a human voter.
              showVote={room.players.length >= MIN_HUMANS_FOR_VOTE}
              onChange={onChangeSettings}
            />
          </>
        )}
      </Card>

      {!countingDown && (
        <>
          <PillButton
            variant={iAmReady ? "secondary" : "primary"}
            className="py-4 text-lg"
            aria-pressed={iAmReady}
            disabled={busy || me === undefined}
            onClick={() => onReady(!iAmReady)}
          >
            {iAmReady ? "Not ready yet" : "I'm ready"}
          </PillButton>
          <p className="text-center" aria-live="polite">
            <Label>
              {readyCount} of {connectedCount} ready
              {connectedCount >= minToStart && allReady && !isHost && " · waiting for the host to start…"}
            </Label>
          </p>
          {isHost && (
            <PillButton className="py-4 text-lg" disabled={busy || connectedCount < minToStart || !allReady} onClick={onStart}>
              {allReady ? "Start game" : "Waiting for everyone to be ready"}
            </PillButton>
          )}
        </>
      )}
      <Button variant="ghost" onClick={onLeave}>
        Leave room
      </Button>
    </div>
  );
}

// Private rooms: the host can add a 4-digit PIN. Everyone sees that the room is private.
function RoomPinControl({
  hasPin,
  hostPin,
  isHost,
  busy,
  onSetPin,
}: {
  hasPin: boolean;
  hostPin: string | null;
  isHost: boolean;
  busy: boolean;
  onSetPin: (pin: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save(event: FormEvent) {
    event.preventDefault();
    if (!isFourDigits(pin)) {
      setError("The PIN is 4 digits");
      return;
    }
    onSetPin(pin);
    setEditing(false);
    setPin("");
    setError(null);
  }

  if (!isHost) {
    return hasPin ? (
      <Label className="flex items-center gap-2 text-mist">
        <Lock size={13} strokeWidth={ICON_STROKE} className="text-gold" aria-hidden />
        Private room · newcomers need the PIN
      </Label>
    ) : null;
  }

  return (
    <div className="grid w-full justify-items-center gap-3">
      {hasPin && (
        <Label className="flex items-center gap-2 text-ivory">
          <Lock size={13} strokeWidth={ICON_STROKE} className="text-gold" aria-hidden />
          Private · PIN {hostPin ?? "set"}
        </Label>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="ghost" className="py-2 text-sm" disabled={busy} onClick={() => setEditing(true)}>
          {hasPin ? "Change PIN" : "Make private with a PIN"}
        </Button>
        {hasPin && (
          <Button variant="ghost" className="py-2 text-sm" disabled={busy} onClick={() => onSetPin(null)}>
            Remove PIN
          </Button>
        )}
      </div>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Room PIN">
        <form onSubmit={save} className="grid gap-4 text-left">
          <p className="text-mist">New players and spectators will need this PIN to get in. Players already here keep their seats.</p>
          <PinField value={pin} onChange={setPin} label="4-digit PIN" autoFocus />
          {error !== null && (
            <p role="alert">
              <UrgentNote>{error}</UrgentNote>
            </p>
          )}
          <Button type="submit" disabled={busy}>
            Save PIN
          </Button>
        </form>
      </Sheet>
    </div>
  );
}

const SERIES_CHOICES: { bestOf: SeriesLength; label: string }[] = [
  { bestOf: 1, label: "Single game" },
  { bestOf: 3, label: "Best of 3" },
];

// Single games, or a Best of 3 series with a running scoreboard.
function SeriesPicker({
  bestOf,
  isHost,
  disabled,
  onPick,
}: {
  bestOf: SeriesLength;
  isHost: boolean;
  disabled: boolean;
  onPick: (bestOf: SeriesLength) => void;
}) {
  if (!isHost) {
    return (
      <p className="flex items-baseline justify-between gap-4">
        <Label>Match</Label>
        <span className="display-serif text-2xl text-ivory">{bestOf === 1 ? "Single game" : `Best of ${bestOf}`}</span>
      </p>
    );
  }
  return (
    <div className="grid gap-2">
      <Label>Match</Label>
      <div role="group" aria-label="Match length" className="grid grid-cols-2 gap-1 rounded-full p-1 ring-1 ring-mist/15">
        {SERIES_CHOICES.map((choice) => {
          const selected = choice.bestOf === bestOf;
          return (
            <button
              key={choice.bestOf}
              type="button"
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => {
                if (!selected) onPick(choice.bestOf);
              }}
              className={`min-h-11 rounded-full text-base transition disabled:opacity-60 ${selected ? "bg-gold text-ink" : "text-ivory hover:bg-ink-hover"}`}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
      {bestOf > 1 && <p className="text-sm text-mist">First to 2 wins takes the series. Rematch plays the next game.</p>}
    </div>
  );
}

interface LobbyPlayerRowProps {
  player: RoomSnapshot["players"][number];
  isMe: boolean;
  showReady: boolean;
  onManage: (() => void) | null; // set for the host, on everyone else's row
}

function LobbyPlayerRow({ player, isMe, showReady, onManage }: LobbyPlayerRowProps) {
  const content = (
    <>
      <Avatar name={player.name} avatar={player.avatar} />
      <span className="display-serif min-w-0 truncate text-2xl text-ivory">{player.name}</span>
      {isMe && <Label className="shrink-0 text-mist/80">You</Label>}
      {player.isHost && <Label className="shrink-0 text-gold">Host</Label>}
      <span className="ml-auto flex shrink-0 items-center gap-3">
        {!showReady ? null : player.isReady ? (
          <Label className="flex items-center gap-1 text-gold">
            {/* The tick pops in when a player turns ready. */}
            <m.span
              key="tick"
              className="inline-flex"
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING.pop}
            >
              <Check size={14} strokeWidth={ICON_STROKE} aria-hidden />
            </m.span>
            Ready
          </Label>
        ) : (
          <Label className="text-mist/70">Not ready</Label>
        )}
        <span
          className={`size-2.5 rounded-full ${player.isConnected ? "bg-ivory" : "ring-1 ring-mist/60"}`}
          role="img"
          aria-label={player.isConnected ? "online" : "offline"}
        />
      </span>
    </>
  );
  if (onManage === null) {
    return <div className="flex min-h-11 items-center gap-3">{content}</div>;
  }
  return (
    <button
      type="button"
      onClick={onManage}
      className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-ink-hover"
    >
      {/* Read as "Manage Ben, Ready, online": the visible text stays in the name. */}
      <span className="sr-only">Manage </span>
      {content}
    </button>
  );
}
