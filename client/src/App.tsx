import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { lazyNamed } from "./lib/lazyNamed";
import { DISTANCE, enterTransition, exitTransition } from "./lib/motion";
import { useHelpStore } from "./store/helpStore";
import { loadLocalResultsPage } from "./lib/lazyPages";
import { Toaster } from "./components/Toaster";
import { CategoryPickerPage } from "./pages/CategoryPickerPage";
import { HomePage } from "./pages/HomePage";
import { HubPage } from "./pages/HubPage";
import { BD, gameFromPath, LEGACY_BUDGET_DRAFT_PATHS, SPY } from "./lib/routes";
import { LocalGamePage } from "./pages/LocalGamePage";
import { JoinPage } from "./pages/JoinPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { NewGamePage } from "./pages/NewGamePage";
import { RoomPage } from "./pages/RoomPage";

// Loaded only when opened, to keep the first download small.
const AdminPage = lazyNamed(() => import("./pages/AdminPage"), "AdminPage");
const DailyPage = lazyNamed(() => import("./pages/DailyPage"), "DailyPage");
const GameDetailPage = lazyNamed(() => import("./pages/GameDetailPage"), "GameDetailPage");
const LeaderboardPage = lazyNamed(() => import("./pages/LeaderboardPage"), "LeaderboardPage");
const StatsPage = lazyNamed(() => import("./pages/StatsPage"), "StatsPage");
const LocalResultsPage = lazyNamed(loadLocalResultsPage, "LocalResultsPage");
const MyGamesPage = lazyNamed(() => import("./pages/MyGamesPage"), "MyGamesPage");
const StyleGuidePage = lazyNamed(() => import("./pages/StyleGuidePage"), "StyleGuidePage");
const SpyHomePage = lazyNamed(() => import("./pages/spy/SpyHomePage"), "SpyHomePage");
const SpySetupPage = lazyNamed(() => import("./pages/spy/SpySetupPage"), "SpySetupPage");
const SpyLocalGamePage = lazyNamed(() => import("./pages/spy/SpyLocalGamePage"), "SpyLocalGamePage");
const SpyCreateRoomPage = lazyNamed(() => import("./pages/spy/SpyCreateRoomPage"), "SpyCreateRoomPage");
const SpySoloSetupPage = lazyNamed(() => import("./pages/spy/SpySoloSetupPage"), "SpySoloSetupPage");
const SpySoloGamePage = lazyNamed(() => import("./pages/spy/SpySoloGamePage"), "SpySoloGamePage");
const HowToPlay = lazyNamed(() => import("./components/HowToPlay"), "HowToPlay");

export function App() {
  const location = useLocation();
  useFirstVisitHelp(location.pathname);
  const leaveBy = useReducedMotion() === true ? 0 : -DISTANCE.page / 2; // reduce motion: fade only
  return (
    <>
      <Toaster />
      <LazyHowToPlay />
      {/* Pages fade and slide between routes. The old page leaves quickly
          before the new one arrives (mode="wait"), so they never overlap. */}
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={location.pathname}
          initial={{ opacity: 0, y: DISTANCE.page }}
          animate={{ opacity: 1, y: 0, transition: enterTransition }}
          exit={{ opacity: 0, y: leaveBy, transition: exitTransition }}
        >
          {/* While a page's code downloads: an empty page the same height, no flash. */}
          <Suspense fallback={<div className="min-h-dvh" />}>
            <Routes location={location}>
              <Route path="/" element={<HubPage />} />
              <Route path="/join" element={<JoinPage />} />
              <Route path="/join/:code" element={<JoinPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/style-guide" element={<StyleGuidePage />} />
              <Route path={BD}>
                <Route index element={<HomePage />} />
                <Route path="new/:mode" element={<CategoryPickerPage />} />
                <Route path="new/:mode/:categorySlug" element={<NewGamePage />} />
                <Route path="play" element={<LocalGamePage />} />
                <Route path="results" element={<LocalResultsPage />} />
                <Route path="room/:code" element={<RoomPage />} />
                <Route path="daily" element={<DailyPage />} />
                <Route path="leaderboard" element={<LeaderboardPage />} />
                <Route path="stats" element={<StatsPage />} />
                <Route path="games" element={<MyGamesPage />} />
                <Route path="games/:id" element={<GameDetailPage />} />
              </Route>
              <Route path={SPY}>
                <Route index element={<SpyHomePage />} />
                <Route path="setup" element={<SpySetupPage />} />
                <Route path="play" element={<SpyLocalGamePage />} />
                <Route path="online" element={<SpyCreateRoomPage />} />
                <Route path="solo" element={<SpySoloSetupPage />} />
                <Route path="solo/play" element={<SpySoloGamePage />} />
                <Route path="room/:code" element={<RoomPage />} />
              </Route>
              {LEGACY_BUDGET_DRAFT_PATHS.map((path) => (
                <Route key={path} path={path} element={<LegacyRedirect />} />
              ))}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </m.div>
      </AnimatePresence>
    </>
  );
}

// Budget Draft's pages before GameVerse: same page, now under /budget-draft.
function LegacyRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={`${BD}${pathname}${search}${hash}`} replace />;
}

// A game's how-to-play cards open by themselves on the first visit to that game.
function useFirstVisitHelp(pathname: string) {
  const showFirstTime = useHelpStore((store) => store.showFirstTime);
  const game = gameFromPath(pathname);
  useEffect(() => {
    if (game !== null) {
      showFirstTime(game);
    }
  }, [game, showFirstTime]);
}

// The how-to-play cards download the first time they open (on a first visit,
// or from the "?" button), then stay mounted.
function LazyHowToPlay() {
  const open = useHelpStore((store) => store.open);
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) {
    setEverOpened(true);
  }
  if (!everOpened) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <HowToPlay />
    </Suspense>
  );
}
