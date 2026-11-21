import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { initWizardChess } from './wizardChessEngine.js';
import {
  CLOCK_PRESET_CONFIG,
  createFallbackChessController,
  type WizardChessController,
  type WizardChessUISnapshot,
} from './engine/fallbackEngine';
import {
  clearCareerStats,
  clearGameHistory,
  countRecordCaptures,
  DEFAULT_SETTINGS,
  deleteGameHistoryRecord,
  formatDurationClock,
  loadActiveGame,
  loadCareerStats,
  loadGameHistory,
  loadSettings,
  resolveRecordOutcome,
  saveSettings,
  type AIDifficulty,
  type ArenaId,
  type CareerStats,
  type ClockDirection,
  type ClockPresetId,
  type CompletedGameRecord,
  type GameSettings,
  type GraphicsQuality,
  type PlayerColor,
  type PlayMode,
  type RecordedMove,
  type ReducedMotionSetting,
  type RendererPreference,
  type SavedGameState,
} from './engine/storage';
import { ARENA_CATALOG } from './arenas/roboticsLabArena';
import { Board2DFallback } from './components/Board2DFallback';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ArcadeLandingPage } from './components/ArcadeLandingPage';
import { CrownDraughtsGame } from './components/CrownDraughtsGame';
import { OrbitalReversiGame } from './components/OrbitalReversiGame';
import { AgentSamAssistant } from './components/AgentSamAssistant';
import { PPrimeElectricIcon, PPrimeSpectrumIcon } from './components/BrandIcons';
import {
  emitEntertainmentStateUpdate,
  notifyEntertainmentHostReady,
} from './integrations/entertainment/hostAdapter';
import {
  buildD1UpsertSql,
  D1_CHESS_SCHEMA_SQL,
  toD1GameBundle,
} from './integrations/entertainment/d1Schema';
import {
  getInitialMcpDisplayMode,
  initMcpAppsBridge,
  isMcpHostEmbedded,
  requestMcpDisplayMode,
  syncMcpModelContext,
  type McpDisplayMode,
} from './integrations/mcpApps/bridge';

const PIECE_GLYPHS: Record<string, string> = {
  queen: '♛',
  rook: '♜',
  bishop: '♝',
  knight: '♞',
  pawn: '♟',
};

const PIECE_MATERIAL_POINTS: Record<string, number> = {
  queen: 9,
  rook: 5,
  bishop: 3,
  knight: 3,
  pawn: 1,
};

const ARENA_CARD_META: Record<ArenaId, { tag: string; crewLabel: string }> = {
  cathedral: {
    tag: 'Sculpted Marble & Gold',
    crewLabel: 'Royal Stone Sanctum',
  },
  robotics: {
    tag: 'EVA Astronauts & Franka Panda',
    crewLabel: 'Robo World',
  },
};

function formatClock(totalSeconds: number, direction: ClockDirection, preset: ClockPresetId): string {
  if (preset === 'unlimited' && direction === 'down') return '∞';
  const safe = Math.max(0, totalSeconds);
  if (direction === 'down') {
    if (safe <= 0) return '0:00.0';
    if (safe < 10) {
      const whole = Math.floor(safe);
      const tenths = Math.floor((safe - whole) * 10);
      return `0:0${whole}.${tenths}`;
    }
  }
  const rounded = Math.floor(safe);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function ArenaEmblem({ arena }: { arena: ArenaId }) {
  if (arena === 'robotics') {
    return <PPrimeElectricIcon size={24} className="world-emblem" label="Robo World" />;
  }
  return (
    <svg className="world-emblem" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        d="M14 3.5V7.5M12 5.5H16M8.5 12L10.5 19H17.5L19.5 12L16.5 14L14 9.5L11.5 14L8.5 12Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M8 22.5H20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function HudIcon({ name }: { name: 'undo' | 'draw' | 'resign' | 'reset' | 'camera' | 'arena' | 'soundOn' | 'soundOff' | 'view' | 'settings' | 'history' | 'hide' }) {
  switch (name) {
    case 'undo':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M8 5L4 9L8 13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4.5 9H12.5C15 9 16.5 10.6 16.5 12.8C16.5 14.7 15.1 16 13 16H10.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'draw':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M10 3.5V16.5M5 6.5H15M5 6.5L3 11.5H7L5 6.5ZM15 6.5L13 11.5H17L15 6.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      );
    case 'resign':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M5 3.5V17M5 4.5H14.5L12.5 8L14.5 11.5H5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'reset':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M15.8 7.5A6.5 6.5 0 1 0 16.4 12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M16 4V7.8H12.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'camera':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="2.8" y="5.5" width="10.4" height="9" rx="1.8" stroke="currentColor" strokeWidth="1.6" />
          <path d="M13.2 8.5L17.2 6.4V13.6L13.2 11.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'arena':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M10 2.5L16.5 6.2V13.8L10 17.5L3.5 13.8V6.2L10 2.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M10 10L16.5 6.2M10 10V17.5M10 10L3.5 6.2" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'soundOn':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M3.5 8H6.8L11 4.5V15.5L6.8 12H3.5V8Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M14 7.2C15 8.1 15.5 9 15.5 10C15.5 11 15 11.9 14 12.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'soundOff':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M3.5 8H6.8L11 4.5V15.5L6.8 12H3.5V8Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M14 8L17.5 11.5M17.5 8L14 11.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'view':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="3.5" y="3.5" width="13" height="13" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10 3.5V16.5M3.5 10H16.5" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'settings':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="2.7" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10 3V4.8M10 15.2V17M3 10H4.8M15.2 10H17M5.1 5.1L6.4 6.4M13.6 13.6L14.9 14.9M14.9 5.1L13.6 6.4M6.4 13.6L5.1 14.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'history':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10 6.5V10.3L12.7 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'hide':
      return (
        <svg className="hud-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M2.5 10C4.6 6.6 7.1 5 10 5C12.9 5 15.4 6.6 17.5 10C15.4 13.4 12.9 15 10 15C7.1 15 4.6 13.4 2.5 10Z" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="10" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
  }
}

export default function App() {
  const controllerRef = useRef<WizardChessController | null>(null);
  const statusPillRef = useRef<HTMLDivElement | null>(null);
  const cameraMenuRef = useRef<HTMLDivElement | null>(null);

  const initialSettings = useMemo<GameSettings>(() => {
    const loaded = loadSettings();
    if (typeof window !== 'undefined') {
      const urlArena = new URLSearchParams(window.location.search).get('arena');
      if (urlArena === 'robotics' || urlArena === 'cathedral') {
        return { ...loaded, arenaId: urlArena };
      }
    }
    return loaded;
  }, []);
  const mcpEmbedded = useMemo(() => isMcpHostEmbedded(), []);

  const [settingsState, setSettingsState] = useState<GameSettings>(initialSettings);
  const [rendererPref, setRendererPref] = useState<RendererPreference>(initialSettings.rendererPreference);
  const [screen, setScreen] = useState<'landing' | 'home' | 'game' | 'draughts' | 'reversi'>(() => {
    if (typeof window === 'undefined') return 'landing';
    const params = new URLSearchParams(window.location.search);
    if (mcpEmbedded || params.get('play') === '1') return 'game';
    const gameParam = params.get('game');
    if (gameParam === 'draughts' || gameParam === 'checkers') return 'draughts';
    if (gameParam === 'reversi') return 'reversi';
    if (gameParam === 'chess' || params.get('screen') === 'home' || params.get('arena')) return 'home';
    return 'landing';
  });
  const [chessMounted, setChessMounted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return Boolean(
      mcpEmbedded ||
        params.get('play') === '1' ||
        params.get('game') === 'chess' ||
        params.get('screen') === 'home' ||
        params.get('arena')
    );
  });
  const pendingChessActionRef = useRef<
    { kind: 'quick'; arena?: ArenaId } | { kind: 'resume' } | null
  >(null);
  const [savedActiveGame, setSavedActiveGame] = useState<SavedGameState | null>(() => loadActiveGame());
  const [completedGames, setCompletedGames] = useState<CompletedGameRecord[]>(() => loadGameHistory());
  const [careerStats, setCareerStats] = useState<CareerStats>(() => loadCareerStats());

  const [snapshot, setSnapshot] = useState<WizardChessUISnapshot | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [mcpDisplayMode, setMcpDisplayMode] = useState<McpDisplayMode>(() => getInitialMcpDisplayMode());

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [clockMenuOpen, setClockMenuOpen] = useState(false);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const [mobileCamIdx, setMobileCamIdx] = useState(0);
  const [isTouchUi, setIsTouchUi] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(pointer: coarse)')?.matches || navigator.maxTouchPoints > 0)
      : false
  );

  const [activeModal, setActiveModal] = useState<'none' | 'settings' | 'history' | 'fenpgn'>('none');
  const [gameOverDismissedForId, setGameOverDismissedForId] = useState<string | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState<'pgn' | 'fen' | 'd1schema' | 'd1sql' | null>(null);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [uiHidden, setUiHidden] = useState(false);

  // Quick setup draft inside Opening Screen / Settings modal
  const [draftArena, setDraftArena] = useState<ArenaId>(initialSettings.arenaId);
  const [draftPlayMode, setDraftPlayMode] = useState<PlayMode>(initialSettings.playMode);
  const [draftColor, setDraftColor] = useState<PlayerColor>(initialSettings.playerColor);
  const [draftDifficulty, setDraftDifficulty] = useState<AIDifficulty>(initialSettings.difficulty);
  const [draftClock, setDraftClock] = useState<ClockPresetId>(initialSettings.clockPreset);
  const [draftDirection, setDraftDirection] = useState<ClockDirection>(initialSettings.clockDirection);
  const [draftQuality, setDraftQuality] = useState<GraphicsQuality>(initialSettings.graphicsQuality);
  const [draftMotion, setDraftMotion] = useState<ReducedMotionSetting>(initialSettings.reducedMotion);
  const [draftRenderer, setDraftRenderer] = useState<RendererPreference>(initialSettings.rendererPreference);

  const lastSyncedFenRef = useRef<string>('');
  const activeArenaId: ArenaId = snapshot?.arenaId || settingsState.arenaId || draftArena || 'cathedral';
  const visualArena: ArenaId = screen === 'home' ? draftArena : activeArenaId;

  useEffect(() => {
    document.body.dataset.arena = visualArena;
  }, [visualArena]);

  // Mount / Remount 3D or 2D Controller cleanly when Wizard Chess is entered or renderer changes
  useEffect(() => {
    const currentSettings = loadSettings();
    notifyEntertainmentHostReady(currentSettings);

    if (!chessMounted) {
      return;
    }

    const handleStateChange = (next: WizardChessUISnapshot) => {
      setSnapshot(next);
      setSavedActiveGame(loadActiveGame());

      if (next.fen !== lastSyncedFenRef.current) {
        lastSyncedFenRef.current = next.fen;
        const lastMove = next.moves[next.moves.length - 1];
        const statusLabel = next.isGameOver
          ? next.termination || 'Game Over'
          : next.inCheck
          ? 'Check'
          : 'In Progress';

        syncMcpModelContext({
          fen: next.fen,
          turn: next.turn,
          moveCount: next.moves.length,
          lastSan: lastMove?.san,
          status: statusLabel,
        });

        emitEntertainmentStateUpdate(loadActiveGame(), {
          gameId: next.gameId,
          fen: next.fen,
          turn: next.turn,
          moveCount: next.moves.length,
          isGameOver: next.isGameOver,
          result: next.result,
          termination: next.termination,
        });
      }
    };

    const handleWebGLUnavailable = (reason: string) => {
      setFallbackReason(reason);
    };

    const handleGameCompleted = () => {
      setCompletedGames(loadGameHistory());
      setCareerStats(loadCareerStats());
    };

    let ctrl: WizardChessController;
    if (rendererPref === '2d') {
      ctrl = createFallbackChessController({
        initialSettings: currentSettings,
        force2D: true,
        onStateChange: handleStateChange,
        onWebGLUnavailable: handleWebGLUnavailable,
        onGameCompleted: handleGameCompleted,
      });
    } else {
      setFallbackReason(null);
      ctrl = initWizardChess({
        initialSettings: currentSettings,
        onStateChange: handleStateChange,
        onWebGLUnavailable: handleWebGLUnavailable,
        onGameCompleted: handleGameCompleted,
      }) as WizardChessController;
    }

    controllerRef.current = ctrl;
    setSnapshot(ctrl.getSnapshot());

    const pending = pendingChessActionRef.current;
    if (pending) {
      pendingChessActionRef.current = null;
      if (pending.kind === 'resume') {
        const saved = loadActiveGame();
        if (saved) ctrl.resumeSavedGame(saved);
      } else if (pending.kind === 'quick') {
        const latest = loadSettings();
        const merged = pending.arena ? { ...latest, arenaId: pending.arena } : latest;
        saveSettings(merged);
        ctrl.resetChessBoard(true, merged);
      }
    }

    return () => {
      ctrl.destroy();
      if (controllerRef.current === ctrl) {
        controllerRef.current = null;
      }
    };
  }, [chessMounted, rendererPref]);

  // MCP Apps Host Bridge
  useEffect(() => {
    const cleanup = initMcpAppsBridge({
      onDisplayModeChange: (mode) => setMcpDisplayMode(mode),
      onToolPayload: (payload) => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;
        if (payload.displayMode) setMcpDisplayMode(payload.displayMode);
        if (payload.pgn) {
          ctrl.loadPgn(payload.pgn);
          setScreen('game');
        } else if (payload.fen) {
          ctrl.loadFen(payload.fen);
          setScreen('game');
        } else if (payload.playMode || payload.difficulty || payload.playerColor || payload.clockPreset) {
          ctrl.resetChessBoard(true, {
            playMode: payload.playMode,
            difficulty: payload.difficulty,
            playerColor: payload.playerColor,
            clockPreset: payload.clockPreset,
          });
          setScreen('game');
        }
      },
    });
    return cleanup;
  }, []);

  // Global keyboard & outside-click listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSheetOpen(false);
        setClockMenuOpen(false);
        setCameraMenuOpen(false);
        setActiveModal('none');
      }
      if (
        (e.key === 'h' || e.key === 'H') &&
        screen === 'game' &&
        activeModal === 'none' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement?.tagName || '').toUpperCase())
      ) {
        setClockMenuOpen(false);
        setCameraMenuOpen(false);
        setUiHidden(document.body.classList.contains('cinematic-ui-hidden'));
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (clockMenuOpen && statusPillRef.current && !statusPillRef.current.contains(target)) {
        setClockMenuOpen(false);
      }
      if (cameraMenuOpen && cameraMenuRef.current && !cameraMenuRef.current.contains(target)) {
        setCameraMenuOpen(false);
      }
    };
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setMobileSheetOpen(false);
      }
      setIsTouchUi(
        Boolean(window.matchMedia?.('(pointer: coarse)')?.matches || navigator.maxTouchPoints > 0)
      );
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [clockMenuOpen, cameraMenuOpen, screen, activeModal]);

  // Live preview Arena switch on Home screen
  const handleSelectHomeArena = useCallback(
    (id: ArenaId) => {
      setDraftArena(id);
      const nextSettings: GameSettings = { ...settingsState, arenaId: id };
      saveSettings(nextSettings);
      setSettingsState(nextSettings);
      controllerRef.current?.setArena(id);
    },
    [settingsState]
  );

  const startFreshMatch = useCallback(
    (overrides?: Partial<GameSettings>) => {
      const merged: GameSettings = {
        ...DEFAULT_SETTINGS,
        ...settingsState,
        arenaId: draftArena,
        playMode: draftPlayMode,
        playerColor: draftColor,
        difficulty: draftDifficulty,
        clockPreset: draftClock,
        clockDirection: draftDirection,
        graphicsQuality: draftQuality,
        reducedMotion: draftMotion,
        rendererPreference: draftRenderer,
        ...overrides,
      };
      saveSettings(merged);
      setSettingsState(merged);
      setGameOverDismissedForId(null);
      setActiveModal('none');
      setMobileSheetOpen(false);
      setChessMounted(true);
      setScreen('game');

      if (merged.rendererPreference !== rendererPref) {
        setRendererPref(merged.rendererPreference);
      } else if (controllerRef.current) {
        controllerRef.current.resetChessBoard(true, merged);
      } else {
        pendingChessActionRef.current = { kind: 'quick', arena: merged.arenaId };
      }
    },
    [
      settingsState,
      draftArena,
      draftPlayMode,
      draftColor,
      draftDifficulty,
      draftClock,
      draftDirection,
      draftQuality,
      draftMotion,
      draftRenderer,
      rendererPref,
    ]
  );

  const handleContinueSavedGame = useCallback(() => {
    const saved = loadActiveGame();
    if (!saved) return;
    setGameOverDismissedForId(null);
    setChessMounted(true);
    setScreen('game');
    if (controllerRef.current) {
      controllerRef.current.resumeSavedGame(saved);
    } else {
      pendingChessActionRef.current = { kind: 'resume' };
    }
  }, []);

  const handleOpenChessLobbyFromArcade = useCallback(
    (arenaId?: ArenaId) => {
      if (arenaId) {
        setDraftArena(arenaId);
        const updated: GameSettings = { ...settingsState, arenaId };
        saveSettings(updated);
        setSettingsState(updated);
        controllerRef.current?.setArena(arenaId);
      }
      setChessMounted(true);
      setScreen('home');
    },
    [settingsState]
  );

  const handleReturnToArcade = useCallback(() => {
    setMobileSheetOpen(false);
    setClockMenuOpen(false);
    setCameraMenuOpen(false);
    setActiveModal('none');
    if (snapshot && !snapshot.clockPaused && !snapshot.isGameOver) {
      controllerRef.current?.toggleClockPause();
    }
    setSavedActiveGame(loadActiveGame());
    setCompletedGames(loadGameHistory());
    setCareerStats(loadCareerStats());
    setScreen('landing');
  }, [snapshot]);

  const handleApplyLiveSettings = useCallback(() => {
    const ctrl = controllerRef.current;
    const nextSettings: GameSettings = {
      ...settingsState,
      arenaId: draftArena,
      playMode: draftPlayMode,
      playerColor: draftColor,
      difficulty: draftDifficulty,
      clockPreset: draftClock,
      clockDirection: draftDirection,
      graphicsQuality: draftQuality,
      reducedMotion: draftMotion,
      rendererPreference: draftRenderer,
    };
    saveSettings(nextSettings);
    setSettingsState(nextSettings);

    if (nextSettings.rendererPreference !== rendererPref) {
      setRendererPref(nextSettings.rendererPreference);
      setActiveModal('none');
      return;
    }
    if (ctrl) {
      if (snapshot?.arenaId !== draftArena) ctrl.setArena(draftArena);
      if (snapshot?.playMode !== draftPlayMode) ctrl.setPlayMode(draftPlayMode);
      if (snapshot?.playerColor !== draftColor) ctrl.setPlayerColor(draftColor);
      if (snapshot?.difficulty !== draftDifficulty) ctrl.setDifficulty(draftDifficulty);
      if (snapshot?.clockPreset !== draftClock) ctrl.setClockMode(draftClock);
      if (snapshot?.clockDirection !== draftDirection) ctrl.setClockDirection(draftDirection);
      ctrl.setGraphicsQuality(draftQuality);
      ctrl.setReducedMotion(draftMotion);
    }
    setActiveModal('none');
  }, [
    settingsState,
    draftArena,
    draftPlayMode,
    draftColor,
    draftDifficulty,
    draftClock,
    draftDirection,
    draftQuality,
    draftMotion,
    draftRenderer,
    rendererPref,
    snapshot,
  ]);

  const handleSwitchArenaLive = useCallback(() => {
    const nextArena: ArenaId = activeArenaId === 'robotics' ? 'cathedral' : 'robotics';
    const nextSettings: GameSettings = { ...settingsState, arenaId: nextArena };
    saveSettings(nextSettings);
    setSettingsState(nextSettings);
    setDraftArena(nextArena);
    controllerRef.current?.setArena(nextArena);
  }, [activeArenaId, settingsState]);

  const handleAssistantCommand = useCallback(
    (raw: string): { ok: boolean; reply: string } => {
      const ctrl = controllerRef.current;
      const trimmed = raw.trim();
      if (!ctrl || !trimmed) {
        return { ok: false, reply: 'Enter a move (e4) or command.' };
      }
      const lower = trimmed.toLowerCase();
      if (lower === '2d') {
        const updated = { ...settingsState, rendererPreference: '2d' as RendererPreference };
        saveSettings(updated);
        setSettingsState(updated);
        setDraftRenderer('2d');
        setRendererPref('2d');
        return { ok: true, reply: 'Switched to 2D Classic Board.' };
      }
      if (lower === '3d') {
        const updated = { ...settingsState, rendererPreference: 'auto' as RendererPreference };
        saveSettings(updated);
        setSettingsState(updated);
        setDraftRenderer('auto');
        setRendererPref('auto');
        return { ok: true, reply: 'Switched to 3D Arena.' };
      }
      if (lower === 'reset' || lower === 'new game') {
        ctrl.resetChessBoard(true);
        return { ok: true, reply: 'Started fresh match.' };
      }
      const ok = ctrl.submitMoveNotation(trimmed);
      if (ok) {
        return { ok: true, reply: `Executed ${trimmed}.` };
      }
      return { ok: false, reply: `Unrecognized move or command: "${trimmed}".` };
    },
    [settingsState]
  );

  const handleCopyText = useCallback(
    (kind: 'pgn' | 'fen' | 'd1schema' | 'd1sql', text: string) => {
      if (!text) return;
      navigator.clipboard?.writeText(text).catch(() => {});
      setCopiedFeedback(kind);
      window.setTimeout(() => setCopiedFeedback(null), 1500);
    },
    []
  );

  const handleCycleMobileCamera = useCallback(() => {
    const presets: ('player' | 'top' | 'side' | 'wide')[] = ['player', 'top', 'side', 'wide'];
    const nextIdx = (mobileCamIdx + 1) % presets.length;
    setMobileCamIdx(nextIdx);
    controllerRef.current?.setCameraPreset(presets[nextIdx]);
  }, [mobileCamIdx]);

  const handleImportPosition = useCallback(() => {
    const ctrl = controllerRef.current;
    const raw = importText.trim();
    if (!ctrl || !raw) {
      setImportError('Paste a valid FEN string or PGN move list first.');
      return;
    }
    const looksLikeFen = raw.includes('/') && raw.split(/\s+/).length >= 4;
    const res = looksLikeFen ? ctrl.loadFen(raw) : ctrl.loadPgn(raw);
    if (!res.ok) {
      setImportError(res.error || 'Unable to parse input as FEN or PGN.');
      return;
    }
    setImportError(null);
    setActiveModal('none');
    setScreen('game');
  }, [importText]);

  const handleToggleUI = useCallback((force?: boolean) => {
    const next = controllerRef.current?.toggleUI(force);
    if (typeof next === 'boolean') setUiHidden(next);
  }, []);

  // Pair moves into rows for clean algebraic table
  const moveRows = useMemo(() => {
    const rows: { num: number; white?: RecordedMove; black?: RecordedMove }[] = [];
    const moves = snapshot?.moves || [];
    for (let i = 0; i < moves.length; i += 2) {
      rows.push({
        num: Math.floor(i / 2) + 1,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return rows;
  }, [snapshot?.moves]);

  const latestMovePly = snapshot?.moves.length ?? 0;
  const highlightedMovePly =
    snapshot?.replayPly === 0
      ? null
      : snapshot?.selectedHistoryPly ?? (latestMovePly > 0 ? latestMovePly : null);

  const renderMoveHistoryButton = useCallback(
    (move: RecordedMove | undefined) => {
      if (!move) {
        return <span className="move-san placeholder">...</span>;
      }
      const isHighlightedOnBoard = highlightedMovePly === move.ply;
      const isLatestMove = latestMovePly > 0 && move.ply === latestMovePly;
      const tipParts = [`${move.fromSq}→${move.toSq}`];
      if (isHighlightedOnBoard) tipParts.push('Highlighted on 3D board');
      if (isLatestMove) tipParts.push('Latest move');
      tipParts.push('Click to highlight, double-click to inspect');

      return (
        <button
          type="button"
          className={`move-san-btn ${isHighlightedOnBoard ? 'selected' : ''} ${
            isLatestMove ? 'latest' : ''
          }`}
          aria-pressed={isHighlightedOnBoard}
          aria-current={isLatestMove ? 'step' : undefined}
          data-ply={move.ply}
          data-board-highlighted={isHighlightedOnBoard ? 'true' : undefined}
          data-latest={isLatestMove ? 'true' : undefined}
          onClick={() => controllerRef.current?.highlightHistoryMove(move.ply)}
          onDoubleClick={() => controllerRef.current?.enterReplayAtPly(move.ply)}
          title={tipParts.join(' • ')}
        >
          <span className="move-san-text">{move.san}</span>
          {(isHighlightedOnBoard || isLatestMove) && (
            <span className="move-san-indicators" aria-hidden="true">
              {isHighlightedOnBoard && (
                <svg className="move-board-glyph" viewBox="0 0 12 12" fill="none">
                  <rect
                    x="1.5"
                    y="4.5"
                    width="5.5"
                    height="5.5"
                    rx="1"
                    stroke="#4ea8de"
                    strokeWidth="1.4"
                    fill="rgba(78, 168, 222, 0.28)"
                  />
                  <rect
                    x="5"
                    y="1.5"
                    width="5.5"
                    height="5.5"
                    rx="1"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    fill="rgba(245, 215, 110, 0.34)"
                  />
                </svg>
              )}
              {isLatestMove && <span className="move-latest-dot" />}
            </span>
          )}
        </button>
      );
    },
    [highlightedMovePly, latestMovePly]
  );

  const turnStatusLabel = useMemo(() => {
    if (!snapshot) return visualArena === 'robotics' ? 'Calibrating Robo World...' : 'Summoning Sanctum...';
    if (snapshot.isReplayMode) {
      return `Replay: Move ${snapshot.replayPly ?? 0} / ${snapshot.moves.length}`;
    }
    if (snapshot.isGameOver) {
      if (snapshot.isCheckmate) {
        return `Checkmate — ${snapshot.winner === 'w' ? 'White' : 'Black'} Wins`;
      }
      if (snapshot.timeoutWinner) {
        return `Time Out — ${snapshot.timeoutWinner === 'w' ? 'White' : 'Black'} Wins`;
      }
      return snapshot.termination || 'Game Over';
    }
    if (snapshot.isAIThinking) {
      const actor = activeArenaId === 'robotics' ? 'Franka Arm Thinking...' : 'AI Thinking...';
      return `${snapshot.turn === 'w' ? 'White' : 'Black'} (${actor})`;
    }
    const base = snapshot.turn === 'w' ? 'White to Move' : 'Black to Move';
    return snapshot.inCheck ? `${base} — CHECK` : base;
  }, [snapshot, activeArenaId, visualArena]);

  const show2DBoard =
    rendererPref === '2d' || (snapshot !== null && !snapshot.webglActive);

  const showGameOverBanner =
    screen === 'game' &&
    Boolean(snapshot?.isGameOver) &&
    !snapshot?.isReplayMode &&
    gameOverDismissedForId !== snapshot?.gameId;

  const whiteClockClass = [
    'clock-readout clock-white',
    snapshot && !snapshot.isGameOver && snapshot.turn === 'w' ? 'active' : '',
    snapshot?.clockPaused ? 'paused' : '',
    snapshot && snapshot.clockDirection === 'down' && snapshot.clockPreset !== 'unlimited'
      ? snapshot.whiteSeconds <= 10
        ? 'critical-time'
        : snapshot.whiteSeconds <= 25
        ? 'low-time'
        : ''
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const blackClockClass = [
    'clock-readout clock-black',
    snapshot && !snapshot.isGameOver && snapshot.turn === 'b' ? 'active' : '',
    snapshot?.clockPaused ? 'paused' : '',
    snapshot && snapshot.clockDirection === 'down' && snapshot.clockPreset !== 'unlimited'
      ? snapshot.blackSeconds <= 10
        ? 'critical-time'
        : snapshot.blackSeconds <= 25
        ? 'low-time'
        : ''
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const capturedSummary = useMemo(() => {
    const byWhite = snapshot?.captured.byWhite || [];
    const byBlack = snapshot?.captured.byBlack || [];
    const whiteScore = byWhite.reduce((acc, p) => acc + (PIECE_MATERIAL_POINTS[p] || 0), 0);
    const blackScore = byBlack.reduce((acc, p) => acc + (PIECE_MATERIAL_POINTS[p] || 0), 0);
    return {
      whiteGlyphs: byWhite.map((p) => PIECE_GLYPHS[p] || '').join(''),
      blackGlyphs: byBlack.map((p) => PIECE_GLYPHS[p] || '').join(''),
      whiteLead: whiteScore > blackScore ? whiteScore - blackScore : 0,
      blackLead: blackScore > whiteScore ? blackScore - whiteScore : 0,
    };
  }, [snapshot?.captured.byWhite, snapshot?.captured.byBlack]);

  const isChessScreen = screen === 'home' || screen === 'game';

  return (
    <div className={mcpDisplayMode === 'inline' ? 'mcp-inline-shell' : ''}>
      <OfflineIndicator />

      {/* ENTERTAINMENT LANDING PAGE & MULTI-GAME ARCADE */}
      {screen === 'landing' && mcpDisplayMode !== 'inline' && (
        <ArcadeLandingPage
          savedChessGame={savedActiveGame}
          onPlayWizardChessQuick={(arenaId) =>
            startFreshMatch(arenaId ? { arenaId } : undefined)
          }
          onOpenWizardChessLobby={handleOpenChessLobbyFromArcade}
          onResumeWizardChess={handleContinueSavedGame}
          onPlayCrownDraughts={() => setScreen('draughts')}
          onPlayOrbitalReversi={() => setScreen('reversi')}
        />
      )}

      {screen === 'draughts' && (
        <CrownDraughtsGame
          onBackToArcade={handleReturnToArcade}
          onSwitchGame={(target) => {
            if (target === 'chess') handleOpenChessLobbyFromArcade();
            else setScreen('reversi');
          }}
        />
      )}

      {screen === 'reversi' && (
        <OrbitalReversiGame
          onBackToArcade={handleReturnToArcade}
          onSwitchGame={(target) => {
            if (target === 'chess') handleOpenChessLobbyFromArcade();
            else setScreen('draughts');
          }}
        />
      )}

      {chessMounted && !show2DBoard && (
        <div
          id="loading-overlay"
          style={{ display: isChessScreen ? undefined : 'none' }}
        >
          <div className="loader-emblem">
            <ArenaEmblem arena={visualArena} />
          </div>
          <div className="loader-title">Wizard Chess 3D</div>
          <div className="loader-bar-wrap">
            <div className="loader-bar" id="loader-bar"></div>
          </div>
          <div id="loader-text">
            {visualArena === 'robotics'
              ? 'Initializing Robo World & EVA Astronaut Fleet...'
              : 'Summoning Sanctum Architecture & Sculpted Pieces...'}
          </div>
        </div>
      )}

      {/* 3D Arena Canvas (or 2D Fallback Board when WebGL is unavailable / 2D chosen) */}
      <div
        id="canvas-container"
        style={{ display: chessMounted && isChessScreen && !show2DBoard ? 'block' : 'none' }}
        aria-hidden={!isChessScreen || show2DBoard}
      />

      {isChessScreen && show2DBoard && snapshot && (
        <Board2DFallback
          boardMatrix={snapshot.boardMatrix}
          flipped={snapshot.playerColor === 'b' && snapshot.playMode === 'ai'}
          turn={snapshot.turn}
          interactive={
            screen === 'game' &&
            !snapshot.isGameOver &&
            !snapshot.isReplayMode &&
            !snapshot.pendingPromotion &&
            !(snapshot.playMode === 'ai' && snapshot.turn !== snapshot.playerColor)
          }
          highlightedMove={snapshot.highlightedMove}
          getLegalMoves={(r, c) => controllerRef.current?.getLegalMovesForSquare(r, c) || []}
          onMoveAttempt={(fr, fc, tr, tc) => {
            controllerRef.current?.executeChessMove(fr, fc, tr, tc);
          }}
          fallbackReason={fallbackReason}
          arenaId={activeArenaId}
        />
      )}

      {/* OPENING SCREEN (Left-Docked Game Lobby showcasing Live 3D World on Right) */}
      {screen === 'home' && mcpDisplayMode !== 'inline' && (
        <main className="home-overlay" role="main" aria-label="Wizard Chess 3D Title Screen">
          <section className="home-card">
            <div className="home-publisher-row">
              <button
                type="button"
                id="btn-home-back-arcade"
                className="home-back-arcade-btn"
                onClick={handleReturnToArcade}
              >
                ← All Games
              </button>
              <span className="home-version-tag">
                <PPrimeSpectrumIcon size={18} />
                <span>v1.0.0</span>
              </span>
            </div>

            <div className="home-hero-block">
              <h1 className="home-title">Wizard Chess 3D</h1>
              <p className="home-subtitle">
                {ARENA_CATALOG[draftArena].subtitle}
              </p>
            </div>

            <div className="home-setup-grid">
              <div className="setup-field">
                <label className="setup-label">Select Arena World</label>
                <div className="world-card-grid" id="home-arena-selector">
                  {(['cathedral', 'robotics'] as ArenaId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      id={`btn-home-arena-${id}`}
                      className={`world-card-btn ${draftArena === id ? 'active' : ''}`}
                      onClick={() => handleSelectHomeArena(id)}
                    >
                      <ArenaEmblem arena={id} />
                      <div className="world-card-copy">
                        <span className="world-card-name">{ARENA_CATALOG[id].name}</span>
                        <span className="world-card-tag">{ARENA_CARD_META[id].tag}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="setup-split-row">
                <div className="setup-field">
                  <label className="setup-label">Match Mode</label>
                  <div className="segmented-row">
                    <button
                      type="button"
                      className={`seg-btn ${draftPlayMode === 'ai' ? 'active' : ''}`}
                      onClick={() => setDraftPlayMode('ai')}
                    >
                      {draftArena === 'robotics' ? 'vs 6-DOF AI' : 'vs Computer'}
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${draftPlayMode === 'local' ? 'active' : ''}`}
                      onClick={() => setDraftPlayMode('local')}
                    >
                      Local 2P
                    </button>
                  </div>
                </div>

                {draftPlayMode === 'ai' && (
                  <div className="setup-field">
                    <label className="setup-label">Command Side</label>
                    <div className="segmented-row">
                      <button
                        type="button"
                        className={`seg-btn ${draftColor === 'w' ? 'active' : ''}`}
                        onClick={() => setDraftColor('w')}
                      >
                        ♔ White
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${draftColor === 'b' ? 'active' : ''}`}
                        onClick={() => setDraftColor('b')}
                      >
                        ♚ Black
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {draftPlayMode === 'ai' && (
                <div className="setup-field">
                  <label className="setup-label">AI Difficulty</label>
                  <div className="segmented-row triple">
                    {(['novice', 'club', 'master'] as AIDifficulty[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        className={`seg-btn ${draftDifficulty === d ? 'active' : ''}`}
                        onClick={() => setDraftDifficulty(d)}
                      >
                        {d.charAt(0).toUpperCase() + d.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="setup-field">
                <label className="setup-label">Time Control</label>
                <div className="segmented-row quad">
                  {(['bullet', 'blitz', 'rapid', 'unlimited'] as ClockPresetId[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`seg-btn ${draftClock === preset ? 'active' : ''}`}
                      onClick={() => setDraftClock(preset)}
                    >
                      {CLOCK_PRESET_CONFIG[preset].label} ({CLOCK_PRESET_CONFIG[preset].short})
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="home-primary-actions">
              <button
                type="button"
                id="btn-home-play"
                className="sanctum-primary-btn large"
                onClick={() => startFreshMatch()}
              >
                Enter Arena &amp; Play
              </button>

              {savedActiveGame && (
                <button
                  type="button"
                  id="btn-home-continue"
                  className="sanctum-secondary-btn large"
                  onClick={handleContinueSavedGame}
                >
                  Resume Saved Match ({savedActiveGame.moves.length} moves)
                </button>
              )}
            </div>

            <div className="home-secondary-actions">
              <button
                type="button"
                className="hud-btn"
                onClick={() => setActiveModal('settings')}
              >
                Settings
              </button>
              <button
                type="button"
                className="hud-btn"
                onClick={() => {
                  setCompletedGames(loadGameHistory());
                  setCareerStats(loadCareerStats());
                  setActiveModal('history');
                }}
              >
                Archive ({completedGames.length})
              </button>
              <button
                type="button"
                className="hud-btn"
                onClick={() => {
                  setImportText(snapshot?.fen || '');
                  setImportError(null);
                  setActiveModal('fenpgn');
                }}
              >
                FEN / PGN
              </button>
              <PWAInstallButton />
            </div>
          </section>

          <AgentSamAssistant
            screen="home"
            activeArenaId={draftArena}
            statusLine={`${ARENA_CATALOG[draftArena].name} · ${draftPlayMode === 'ai' ? 'vs AI' : 'Local 2P'}`}
            is2DView={rendererPref === '2d'}
            onOpenSettings={() => setActiveModal('settings')}
            onSwitchArena={() =>
              handleSelectHomeArena(draftArena === 'robotics' ? 'cathedral' : 'robotics')
            }
            onOpenArchive={() => {
              setCompletedGames(loadGameHistory());
              setCareerStats(loadCareerStats());
              setActiveModal('history');
            }}
            onResetCamera={() => controllerRef.current?.setCameraPreset('reset')}
            onToggle2DView={() => {
              const nextPref: RendererPreference = rendererPref === '2d' ? 'auto' : '2d';
              const updated = { ...settingsState, rendererPreference: nextPref };
              saveSettings(updated);
              setSettingsState(updated);
              setDraftRenderer(nextPref);
              setRendererPref(nextPref);
            }}
          />
        </main>
      )}

      {/* IN-GAME HUD */}
      {screen === 'game' && (
        <>
          <button
            type="button"
            className="hud-btn mobile-only-restore-ui"
            id="btn-mobile-show-ui"
            onClick={() => handleToggleUI(false)}
            title="Show HUD Controls"
          >
            Show UI
          </button>

          {/* TOP BROADCAST MATCH BAR */}
          <div id="hud-top">
            <div className="hud-group" id="hud-left">
              {mcpDisplayMode !== 'inline' && (
                <button
                  type="button"
                  className="brand-pill brand-btn"
                  id="btn-menu-home"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    setClockMenuOpen(false);
                    setCameraMenuOpen(false);
                    setScreen('home');
                  }}
                  title="Return to Arena Lobby"
                >
                  <ArenaEmblem arena={activeArenaId} />
                  <span className="brand-title">Wizard Chess</span>
                  <span className="brand-sub">Lobby</span>
                </button>
              )}

              <div className={`status-pill ${snapshot?.inCheck && !snapshot?.isGameOver ? 'in-check' : ''}`} id="status-pill" ref={statusPillRef}>
                <div className="status-main-group">
                  <span
                    className={`turn-dot ${snapshot?.turn === 'b' ? 'black' : ''}`}
                    id="turn-dot"
                  ></span>
                  <span id="turn-text">{turnStatusLabel}</span>
                  <span className="mode-badge" id="mode-badge">
                    {snapshot?.playMode === 'local'
                      ? '2P'
                      : `${(snapshot?.difficulty || 'club').toUpperCase()}`}
                  </span>
                </div>

                <div className="status-clock-overlay" id="chess-clock-overlay" aria-label="Digital Chess Clock">
                  <div className={whiteClockClass} id="clock-white" title="White Clock">
                    <span className="clock-side-dot white" aria-hidden="true"></span>
                    <span className="clock-time" id="clock-white-time">
                      {formatClock(
                        snapshot?.whiteSeconds ?? 180,
                        snapshot?.clockDirection ?? 'down',
                        snapshot?.clockPreset ?? 'blitz'
                      )}
                    </span>
                  </div>
                  <div className={blackClockClass} id="clock-black" title="Black Clock">
                    <span className="clock-side-dot black" aria-hidden="true"></span>
                    <span className="clock-time" id="clock-black-time">
                      {formatClock(
                        snapshot?.blackSeconds ?? 180,
                        snapshot?.clockDirection ?? 'down',
                        snapshot?.clockPreset ?? 'blitz'
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`clock-settings-trigger ${clockMenuOpen ? 'active' : ''}`}
                    id="btn-clock-settings"
                    aria-expanded={clockMenuOpen}
                    aria-controls="clock-settings-popover"
                    title="Clock Settings"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCameraMenuOpen(false);
                      setClockMenuOpen((prev) => !prev);
                    }}
                  >
                    <span className="clock-mode-full" id="clock-mode-label">
                      {CLOCK_PRESET_CONFIG[snapshot?.clockPreset || 'blitz'].label}
                    </span>
                    <span className="clock-mode-short" aria-hidden="true">
                      {CLOCK_PRESET_CONFIG[snapshot?.clockPreset || 'blitz'].short}
                    </span>
                    <span className="clock-dir-glyph" id="clock-dir-glyph" aria-hidden="true">
                      {snapshot?.clockDirection === 'up' ? '↑' : '↓'}
                    </span>
                  </button>
                </div>

                <div
                  className={`clock-settings-popover ${clockMenuOpen ? 'open' : ''}`}
                  id="clock-settings-popover"
                  role="dialog"
                  aria-label="Chess Clock Settings"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="clock-popover-header">
                    <span className="clock-popover-title">Match Clock</span>
                    <span className="clock-popover-sub">
                      {CLOCK_PRESET_CONFIG[snapshot?.clockPreset || 'blitz'].label} •{' '}
                      {snapshot?.clockDirection === 'up' ? 'Count Up' : 'Count Down'}
                    </span>
                  </div>

                  <div className="clock-popover-group">
                    <span className="clock-popover-label">Time Control</span>
                    <div className="clock-segmented">
                      {(['bullet', 'blitz', 'rapid', 'unlimited'] as ClockPresetId[]).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`clock-opt-btn ${snapshot?.clockPreset === preset ? 'active' : ''}`}
                          onClick={() => controllerRef.current?.setClockMode(preset)}
                        >
                          {CLOCK_PRESET_CONFIG[preset].label} ({CLOCK_PRESET_CONFIG[preset].short})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="clock-popover-group">
                    <span className="clock-popover-label">Clock Mode</span>
                    <div className="clock-segmented">
                      <button
                        type="button"
                        className={`clock-opt-btn ${snapshot?.clockDirection === 'down' ? 'active' : ''}`}
                        onClick={() => controllerRef.current?.setClockDirection('down')}
                      >
                        Count Down ↓
                      </button>
                      <button
                        type="button"
                        className={`clock-opt-btn ${snapshot?.clockDirection === 'up' ? 'active' : ''}`}
                        onClick={() => controllerRef.current?.setClockDirection('up')}
                      >
                        Count Up ↑
                      </button>
                    </div>
                  </div>

                  <div className="clock-popover-actions">
                    <button
                      type="button"
                      className={`clock-action-btn ${snapshot?.clockPaused ? 'paused-active' : ''}`}
                      onClick={() => controllerRef.current?.toggleClockPause()}
                    >
                      {snapshot?.clockPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      className="clock-action-btn"
                      onClick={() => controllerRef.current?.resetChessClock()}
                    >
                      Reset Clocks
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              className={`hud-btn mobile-controls-trigger ${mobileSheetOpen ? 'active' : ''}`}
              id="btn-mobile-controls"
              aria-expanded={mobileSheetOpen}
              aria-controls="hud-right"
              onClick={() => {
                setClockMenuOpen(false);
                setCameraMenuOpen(false);
                setMobileSheetOpen((prev) => !prev);
              }}
            >
              {mobileSheetOpen ? 'Close' : 'Controls'}
            </button>

            <div
              className={`mobile-sheet-backdrop ${mobileSheetOpen ? 'open' : ''}`}
              onClick={() => setMobileSheetOpen(false)}
              aria-hidden="true"
            ></div>

            {/* UNIFIED BOTTOM ARCHITECTURAL COMMAND DOCK (Desktop) / SLIDE-UP SHEET (Mobile) */}
            <div
              className={`hud-group command-dock ${mobileSheetOpen ? 'mobile-sheet-open' : ''}`}
              id="hud-right"
            >
              <div
                className="mobile-sheet-handle-wrap"
                onClick={() => setMobileSheetOpen(false)}
                aria-hidden="true"
              >
                <div className="mobile-sheet-handle"></div>
              </div>

              <div className="mobile-sheet-header">
                <span className="mobile-sheet-title">Command Deck</span>
                <button
                  type="button"
                  className="mobile-sheet-close"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Close Controls"
                >
                  Close ✕
                </button>
              </div>

              <button
                type="button"
                className="hud-btn"
                id="btn-undo"
                disabled={!snapshot?.moves.length || snapshot.isReplayMode || snapshot.isAnimatingMove}
                onClick={() => {
                  controllerRef.current?.undoMove();
                  setMobileSheetOpen(false);
                }}
                title="Undo Last Move"
              >
                <HudIcon name="undo" />
                <span>Undo</span>
              </button>

              {snapshot?.canClaimDraw && !snapshot.isGameOver && (
                <button
                  type="button"
                  className="hud-btn primary"
                  id="btn-claim-draw"
                  onClick={() => {
                    controllerRef.current?.claimDraw();
                    setMobileSheetOpen(false);
                  }}
                  title={snapshot.claimReason || 'Claim Draw'}
                >
                  <HudIcon name="draw" />
                  <span>Claim Draw</span>
                </button>
              )}

              {!snapshot?.isGameOver && (snapshot?.moves.length ?? 0) > 0 && (
                <button
                  type="button"
                  className="hud-btn danger-subtle"
                  id="btn-resign"
                  onClick={() => {
                    controllerRef.current?.resignGame();
                    setMobileSheetOpen(false);
                  }}
                  title="Resign current game"
                >
                  <HudIcon name="resign" />
                  <span>Resign</span>
                </button>
              )}

              <button
                type="button"
                className="hud-btn"
                id="btn-reset"
                onClick={() => {
                  setGameOverDismissedForId(null);
                  controllerRef.current?.resetChessBoard(true);
                  setMobileSheetOpen(false);
                }}
                title="Start a Fresh Match"
              >
                <HudIcon name="reset" />
                <span>New Game</span>
              </button>

              <span className="hud-divider" aria-hidden="true"></span>

              {!show2DBoard && (
                <div className="camera-menu-wrap" ref={cameraMenuRef}>
                  <button
                    type="button"
                    className={`hud-btn ${cameraMenuOpen ? 'active' : ''}`}
                    id="btn-camera-menu"
                    onClick={() => {
                      setClockMenuOpen(false);
                      setCameraMenuOpen((prev) => !prev);
                    }}
                  >
                    <HudIcon name="camera" />
                    <span>Camera ▾</span>
                  </button>
                  {cameraMenuOpen && (
                    <div className="camera-popover" role="menu" aria-label="Camera Presets">
                      {[
                        ['player', 'Player View'],
                        ['opponent', 'Opponent View'],
                        ['top', 'Overhead View'],
                        ['side', 'Side Profile'],
                        ['wide', ARENA_CATALOG[activeArenaId].wideCameraLabel],
                        ['reset', 'Reset Camera'],
                      ].map(([preset, label]) => (
                        <button
                          key={preset}
                          type="button"
                          className="camera-popover-item"
                          onClick={() => {
                            controllerRef.current?.setCameraPreset(preset);
                            setCameraMenuOpen(false);
                            setMobileSheetOpen(false);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                className="hud-btn"
                id="btn-arena-toggle"
                onClick={() => {
                  handleSwitchArenaLive();
                  setMobileSheetOpen(false);
                }}
                title="Switch Arena World & Piece Skin (Gothic Cathedral / Robo World)"
              >
                <HudIcon name="arena" />
                <span>{ARENA_CATALOG[activeArenaId].shortName}</span>
              </button>

              <button
                type="button"
                className="hud-btn"
                id="btn-sound-toggle"
                onClick={() => controllerRef.current?.setSoundMuted(!(snapshot?.soundMuted ?? false))}
                title={snapshot?.soundMuted ? 'Unmute Sound Effects' : 'Mute Sound Effects'}
              >
                <HudIcon name={snapshot?.soundMuted ? 'soundOff' : 'soundOn'} />
                <span>{snapshot?.soundMuted ? 'Muted' : 'Audio'}</span>
              </button>

              <button
                type="button"
                className="hud-btn"
                id="btn-view-toggle"
                onClick={() => {
                  const nextPref: RendererPreference = show2DBoard ? 'auto' : '2d';
                  const updated = { ...settingsState, rendererPreference: nextPref };
                  saveSettings(updated);
                  setSettingsState(updated);
                  setDraftRenderer(nextPref);
                  setRendererPref(nextPref);
                  setMobileSheetOpen(false);
                }}
                title="Switch between 3D Arena and Classic 2D Board"
              >
                <HudIcon name="view" />
                <span>{show2DBoard ? '3D View' : '2D View'}</span>
              </button>

              <span className="hud-divider" aria-hidden="true"></span>

              <button
                type="button"
                className="hud-btn"
                id="btn-open-settings"
                onClick={() => {
                  setMobileSheetOpen(false);
                  setActiveModal('settings');
                }}
              >
                <HudIcon name="settings" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                className="hud-btn"
                id="btn-open-history"
                onClick={() => {
                  setCompletedGames(loadGameHistory());
                  setCareerStats(loadCareerStats());
                  setMobileSheetOpen(false);
                  setActiveModal('history');
                }}
              >
                <HudIcon name="history" />
                <span>Archive</span>
              </button>

              {mcpDisplayMode !== 'inline' && (
                <button
                  type="button"
                  className="hud-btn"
                  id="btn-in-game-all-games"
                  onClick={handleReturnToArcade}
                  title="Return to InnerAnimalMedia Game Library"
                >
                  <span>All Games</span>
                </button>
              )}

              <button
                type="button"
                className="hud-btn"
                id="btn-open-fen-pgn"
                onClick={() => {
                  setImportText(snapshot?.pgn || snapshot?.fen || '');
                  setImportError(null);
                  setMobileSheetOpen(false);
                  setActiveModal('fenpgn');
                }}
                title="FEN, PGN & D1 SQLite Export"
              >
                <span>FEN / D1</span>
              </button>

              <button
                type="button"
                className="hud-btn"
                id="btn-hide-ui"
                onClick={() => {
                  handleToggleUI();
                  setMobileSheetOpen(false);
                }}
                title="Toggle HUD visibility (Shortcut: H)"
              >
                <HudIcon name="hide" />
                <span>{uiHidden ? 'Show [H]' : 'Hide [H]'}</span>
              </button>

              <PWAInstallButton compact />

              {mcpEmbedded && (
                <button
                  type="button"
                  className="hud-btn primary"
                  onClick={() => {
                    const nextMode: McpDisplayMode = mcpDisplayMode === 'inline' ? 'fullscreen' : 'inline';
                    setMcpDisplayMode(nextMode);
                    requestMcpDisplayMode(nextMode);
                  }}
                >
                  {mcpDisplayMode === 'inline' ? 'Expand' : 'Compact'}
                </button>
              )}
            </div>
          </div>

          {/* MOBILE BOTTOM QUICK-ACTION BAR (Touch-First Dock <= 768px) */}
          <nav
            id="mobile-quick-bar"
            className="mobile-quick-bar"
            aria-label="Mobile Quick Controls"
          >
            <button
              type="button"
              id="btn-mobile-undo"
              className="mobile-quick-btn"
              disabled={!snapshot?.moves.length || snapshot.isReplayMode || snapshot.isAnimatingMove}
              onClick={() => controllerRef.current?.undoMove()}
            >
              <HudIcon name="undo" />
              <span>Undo</span>
            </button>

            {!show2DBoard ? (
              <button
                type="button"
                id="btn-mobile-cam"
                className="mobile-quick-btn"
                onClick={handleCycleMobileCamera}
              >
                <HudIcon name="camera" />
                <span>Cam</span>
              </button>
            ) : (
              <button
                type="button"
                id="btn-mobile-cam"
                className="mobile-quick-btn"
                onClick={() => {
                  const updated = { ...settingsState, rendererPreference: 'auto' as RendererPreference };
                  saveSettings(updated);
                  setSettingsState(updated);
                  setDraftRenderer('auto');
                  setRendererPref('auto');
                }}
              >
                <HudIcon name="view" />
                <span>3D</span>
              </button>
            )}

            <button
              type="button"
              id="btn-mobile-arena"
              className="mobile-quick-btn"
              onClick={handleSwitchArenaLive}
            >
              <HudIcon name="arena" />
              <span>{activeArenaId === 'robotics' ? 'Robo' : 'Sanctum'}</span>
            </button>

            <button
              type="button"
              id="btn-mobile-stats"
              className="mobile-quick-btn"
              onClick={() => {
                setCompletedGames(loadGameHistory());
                setCareerStats(loadCareerStats());
                setActiveModal('history');
              }}
            >
              <HudIcon name="history" />
              <span>Stats ({snapshot?.moves.length ?? 0})</span>
            </button>

            <button
              type="button"
              id="btn-mobile-deck"
              className={`mobile-quick-btn ${mobileSheetOpen ? 'active' : ''}`}
              onClick={() => {
                setClockMenuOpen(false);
                setCameraMenuOpen(false);
                setMobileSheetOpen((prev) => !prev);
              }}
            >
              <HudIcon name="settings" />
              <span>Deck</span>
            </button>
          </nav>

          {/* BOTTOM TELEMETRY STRIP (Clean Minimal Stats, Captured Material & Controls) */}
          <div id="hud-bottom">
            <div className="hint-pill" id="controls-hint">
              <strong>Controls:</strong>{' '}
              {isTouchUi
                ? 'Tap Piece • Drag Orbit • Pinch Zoom • Two-Finger Pan'
                : 'Click Piece • Drag Orbit • Right-Drag Pan • Scroll Zoom • WASD Fly • H Hide UI'}
            </div>

            <div className="minimal-stats-strip" id="minimal-match-stats" aria-label="Match Statistics">
              <span className="minimal-stat-item">
                <span className="minimal-stat-k">Plies</span>
                <strong className="minimal-stat-v">{snapshot?.moves.length ?? 0}</strong>
              </span>
              <span className="minimal-stat-sep" aria-hidden="true">·</span>
              <span className="minimal-stat-item">
                <span className="minimal-stat-k">Cap</span>
                <strong className="minimal-stat-v">
                  {(snapshot?.captured.byWhite.length ?? 0) + (snapshot?.captured.byBlack.length ?? 0)}
                </strong>
              </span>
              {latestMovePly > 0 && snapshot?.moves[latestMovePly - 1] && (
                <>
                  <span className="minimal-stat-sep" aria-hidden="true">·</span>
                  <button
                    type="button"
                    className="minimal-stat-move-btn"
                    id="btn-minimal-latest-move"
                    onClick={() => controllerRef.current?.highlightHistoryMove(latestMovePly)}
                    title="Highlight latest move on 3D board"
                  >
                    {snapshot.moves[latestMovePly - 1].san}
                  </button>
                </>
              )}
              <span className="minimal-stat-sep" aria-hidden="true">·</span>
              <button
                type="button"
                className="minimal-stat-archive-btn"
                id="btn-minimal-stats-archive"
                onClick={() => {
                  setCompletedGames(loadGameHistory());
                  setCareerStats(loadCareerStats());
                  setActiveModal('history');
                }}
                title="Open Career Stats & Full Move Log"
              >
                W/L {careerStats.winRatePct.toFixed(0)}%
              </button>
              {snapshot?.isReplayMode && (
                <div className="minimal-replay-inline">
                  <button
                    type="button"
                    className="minimal-replay-btn"
                    onClick={() => controllerRef.current?.stepReplay(-1)}
                    aria-label="Previous Move"
                  >
                    &lt;
                  </button>
                  <button
                    type="button"
                    className="minimal-replay-btn"
                    onClick={() => controllerRef.current?.stepReplay(1)}
                    aria-label="Next Move"
                  >
                    &gt;
                  </button>
                  <button
                    type="button"
                    className="minimal-replay-btn active"
                    onClick={() => controllerRef.current?.exitReplayToLive()}
                  >
                    Live
                  </button>
                </div>
              )}
            </div>

            {(capturedSummary.whiteGlyphs || capturedSummary.blackGlyphs) && (
              <div className="captured-pill" id="captured-tray">
                {capturedSummary.whiteGlyphs && (
                  <span className="captured-side">
                    <span className="captured-lbl">White</span>
                    <span className="captured-glyphs">{capturedSummary.whiteGlyphs}</span>
                    {capturedSummary.whiteLead > 0 && (
                      <span className="captured-adv">+{capturedSummary.whiteLead}</span>
                    )}
                  </span>
                )}
                {capturedSummary.blackGlyphs && (
                  <span className="captured-side">
                    <span className="captured-lbl">Black</span>
                    <span className="captured-glyphs">{capturedSummary.blackGlyphs}</span>
                    {capturedSummary.blackLead > 0 && (
                      <span className="captured-adv">+{capturedSummary.blackLead}</span>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>

          <AgentSamAssistant
            screen="game"
            activeArenaId={activeArenaId}
            statusLine={`${ARENA_CATALOG[activeArenaId].name} · ${turnStatusLabel}`}
            canUndo={Boolean(snapshot?.moves.length && !snapshot.isReplayMode && !snapshot.isAnimatingMove)}
            is2DView={show2DBoard}
            onOpenSettings={() => setActiveModal('settings')}
            onSwitchArena={handleSwitchArenaLive}
            onOpenArchive={() => {
              setCompletedGames(loadGameHistory());
              setCareerStats(loadCareerStats());
              setActiveModal('history');
            }}
            onResetCamera={() => controllerRef.current?.setCameraPreset('reset')}
            onToggle2DView={() => {
              const nextPref: RendererPreference = show2DBoard ? 'auto' : '2d';
              const updated = { ...settingsState, rendererPreference: nextPref };
              saveSettings(updated);
              setSettingsState(updated);
              setDraftRenderer(nextPref);
              setRendererPref(nextPref);
            }}
            onUndo={() => controllerRef.current?.undoMove()}
            onSubmitCommand={handleAssistantCommand}
          />
        </>
      )}

      {/* PAWN PROMOTION PICKER */}
      {snapshot?.pendingPromotion && (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Choose Pawn Promotion">
          <div className="sanctum-modal narrow">
            <div className="sanctum-modal-header">
              <h3>Promote Piece</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => controllerRef.current?.cancelPromotion()}
                aria-label="Cancel promotion"
              >
                ✕
              </button>
            </div>
            <div className="promotion-grid">
              {(
                [
                  ['q', 'Queen', snapshot.pendingPromotion.color === 'w' ? '♕' : '♛'],
                  ['r', 'Rook', snapshot.pendingPromotion.color === 'w' ? '♖' : '♜'],
                  ['b', 'Bishop', snapshot.pendingPromotion.color === 'w' ? '♗' : '♝'],
                  ['n', 'Knight', snapshot.pendingPromotion.color === 'w' ? '♘' : '♞'],
                ] as const
              ).map(([pieceChar, label, glyph]) => (
                <button
                  key={pieceChar}
                  type="button"
                  className="promotion-choice-btn"
                  onClick={() => controllerRef.current?.confirmPromotion(pieceChar)}
                >
                  <span className="promo-glyph">{glyph}</span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER BANNER */}
      <div
        id="checkmate-overlay"
        className={showGameOverBanner ? 'visible' : ''}
        role="status"
        aria-live="polite"
      >
        <div className="checkmate-banner">
          <div className="checkmate-ornament">
            ✦ &nbsp; {activeArenaId === 'robotics' ? 'Robo World Match Complete' : 'Sanctum Judgment'} &nbsp; ✦
          </div>
          <div className="checkmate-crown" id="checkmate-crown">
            {snapshot?.winner === 'b' ? '♚' : snapshot?.winner === 'w' ? '♔' : '⚖'}
          </div>
          <div className="checkmate-title" id="checkmate-title">
            {snapshot?.isCheckmate
              ? 'Checkmate'
              : snapshot?.winner
              ? 'Victory'
              : 'Draw'}
          </div>
          <div className="checkmate-rule"></div>
          <div className="checkmate-subtitle" id="checkmate-subtitle">
            {snapshot?.winner
              ? `${snapshot.winner === 'w' ? 'White' : 'Black'} Wins • ${snapshot.termination || 'Victory'}`
              : snapshot?.termination || 'Drawn Match'}
          </div>
          <div className="checkmate-actions">
            <button
              type="button"
              className="checkmate-btn"
              onClick={() => {
                setGameOverDismissedForId(null);
                controllerRef.current?.resetChessBoard(true);
              }}
            >
              Play Again
            </button>
            <button
              type="button"
              className="checkmate-btn"
              onClick={() => {
                if (snapshot) {
                  setGameOverDismissedForId(snapshot.gameId);
                  controllerRef.current?.enterReplayAtPly(snapshot.moves.length > 0 ? 1 : 0);
                }
              }}
            >
              Replay Moves
            </button>
            {snapshot?.isCheckmate && !show2DBoard && (
              <button
                type="button"
                className="checkmate-btn"
                onClick={() => {
                  const win = window as unknown as {
                    wizardChess?: { triggerCheckmateSequence?: (d?: string, w?: string) => void };
                  };
                  const defeated = snapshot.turn;
                  const winner = snapshot.winner || (defeated === 'w' ? 'b' : 'w');
                  win.wizardChess?.triggerCheckmateSequence?.(defeated, winner);
                }}
              >
                Replay King Fall
              </button>
            )}
            <button
              type="button"
              id="btn-gameover-open-archive"
              className="checkmate-btn"
              onClick={() => {
                if (snapshot) setGameOverDismissedForId(snapshot.gameId);
                setCompletedGames(loadGameHistory());
                setCareerStats(loadCareerStats());
                setActiveModal('history');
              }}
            >
              Career &amp; Archive
            </button>
            <button
              type="button"
              className="checkmate-btn secondary"
              onClick={() => snapshot && setGameOverDismissedForId(snapshot.gameId)}
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>

      {/* SETTINGS MODAL */}
      {activeModal === 'settings' && (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Game Settings">
          <div className="sanctum-modal">
            <div className="sanctum-modal-header">
              <h3>Arena &amp; Game Settings</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal('none')}
                aria-label="Close settings"
              >
                ✕
              </button>
            </div>

            <div className="modal-form-grid">
              <div className="setup-field">
                <label className="setup-label">3D Arena World</label>
                <div className="segmented-row">
                  {(['cathedral', 'robotics'] as ArenaId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`seg-btn ${draftArena === id ? 'active' : ''}`}
                      onClick={() => setDraftArena(id)}
                    >
                      {ARENA_CATALOG[id].name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setup-field">
                <label className="setup-label">Mode</label>
                <div className="segmented-row">
                  <button
                    type="button"
                    className={`seg-btn ${draftPlayMode === 'ai' ? 'active' : ''}`}
                    onClick={() => setDraftPlayMode('ai')}
                  >
                    vs AI
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${draftPlayMode === 'local' ? 'active' : ''}`}
                    onClick={() => setDraftPlayMode('local')}
                  >
                    Local 2P
                  </button>
                </div>
              </div>

              <div className="setup-field">
                <label className="setup-label">AI Difficulty</label>
                <div className="segmented-row triple">
                  {(['novice', 'club', 'master'] as AIDifficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`seg-btn ${draftDifficulty === d ? 'active' : ''}`}
                      onClick={() => setDraftDifficulty(d)}
                    >
                      {d.charAt(0).toUpperCase() + d.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setup-field">
                <label className="setup-label">Graphics Quality</label>
                <div className="segmented-row triple">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`seg-btn ${draftQuality === q ? 'active' : ''}`}
                      onClick={() => setDraftQuality(q)}
                    >
                      {q.charAt(0).toUpperCase() + q.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setup-field">
                <label className="setup-label">Reduced Motion</label>
                <div className="segmented-row triple">
                  {(['system', 'on', 'off'] as ReducedMotionSetting[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-btn ${draftMotion === m ? 'active' : ''}`}
                      onClick={() => setDraftMotion(m)}
                    >
                      {m.charAt(0).toUpperCase() + m.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setup-field">
                <label className="setup-label">Board View</label>
                <div className="segmented-row">
                  <button
                    type="button"
                    className={`seg-btn ${draftRenderer === 'auto' ? 'active' : ''}`}
                    onClick={() => setDraftRenderer('auto')}
                  >
                    3D Arena (WebGL)
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${draftRenderer === '2d' ? 'active' : ''}`}
                    onClick={() => setDraftRenderer('2d')}
                  >
                    2D Classic Board
                  </button>
                </div>
              </div>
            </div>

            <div className="modal-footer-actions">
              <button
                type="button"
                className="sanctum-secondary-btn"
                onClick={handleApplyLiveSettings}
              >
                Apply to Current Game
              </button>
              <button
                type="button"
                className="sanctum-primary-btn"
                onClick={() => startFreshMatch()}
              >
                Apply &amp; New Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME HISTORY & CAREER STATISTICS MODAL */}
      {activeModal === 'history' && (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="Completed Games Archive">
          <div className="sanctum-modal archive-modal">
            <div className="sanctum-modal-header">
              <h3>Archive &amp; Career Record</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal('none')}
                aria-label="Close history"
              >
                ✕
              </button>
            </div>

            <section
              id="archive-career-stats"
              className="career-stats-section"
              aria-label="Career Statistics"
            >
              <div className="career-stats-header">
                <span className="career-stats-kicker">Career Statistics</span>
                <span className="career-stats-summary" id="career-stats-wld">
                  {careerStats.wins}W · {careerStats.losses}L · {careerStats.draws}D ·{' '}
                  {careerStats.totalGames} {careerStats.totalGames === 1 ? 'Match' : 'Matches'}
                </span>
              </div>

              <div className="career-ratio-bar" aria-hidden="true">
                {careerStats.totalGames > 0 ? (
                  <>
                    <span
                      className="career-ratio-seg win"
                      style={{ width: `${(careerStats.wins / careerStats.totalGames) * 100}%` }}
                    />
                    <span
                      className="career-ratio-seg draw"
                      style={{ width: `${(careerStats.draws / careerStats.totalGames) * 100}%` }}
                    />
                    <span
                      className="career-ratio-seg loss"
                      style={{ width: `${(careerStats.losses / careerStats.totalGames) * 100}%` }}
                    />
                  </>
                ) : (
                  <span className="career-ratio-seg empty" style={{ width: '100%' }} />
                )}
              </div>

              <div className="career-stats-grid">
                <div className="career-stat-cell" id="career-stat-win-loss">
                  <span className="career-stat-label">Win / Loss %</span>
                  <strong className="career-stat-value">
                    {careerStats.winRatePct.toFixed(1)}% / {careerStats.lossRatePct.toFixed(1)}%
                  </strong>
                  <span className="career-stat-sub">
                    {careerStats.draws > 0
                      ? `${careerStats.drawRatePct.toFixed(1)}% draw (${careerStats.draws})`
                      : `${careerStats.wins} won · ${careerStats.losses} lost`}
                  </span>
                </div>

                <div className="career-stat-cell" id="career-stat-captures">
                  <span className="career-stat-label">Total Captures</span>
                  <strong className="career-stat-value">{careerStats.totalCaptures}</strong>
                  <span className="career-stat-sub">
                    {careerStats.playerCaptures} yours · {careerStats.opponentCaptures} opp
                  </span>
                </div>

                <div className="career-stat-cell" id="career-stat-longest">
                  <span className="career-stat-label">Longest Game</span>
                  <strong className="career-stat-value">
                    {formatDurationClock(careerStats.longestGameSeconds)}
                  </strong>
                  <span className="career-stat-sub">
                    {careerStats.longestGameMoves > 0
                      ? `Peak ${careerStats.longestGameMoves} plies`
                      : 'No completed matches'}
                  </span>
                </div>

                <div className="career-stat-cell" id="career-stat-playtime">
                  <span className="career-stat-label">Play Time &amp; Streak</span>
                  <strong className="career-stat-value">
                    {formatDurationClock(careerStats.totalDurationSeconds)}
                  </strong>
                  <span className="career-stat-sub">
                    Streak {careerStats.currentWinStreak}W · Best {careerStats.bestWinStreak}W
                  </span>
                </div>
              </div>
            </section>

            {moveRows.length > 0 && (
              <div className="archive-live-moves-section">
                <div className="archive-list-heading">
                  <span>Current Match Moves ({snapshot?.moves.length ?? 0})</span>
                  <button
                    type="button"
                    className="move-history-copy-btn"
                    onClick={() => handleCopyText('pgn', snapshot?.pgn || '')}
                  >
                    {copiedFeedback === 'pgn' ? 'Copied PGN' : 'Copy PGN'}
                  </button>
                </div>
                <div className="move-history-list archive-moves-list" id="move-history-list" role="log">
                  {moveRows.map((row) => (
                    <div key={row.num} className="move-history-row">
                      <span className="move-num">{row.num}.</span>
                      {renderMoveHistoryButton(row.white)}
                      {renderMoveHistoryButton(row.black)}
                    </div>
                  ))}
                </div>
                <div className="move-replay-controls">
                  <button
                    type="button"
                    className="replay-step-btn"
                    onClick={() => {
                      setActiveModal('none');
                      controllerRef.current?.enterReplayAtPly(0);
                    }}
                  >
                    |&lt; Start
                  </button>
                  <button
                    type="button"
                    className="replay-step-btn"
                    onClick={() => controllerRef.current?.stepReplay(-1)}
                  >
                    &lt; Prev
                  </button>
                  <button
                    type="button"
                    className="replay-step-btn"
                    onClick={() => controllerRef.current?.stepReplay(1)}
                  >
                    Next &gt;
                  </button>
                  <button
                    type="button"
                    className={`replay-step-btn ${snapshot?.isReplayMode ? 'active' : ''}`}
                    onClick={() => controllerRef.current?.exitReplayToLive()}
                  >
                    Live
                  </button>
                </div>
              </div>
            )}

            <div className="archive-list-heading">
              <span>Match Log ({completedGames.length})</span>
            </div>

            {completedGames.length === 0 ? (
              <p className="modal-empty">
                No completed games in the match log yet. Finish or resign a match to archive its replay here.
              </p>
            ) : (
              <div className="history-archive-list">
                {completedGames.map((rec) => {
                  const caps = countRecordCaptures(rec);
                  const outcome = resolveRecordOutcome(rec);
                  const outcomeLabel =
                    rec.playMode === 'local'
                      ? rec.result === '1-0'
                        ? 'White Won'
                        : rec.result === '0-1'
                        ? 'Black Won'
                        : 'Draw'
                      : outcome === 'win'
                      ? 'Victory'
                      : outcome === 'loss'
                      ? 'Defeat'
                      : 'Draw';
                  return (
                    <div key={rec.id} className="history-archive-item">
                      <div className="history-archive-meta">
                        <strong>
                          {outcomeLabel} · {rec.result} — {rec.termination}
                        </strong>
                        <span className="history-archive-submeta">
                          {new Date(rec.dateIso).toLocaleDateString()} · {rec.moveCount} plies ·{' '}
                          {caps.totalCaptures} {caps.totalCaptures === 1 ? 'capture' : 'captures'} ·{' '}
                          {formatDurationClock(rec.durationSeconds ?? 0)} ·{' '}
                          {rec.playMode === 'ai' ? `vs AI (${rec.difficulty})` : 'Local 2P'}
                        </span>
                      </div>
                      <div className="history-archive-btns">
                        <button
                          type="button"
                          className="hud-btn primary"
                          onClick={() => {
                            setActiveModal('none');
                            setChessMounted(true);
                            setScreen('game');
                            controllerRef.current?.loadCompletedGameReplay(rec);
                          }}
                        >
                          Replay
                        </button>
                        <button
                          type="button"
                          className="hud-btn"
                          onClick={() => handleCopyText('pgn', rec.pgn)}
                        >
                          PGN
                        </button>
                        <button
                          type="button"
                          className="hud-btn"
                          onClick={() => setCompletedGames(deleteGameHistoryRecord(rec.id))}
                          aria-label="Delete game record"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(completedGames.length > 0 || careerStats.totalGames > 0) && (
              <div className="modal-footer-actions">
                {careerStats.totalGames > 0 && (
                  <button
                    type="button"
                    id="btn-reset-career-stats"
                    className="sanctum-secondary-btn"
                    onClick={() => setCareerStats(clearCareerStats())}
                  >
                    Reset Career Stats
                  </button>
                )}
                {completedGames.length > 0 && (
                  <button
                    type="button"
                    id="btn-clear-archive-history"
                    className="sanctum-secondary-btn"
                    onClick={() => {
                      clearGameHistory();
                      setCompletedGames([]);
                    }}
                  >
                    Clear All History
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FEN / PGN IMPORT & EXPORT MODAL */}
      {activeModal === 'fenpgn' && (
        <div className="modal-backdrop open" role="dialog" aria-modal="true" aria-label="FEN and PGN Import/Export">
          <div className="sanctum-modal">
            <div className="sanctum-modal-header">
              <h3>FEN / PGN Position Tools</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal('none')}
                aria-label="Close FEN/PGN tools"
              >
                ✕
              </button>
            </div>

            <div className="setup-field">
              <label className="setup-label">Current FEN</label>
              <div className="copy-line">
                <input type="text" readOnly value={snapshot?.fen || ''} className="sanctum-input" />
                <button
                  type="button"
                  className="hud-btn"
                  onClick={() => handleCopyText('fen', snapshot?.fen || '')}
                >
                  {copiedFeedback === 'fen' ? 'Copied' : 'Copy FEN'}
                </button>
              </div>
            </div>

            <div className="setup-field">
              <label className="setup-label">Paste FEN or PGN to Load</label>
              <textarea
                rows={3}
                className="sanctum-textarea"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste a FEN string or PGN notation (e.g. 1. e4 e5 2. Nf3 Nc6)..."
              />
              {importError && <div className="import-error">{importError}</div>}
            </div>

            <div className="setup-field d1-export-box">
              <label className="setup-label">InnerAnimalMedia D1 SQLite Storage (4-Table Schema)</label>
              <div className="d1-export-meta">
                <span>Tables: <code>game_rooms</code>, <code>games</code>, <code>game_moves</code>, <code>game_credits</code></span>
                <span>Piece Set: <code>{activeArenaId === 'robotics' ? 'robotics_eva_v1' : 'cathedral_stone_v1'}</code></span>
              </div>
              <div className="d1-export-actions">
                <button
                  type="button"
                  className="hud-btn"
                  id="btn-copy-d1-schema"
                  onClick={() => handleCopyText('d1schema', D1_CHESS_SCHEMA_SQL)}
                >
                  {copiedFeedback === 'd1schema' ? 'Copied schema.sql' : 'Copy D1 schema.sql'}
                </button>
                <button
                  type="button"
                  className="hud-btn"
                  id="btn-copy-d1-match"
                  onClick={() => {
                    if (!snapshot) return;
                    const sql = buildD1UpsertSql(toD1GameBundle(snapshot));
                    handleCopyText('d1sql', sql);
                  }}
                >
                  {copiedFeedback === 'd1sql' ? 'Copied Match SQL' : 'Copy Match D1 SQL'}
                </button>
              </div>
            </div>

            <div className="modal-footer-actions">
              <button
                type="button"
                className="sanctum-secondary-btn"
                onClick={() => handleCopyText('pgn', snapshot?.pgn || '')}
              >
                {copiedFeedback === 'pgn' ? 'Copied PGN' : 'Copy Current PGN'}
              </button>
              <button
                type="button"
                className="sanctum-primary-btn"
                onClick={handleImportPosition}
              >
                Load Position
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
