import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Crosshair,
  Eye,
  EyeOff,
  Moon,
  RotateCcw,
  Shield,
  Skull,
  Sun,
  Trophy,
  UserCheck,
  Wifi,
  Cpu,
} from 'lucide-react';
import { buildDefaultRoleComposition, ROLE_INFO } from '../../games/werewolf/constants';
import { P2PConnectionStatus, WerewolfP2PManager } from '../../games/werewolf/p2pSync';
import {
  ConnectionMode,
  PlayerAction,
  RoomSettings,
  WerewolfGameState,
} from '../../games/werewolf/types';
import {
  applyPlayerAction,
  createInitialWerewolfState,
  enterNightPhase,
  generateRoomCode,
  resolveDayVoting,
  resolveHunterRevenge,
  resolveNightPhase,
  runBotActionsForCurrentPhase,
  startMatch,
} from '../../games/werewolf/werewolfEngine';
import { WerewolfLobby } from './werewolf/WerewolfLobby';
import { WerewolfQuickChat } from './werewolf/WerewolfQuickChat';

function createPlayerId(): string {
  return 'p' + Math.random().toString(36).slice(2, 8);
}

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function WerewolfGame() {
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('p2p');
  const [playerNameInput, setPlayerNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const [myPlayerId, setMyPlayerId] = useState<string>(() => createPlayerId());
  const [viewingPlayerId, setViewingPlayerId] = useState<string>('');
  const [gameState, setGameState] = useState<WerewolfGameState | null>(null);

  const [p2pStatus, setP2pStatus] = useState<P2PConnectionStatus>('idle');
  const [p2pInfo, setP2pInfo] = useState<string>('');

  // State UI lokal per layar
  const [isHoldingReveal, setIsHoldingReveal] = useState(false);
  const [toggleRevealLock, setToggleRevealLock] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  const p2pRef = useRef<WerewolfP2PManager | null>(null);
  const latestStateRef = useRef<WerewolfGameState | null>(null);
  latestStateRef.current = gameState;

  const activeViewerId =
    connectionMode === 'local' && viewingPlayerId ? viewingPlayerId : myPlayerId;
  const isAuthoritativeHost = Boolean(
    gameState && gameState.hostId === myPlayerId
  );

  // ============================================================================
  // SINKRONISASI STATE HOST -> PEERS
  // ============================================================================
  const commitHostState = useCallback((nextState: WerewolfGameState) => {
    setGameState(nextState);
    if (p2pRef.current) {
      p2pRef.current.broadcastState(nextState);
    }
  }, []);

  const dispatchAction = useCallback(
    (action: PlayerAction) => {
      const current = latestStateRef.current;
      if (!current) return;

      if (current.hostId === myPlayerId || connectionMode === 'local') {
        const next = applyPlayerAction(current, action);
        commitHostState(next);
      } else {
        p2pRef.current?.sendActionToHost(action);
      }
    },
    [myPlayerId, connectionMode, commitHostState]
  );

  // Bersihkan koneksi PeerJS saat komponen dilepas ("Kembali ke Beranda")
  useEffect(() => {
    return () => {
      p2pRef.current?.destroy();
      p2pRef.current = null;
    };
  }, []);

  // Reconnect otomatis saat terjadi Random Host Failover di mode P2P
  useEffect(() => {
    if (!gameState || connectionMode !== 'p2p' || !p2pRef.current) return;
    const hostPlayer = gameState.players.find((p) => p.id === gameState.hostId);
    if (!hostPlayer) return;

    const isSelfNewHost = gameState.hostId === myPlayerId;
    const allPeerIds = gameState.players.map((p) => p.peerId).filter(Boolean);
    p2pRef.current.ensureConnectedToHost(hostPlayer.peerId, isSelfNewHost, allPeerIds);
  }, [gameState?.hostId, connectionMode, myPlayerId, gameState?.players]);

  // Timer hitung mundur fase + auto-skip di perangkat Host aktif
  useEffect(() => {
    if (!gameState || !gameState.phaseEndsAt) {
      setSecondsLeft(0);
      return;
    }

    const updateTick = () => {
      const current = latestStateRef.current;
      if (!current || !current.phaseEndsAt) return;
      const remaining = Math.max(0, Math.ceil((current.phaseEndsAt - Date.now()) / 1000));
      setSecondsLeft(remaining);

      if (remaining <= 0 && (current.hostId === myPlayerId || connectionMode === 'local')) {
        if (current.phase === 'NIGHT') {
          commitHostState(resolveNightPhase(current));
        } else if (current.phase === 'DAY' && current.settings.dayVoteMode === 'timed') {
          commitHostState(resolveDayVoting(current));
        } else if (current.phase === 'HUNTER_REVENGE') {
          commitHostState(resolveHunterRevenge(current, 'SKIP'));
        }
      }
    };

    updateTick();
    const id = window.setInterval(updateTick, 500);
    return () => window.clearInterval(id);
  }, [
    gameState?.phase,
    gameState?.phaseEndsAt,
    gameState?.round,
    myPlayerId,
    connectionMode,
    commitHostState,
  ]);

  // Jalankan aksi pemain simulasi (bot) otomatis saat ada bot di ruangan
  useEffect(() => {
    if (!gameState) return;
    const hasBots = gameState.players.some((p) => p.isBot);
    if (!hasBots) return;
    if (gameState.hostId !== myPlayerId && connectionMode !== 'local') return;
    if (
      gameState.phase !== 'NIGHT' &&
      gameState.phase !== 'DAY' &&
      gameState.phase !== 'HUNTER_REVENGE'
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      const current = latestStateRef.current;
      if (!current) return;
      const updated = runBotActionsForCurrentPhase(current);
      if (updated !== current) {
        commitHostState(updated);
      }
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [
    gameState?.phase,
    gameState?.round,
    gameState?.pendingHunterId,
    myPlayerId,
    connectionMode,
    commitHostState,
  ]);

  // Reset state reveal rahasia saat fase berganti
  useEffect(() => {
    setIsHoldingReveal(false);
    setToggleRevealLock(false);
  }, [gameState?.phase, activeViewerId]);

  // ============================================================================
  // HANDLER MASUK / BUAT ROOM
  // ============================================================================
  const initP2PManager = () => {
    const manager = new WerewolfP2PManager({
      onStatusChange: (status, info) => {
        setP2pStatus(status);
        if (info) setP2pInfo(info);
      },
      onStateReceived: (incomingState) => {
        setGameState((prev) => {
          if (prev && incomingState.stateVersion < prev.stateVersion) {
            return prev;
          }
          return incomingState;
        });
      },
      onActionReceived: (action) => {
        const current = latestStateRef.current;
        if (!current) return;
        const next = applyPlayerAction(current, action);
        if (next !== current) {
          commitHostState(next);
        }
      },
    });
    p2pRef.current = manager;
    return manager;
  };

  const handleCreateRoom = async (mode: ConnectionMode) => {
    const cleanName = playerNameInput.trim() || 'Host';
    const roomCode = generateRoomCode();
    const hostId = createPlayerId();

    setEntryError(null);
    setConnectionMode(mode);
    setMyPlayerId(hostId);
    setViewingPlayerId(hostId);

    if (mode === 'local') {
      p2pRef.current?.destroy();
      p2pRef.current = null;
      const initial = createInitialWerewolfState(roomCode, {
        id: hostId,
        peerId: 'local-' + hostId,
        name: cleanName,
      });
      setGameState(initial);
      return;
    }

    setIsConnecting(true);
    try {
      const manager = initP2PManager();
      const peerId = await manager.startAsHost(roomCode);
      const initial = createInitialWerewolfState(roomCode, {
        id: hostId,
        peerId,
        name: cleanName,
      });
      setGameState(initial);
    } catch {
      setEntryError(
        'Gagal membuka room P2P. Periksa koneksi internet atau gunakan Mode Simulasi Lokal.'
      );
      p2pRef.current?.destroy();
      p2pRef.current = null;
    } finally {
      setIsConnecting(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = playerNameInput.trim() || 'Pemain';
    const cleanCode = joinCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setEntryError('Masukkan kode room terlebih dahulu.');
      return;
    }

    const playerId = createPlayerId();
    setEntryError(null);
    setConnectionMode('p2p');
    setMyPlayerId(playerId);
    setViewingPlayerId(playerId);
    setIsConnecting(true);

    try {
      const manager = initP2PManager();
      await manager.joinRoom(cleanCode, playerId, cleanName);
    } catch (err) {
      setEntryError(
        err instanceof Error ? err.message : 'Tidak dapat terhubung ke room tersebut.'
      );
      p2pRef.current?.destroy();
      p2pRef.current = null;
    } finally {
      setIsConnecting(false);
    }
  };

  const handleLeaveRoom = () => {
    if (gameState && gameState.phase === 'LOBBY' && !isAuthoritativeHost) {
      dispatchAction({ type: 'LEAVE_ROOM', playerId: myPlayerId });
    }
    p2pRef.current?.destroy();
    p2pRef.current = null;
    setGameState(null);
    setP2pStatus('idle');
    setP2pInfo('');
  };

  // ============================================================================
  // HANDLER LOBBY
  // ============================================================================
  const handleUpdateSettings = (settings: RoomSettings) => {
    if (!gameState || !isAuthoritativeHost) return;
    commitHostState({
      ...gameState,
      stateVersion: gameState.stateVersion + 1,
      settings,
    });
  };

  const handleAddBotPlayer = () => {
    if (!gameState || !isAuthoritativeHost || gameState.phase !== 'LOBBY') return;
    const nextIndex = gameState.players.length + 1;
    const botId = createPlayerId();
    const nextPlayers = [
      ...gameState.players,
      {
        id: botId,
        peerId: '',
        name: `Pemain ${nextIndex}`,
        role: null,
        alive: true,
        ready: false,
        isBot: true,
        eliminatedBy: null,
      },
    ];
    commitHostState({
      ...gameState,
      stateVersion: gameState.stateVersion + 1,
      players: nextPlayers,
      settings: {
        ...gameState.settings,
        roleComposition: buildDefaultRoleComposition(nextPlayers.length),
      },
    });
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!gameState || !isAuthoritativeHost) return;
    const next = applyPlayerAction(gameState, { type: 'LEAVE_ROOM', playerId });
    commitHostState(next);
  };

  const handleStartMatch = () => {
    if (!gameState || !isAuthoritativeHost) return;
    commitHostState(startMatch(gameState));
  };

  const handleBackToLobby = () => {
    if (!gameState || !isAuthoritativeHost) return;
    const resetPlayers = gameState.players.map((p) => ({
      ...p,
      role: null,
      alive: true,
      ready: false,
      eliminatedBy: null,
    }));
    commitHostState({
      ...gameState,
      stateVersion: gameState.stateVersion + 1,
      phase: 'LOBBY',
      round: 0,
      phaseEndsAt: null,
      players: resetPlayers,
      nightActions: { werewolfVotes: {}, guardianTargets: {}, seerTargets: {} },
      seerHistory: {},
      dayVotes: {},
      announcement: '',
      pendingHunterId: null,
      hunterNextPhase: null,
      werewolfChat: [],
      dayChat: [],
      winner: null,
      winReason: null,
    });
  };

  // ============================================================================
  // RENDER ENTRY SCREEN (BUAT / GABUNG ROOM)
  // ============================================================================
  if (!gameState) {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 sm:p-6">
          <label className="block text-xs font-medium text-[#57534e] dark:text-[#a8a29e] mb-2">
            Nama Pemain Anda
          </label>
          <input
            type="text"
            value={playerNameInput}
            onChange={(e) => setPlayerNameInput(e.target.value)}
            placeholder="Ketik nama panggilan..."
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-sm text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] dark:focus:ring-[#60a5fa]"
          />
          {entryError && (
            <p className="mt-2.5 text-xs text-red-600 dark:text-red-400">{entryError}</p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Buat Room */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                Buat Room Baru
              </h2>
              <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-1.5 leading-relaxed">
                Main langsung antar HP lewat PeerJS WebRTC tanpa database, atau uji coba lokal dari satu perangkat.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isConnecting}
                onClick={() => handleCreateRoom('p2p')}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Wifi className="w-4 h-4" />
                <span>{isConnecting ? 'Menghubungkan...' : 'Buat Room Online (P2P)'}</span>
              </button>

              <button
                type="button"
                disabled={isConnecting}
                onClick={() => handleCreateRoom('local')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Cpu className="w-4 h-4" />
                <span>Mode Simulasi Lokal</span>
              </button>
            </div>
          </div>

          {/* Gabung Room */}
          <form
            onSubmit={handleJoinRoom}
            className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div>
              <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                Gabung Room
              </h2>
              <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-1.5 leading-relaxed">
                Masukkan kode room yang dibagikan teman Anda untuk bergabung lewat Peer-to-Peer.
              </p>

              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="KODE ROOM (CONTOH: AB12C)"
                maxLength={8}
                aria-label="Kode Room"
                className="mt-4 w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] font-mono text-sm tracking-widest uppercase text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] placeholder:tracking-normal placeholder:font-sans placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] dark:focus:ring-[#60a5fa]"
              />
            </div>

            <button
              type="submit"
              disabled={isConnecting || !joinCodeInput.trim()}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c] text-sm font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity"
            >
              {isConnecting ? 'Menghubungi Room...' : 'Gabung ke Room'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ============================================================================
  // LOBBY
  // ============================================================================
  if (gameState.phase === 'LOBBY') {
    return (
      <WerewolfLobby
        state={gameState}
        myPlayerId={myPlayerId}
        connectionMode={connectionMode}
        p2pStatus={p2pStatus}
        p2pInfo={p2pInfo}
        onUpdateSettings={handleUpdateSettings}
        onAddBotPlayer={handleAddBotPlayer}
        onRemovePlayer={handleRemovePlayer}
        onStartMatch={handleStartMatch}
        onLeaveLobby={handleLeaveRoom}
      />
    );
  }

  const viewer =
    gameState.players.find((p) => p.id === activeViewerId) || gameState.players[0];
  const viewerRoleMeta = viewer?.role ? ROLE_INFO[viewer.role] : null;
  const alivePlayers = gameState.players.filter((p) => p.alive);
  const currentHostPlayer = gameState.players.find((p) => p.id === gameState.hostId);
  const isRoleVisible = isHoldingReveal || toggleRevealLock;

  return (
    <div className="space-y-5">
      {/* Bar Simulasi Perspektif (Hanya tampil pada Mode Simulasi Lokal) */}
      {connectionMode === 'local' && gameState.phase !== 'GAME_OVER' && (
        <div className="rounded-xl border border-[#1d4ed8]/30 dark:border-[#60a5fa]/30 bg-[#eff6ff] dark:bg-[#1e3a8a]/20 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
              Sudut Pandang Simulasi (Pilih HP Pemain):
            </span>
            <span className="text-xs text-[#57534e] dark:text-[#a8a29e]">
              Host aktif: <strong>{currentHostPlayer?.name}</strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {gameState.players.map((p) => {
              const active = p.id === viewer.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setViewingPlayerId(p.id)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#1d4ed8] dark:bg-[#3b82f6] text-white'
                      : 'border border-[#d6d3cd] dark:border-[#2a2a26] bg-white dark:bg-[#161614] text-[#141413] dark:text-[#f4f3ee]'
                  } ${!p.alive ? 'opacity-50 line-through' : ''}`}
                >
                  {p.name}
                  {p.role ? ` (${ROLE_INFO[p.role].name})` : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bar Status Fase & Timer */}
      <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#141413] dark:text-[#f4f3ee]">
          {gameState.phase === 'NIGHT' ? (
            <Moon className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
          ) : gameState.phase === 'DAY' ? (
            <Sun className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
          ) : gameState.phase === 'HUNTER_REVENGE' ? (
            <Crosshair className="w-4 h-4 text-red-600 dark:text-red-400" />
          ) : (
            <UserCheck className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
          )}

          <span>
            {gameState.phase === 'ROLE_REVEAL' && 'Pembagian Peran Rahasia'}
            {gameState.phase === 'NIGHT' && `Malam ke-${gameState.round}`}
            {gameState.phase === 'HUNTER_REVENGE' && 'Balasan Hunter'}
            {gameState.phase === 'DAY' && `Siang ke-${gameState.round} · Diskusi & Voting`}
            {gameState.phase === 'GAME_OVER' && 'Permainan Selesai'}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#57534e] dark:text-[#a8a29e] tabular-nums">
          <span>
            Host: <strong className="text-[#141413] dark:text-[#f4f3ee]">{currentHostPlayer?.name}</strong>
          </span>

          {gameState.phaseEndsAt !== null && (
            <span className="inline-flex items-center gap-1 font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatSeconds(secondsLeft)}</span>
            </span>
          )}
        </div>
      </div>

      {/* ====================================================================
          FASE 1: SECRET ROLE REVEAL (TAP & HOLD / TOGGLE)
         ==================================================================== */}
      {gameState.phase === 'ROLE_REVEAL' && viewerRoleMeta && (
        <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 sm:p-8 text-center space-y-6">
          <div>
            <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
              Kartu Peran untuk {viewer.name}
            </p>
            <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee] mt-1">
              Pastikan tidak ada teman yang mengintip layar Anda
            </h2>
          </div>

          <div className="max-w-md mx-auto rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] p-6 min-h-[190px] flex flex-col items-center justify-center">
            {isRoleVisible ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
                  Tim {viewerRoleMeta.team}
                </p>
                <p className="font-serif font-bold text-3xl sm:text-4xl text-[#141413] dark:text-[#f4f3ee]">
                  {viewerRoleMeta.name}
                </p>
                <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
                  {viewerRoleMeta.abilityHint}
                </p>
                {viewer.role === 'werewolf' && (
                  <p className="pt-2 text-xs font-medium text-[#141413] dark:text-[#f4f3ee]">
                    Rekan Werewolf:{' '}
                    {gameState.players
                      .filter((p) => p.role === 'werewolf' && p.id !== viewer.id)
                      .map((p) => p.name)
                      .join(', ') || 'Hanya Anda sendiri'}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-[#78716c] dark:text-[#a8a29e]">
                <EyeOff className="w-8 h-8 mx-auto opacity-75" />
                <p className="text-sm font-medium">Peran masih tersembunyi</p>
              </div>
            )}
          </div>

          <div className="max-w-md mx-auto space-y-2.5">
            <button
              type="button"
              onPointerDown={() => setIsHoldingReveal(true)}
              onPointerUp={() => setIsHoldingReveal(false)}
              onPointerLeave={() => setIsHoldingReveal(false)}
              onPointerCancel={() => setIsHoldingReveal(false)}
              className="w-full min-h-[52px] px-5 py-3 rounded-xl border border-[#141413] dark:border-[#f4f3ee] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee] font-semibold text-sm select-none touch-none inline-flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" />
              <span>Tahan untuk Lihat Peran</span>
            </button>

            <button
              type="button"
              onClick={() => setToggleRevealLock((prev) => !prev)}
              className="w-full min-h-[40px] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]"
            >
              {toggleRevealLock ? 'Sembunyikan Kembali' : 'Atau Ketuk untuk Buka/Tutup'}
            </button>

            <button
              type="button"
              disabled={viewer.ready}
              onClick={() => dispatchAction({ type: 'MARK_READY', playerId: viewer.id })}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>
                {viewer.ready
                  ? `Menunggu Pemain Lain (${gameState.players.filter((p) => p.ready).length}/${gameState.players.length})`
                  : 'Saya Sudah Hafal Peran & Siap'}
              </span>
            </button>

            {isAuthoritativeHost && connectionMode === 'local' && (
              <button
                type="button"
                onClick={() => commitHostState(enterNightPhase(gameState, 1))}
                className="w-full min-h-[40px] text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa] hover:underline"
              >
                Paksa Masuk Malam Pertama (Simulasi)
              </button>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          FASE 2: FASE MALAM (AKSI SERENTAK)
         ==================================================================== */}
      {gameState.phase === 'NIGHT' && (
        <div className="space-y-5">
          {!viewer.alive ? (
            <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 text-center space-y-2">
              <Skull className="w-7 h-7 mx-auto text-[#78716c]" />
              <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                Anda Telah Tereliminasi
              </h2>
              <p className="text-sm text-[#57534e] dark:text-[#a8a29e]">
                Menunggu pemain yang masih hidup menyelesaikan aksi malam.
              </p>
            </div>
          ) : viewer.role === 'werewolf' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Target Eliminasi Werewolf + No-Kill */}
              <div className="lg:col-span-6 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-4">
                <div>
                  <p className="text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
                    Aksi Werewolf (Serentak)
                  </p>
                  <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee] mt-1">
                    Pilih Target Eliminasi
                  </h2>
                  <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-1">
                    Jika vote sesama Werewolf seri, tidak ada korban malam ini (Tie-Skip).
                  </p>
                </div>

                <div className="space-y-2">
                  {alivePlayers
                    .filter((p) => p.role !== 'werewolf')
                    .map((target) => {
                      const myVote = gameState.nightActions.werewolfVotes[viewer.id];
                      const selected = myVote === target.id;
                      const voteCount = Object.values(
                        gameState.nightActions.werewolfVotes
                      ).filter((v) => v === target.id).length;

                      return (
                        <button
                          key={target.id}
                          type="button"
                          onClick={() =>
                            dispatchAction({
                              type: 'NIGHT_WEREWOLF_VOTE',
                              playerId: viewer.id,
                              targetId: target.id,
                            })
                          }
                          className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                            selected
                              ? 'border-[#1d4ed8] bg-[#eff6ff] dark:border-[#60a5fa] dark:bg-[#1e3a8a]/25 text-[#141413] dark:text-[#f4f3ee] font-semibold'
                              : 'border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee]'
                          }`}
                        >
                          <span className="text-sm">{target.name}</span>
                          {voteCount > 0 && (
                            <span className="text-xs text-[#1d4ed8] dark:text-[#60a5fa] tabular-nums">
                              {voteCount} suara
                            </span>
                          )}
                        </button>
                      );
                    })}

                  {/* Opsi No-Kill Sadar */}
                  <button
                    type="button"
                    onClick={() =>
                      dispatchAction({
                        type: 'NIGHT_WEREWOLF_VOTE',
                        playerId: viewer.id,
                        targetId: 'NO_KILL',
                      })
                    }
                    className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      gameState.nightActions.werewolfVotes[viewer.id] === 'NO_KILL'
                        ? 'border-[#1d4ed8] bg-[#eff6ff] dark:border-[#60a5fa] dark:bg-[#1e3a8a]/25 font-semibold text-[#141413] dark:text-[#f4f3ee]'
                        : 'border-dashed border-[#d6d3cd] dark:border-[#3f3f46] text-[#57534e] dark:text-[#a8a29e]'
                    }`}
                  >
                    <span className="text-sm">No-Kill (Tahan Serangan Malam Ini)</span>
                    {Object.values(gameState.nightActions.werewolfVotes).filter(
                      (v) => v === 'NO_KILL'
                    ).length > 0 && (
                      <span className="text-xs text-[#1d4ed8] dark:text-[#60a5fa] tabular-nums">
                        {
                          Object.values(gameState.nightActions.werewolfVotes).filter(
                            (v) => v === 'NO_KILL'
                          ).length
                        }{' '}
                        suara
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Chat Koordinasi Khusus Werewolf */}
              <div className="lg:col-span-6">
                <WerewolfQuickChat
                  title="Ruang Koordinasi Werewolf"
                  messages={gameState.werewolfChat}
                  allowedCategories={['werewolf', 'refusal']}
                  defaultCategory="werewolf"
                  onSendMessage={(text, isPreset) =>
                    dispatchAction({
                      type: 'WEREWOLF_CHAT_SEND',
                      playerId: viewer.id,
                      text,
                      isPreset,
                    })
                  }
                />
              </div>
            </div>
          ) : viewer.role === 'guardian' ? (
            <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-4 max-w-xl mx-auto">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
                <Shield className="w-4 h-4" />
                <span>Aksi Guardian (Serentak)</span>
              </div>
              <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee]">
                Pilih Pemain untuk Dilindungi
              </h2>

              <div className="space-y-2">
                {alivePlayers.map((target) => {
                  const selected =
                    gameState.nightActions.guardianTargets[viewer.id] === target.id;
                  return (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() =>
                        dispatchAction({
                          type: 'NIGHT_GUARDIAN_PROTECT',
                          playerId: viewer.id,
                          targetId: target.id,
                        })
                      }
                      className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between transition-colors ${
                        selected
                          ? 'border-[#1d4ed8] bg-[#eff6ff] dark:border-[#60a5fa] dark:bg-[#1e3a8a]/25 font-semibold text-[#141413] dark:text-[#f4f3ee]'
                          : 'border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee]'
                      }`}
                    >
                      <span className="text-sm">
                        {target.name} {target.id === viewer.id ? '(Diri Sendiri)' : ''}
                      </span>
                      {selected && <Check className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : viewer.role === 'seer' ? (
            <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-5 max-w-xl mx-auto">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
                  <Eye className="w-4 h-4" />
                  <span>Aksi Seer (Serentak)</span>
                </div>
                <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee] mt-1">
                  Terawang Identitas Pemain
                </h2>
              </div>

              {gameState.nightActions.seerTargets[viewer.id] ? (
                <p className="text-sm text-[#57534e] dark:text-[#a8a29e]">
                  Anda sudah menerawang malam ini. Menunggu pemain peran lain selesai.
                </p>
              ) : (
                <div className="space-y-2">
                  {alivePlayers
                    .filter((p) => p.id !== viewer.id)
                    .map((target) => (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() =>
                          dispatchAction({
                            type: 'NIGHT_SEER_INSPECT',
                            playerId: viewer.id,
                            targetId: target.id,
                          })
                        }
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] hover:border-[#1d4ed8] dark:hover:border-[#60a5fa] text-left text-sm text-[#141413] dark:text-[#f4f3ee] transition-colors"
                      >
                        Terawang {target.name}
                      </button>
                    ))}
                </div>
              )}

              {(gameState.seerHistory[viewer.id]?.length || 0) > 0 && (
                <div className="pt-4 border-t border-[#f3f1ec] dark:border-[#2a2a26] space-y-2">
                  <p className="text-xs font-semibold text-[#78716c] dark:text-[#a8a29e]">
                    Catatan Penerawangan Anda:
                  </p>
                  {gameState.seerHistory[viewer.id].map((entry, idx) => (
                    <div
                      key={idx}
                      className="px-3.5 py-2.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs flex items-center justify-between gap-2"
                    >
                      <span>
                        Malam {entry.round}: <strong>{entry.targetName}</strong>
                      </span>
                      <span
                        className={
                          entry.isWerewolf
                            ? 'font-bold text-red-600 dark:text-red-400'
                            : 'font-semibold text-[#1d4ed8] dark:text-[#60a5fa]'
                        }
                      >
                        {entry.isWerewolf ? 'WEREWOLF' : 'BUKAN WEREWOLF'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Villager & Hunter: Menunggu Aksi Malam */
            <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 text-center max-w-xl mx-auto space-y-2">
              <Moon className="w-7 h-7 mx-auto text-[#1d4ed8] dark:text-[#60a5fa]" />
              <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                Malam Sedang Berlangsung
              </h2>
              <p className="text-sm text-[#57534e] dark:text-[#a8a29e]">
                Peran Anda ({viewerRoleMeta?.name}) tidak memiliki aksi malam aktif. Tunggu peran lain selesai sebelum fajar tiba.
              </p>
            </div>
          )}

          {isAuthoritativeHost && connectionMode === 'local' && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => commitHostState(resolveNightPhase(gameState))}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]"
              >
                Akhiri Fase Malam Sekarang (Simulasi)
              </button>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          FASE 3: HUNTER REVENGE
         ==================================================================== */}
      {gameState.phase === 'HUNTER_REVENGE' && (
        <div className="rounded-2xl border border-red-500/40 bg-white dark:bg-[#161614] p-5 sm:p-7 max-w-xl mx-auto space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              Fase Balas Dendam Hunter
            </p>
            <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee]">
              {gameState.players.find((p) => p.id === gameState.pendingHunterId)?.name}{' '}
              melepaskan tembakan terakhir!
            </h2>
            <p className="text-sm text-[#57534e] dark:text-[#a8a29e]">
              {gameState.announcement}
            </p>
          </div>

          {viewer.id === gameState.pendingHunterId ? (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#141413] dark:text-[#f4f3ee]">
                Pilih 1 pemain hidup untuk ikut tereliminasi:
              </p>
              {alivePlayers
                .filter((p) => p.id !== viewer.id)
                .map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() =>
                      dispatchAction({
                        type: 'HUNTER_REVENGE_SHOT',
                        playerId: viewer.id,
                        targetId: target.id,
                      })
                    }
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] hover:border-red-500 text-left text-sm font-medium text-[#141413] dark:text-[#f4f3ee] flex items-center justify-between"
                  >
                    <span>Tembak {target.name}</span>
                    <Crosshair className="w-4 h-4 text-red-600 dark:text-red-400" />
                  </button>
                ))}

              <button
                type="button"
                onClick={() =>
                  dispatchAction({
                    type: 'HUNTER_REVENGE_SHOT',
                    playerId: viewer.id,
                    targetId: 'SKIP',
                  })
                }
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-[#d6d3cd] dark:border-[#3f3f46] text-xs font-medium text-[#57534e] dark:text-[#a8a29e]"
              >
                Jangan Tembak Siapa Pun (Skip)
              </button>
            </div>
          ) : (
            <p className="text-sm text-[#57534e] dark:text-[#a8a29e]">
              Menunggu Hunter memilih target tembakan balasan...
            </p>
          )}
        </div>
      )}

      {/* ====================================================================
          FASE 4: FASE SIANG & VOTING
         ==================================================================== */}
      {gameState.phase === 'DAY' && (
        <div className="space-y-5">
          {/* Ringkasan Hasil Malam */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5">
            <p className="text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa] mb-1">
              Ringkasan Fajar
            </p>
            <p className="font-serif font-bold text-lg sm:text-xl text-[#141413] dark:text-[#f4f3ee]">
              {gameState.announcement}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Voting Eliminasi */}
            <div className="lg:col-span-6 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                    Voting Eliminasi
                  </h2>
                  <p className="text-xs text-[#78716c] dark:text-[#a8a29e] tabular-nums">
                    {Object.keys(gameState.dayVotes).length} / {alivePlayers.length} suara masuk ·{' '}
                    {gameState.settings.dayVoteMode === 'timed'
                      ? 'Timed'
                      : 'Untimed (Tanpa Batas Waktu)'}
                  </p>
                </div>
              </div>

              {!viewer.alive ? (
                <p className="text-sm text-[#57534e] dark:text-[#a8a29e]">
                  Anda sudah tereliminasi dan tidak dapat memberi suara.
                </p>
              ) : (
                <div className="space-y-2">
                  {alivePlayers.map((target) => {
                    const selected = gameState.dayVotes[viewer.id] === target.id;
                    const voteCount = Object.values(gameState.dayVotes).filter(
                      (v) => v === target.id
                    ).length;

                    return (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() =>
                          dispatchAction({
                            type: 'DAY_VOTE',
                            playerId: viewer.id,
                            targetId: target.id,
                          })
                        }
                        className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between transition-colors ${
                          selected
                            ? 'border-[#1d4ed8] bg-[#eff6ff] dark:border-[#60a5fa] dark:bg-[#1e3a8a]/25 font-semibold text-[#141413] dark:text-[#f4f3ee]'
                            : 'border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee]'
                        }`}
                      >
                        <span className="text-sm">
                          {target.name} {target.id === viewer.id ? '(Anda)' : ''}
                        </span>
                        <span className="text-xs text-[#78716c] dark:text-[#a8a29e] tabular-nums">
                          {voteCount} suara
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      dispatchAction({
                        type: 'DAY_VOTE',
                        playerId: viewer.id,
                        targetId: 'SKIP',
                      })
                    }
                    className={`w-full min-h-[44px] px-4 py-2 rounded-xl border text-left flex items-center justify-between text-xs font-medium ${
                      gameState.dayVotes[viewer.id] === 'SKIP'
                        ? 'border-[#1d4ed8] bg-[#eff6ff] dark:border-[#60a5fa] dark:bg-[#1e3a8a]/25 text-[#141413] dark:text-[#f4f3ee]'
                        : 'border-dashed border-[#d6d3cd] dark:border-[#3f3f46] text-[#57534e] dark:text-[#a8a29e]'
                    }`}
                  >
                    <span>Skip / Abstain</span>
                    <span className="tabular-nums">
                      {
                        Object.values(gameState.dayVotes).filter((v) => v === 'SKIP')
                          .length
                      }{' '}
                      suara
                    </span>
                  </button>
                </div>
              )}

              {isAuthoritativeHost &&
                (connectionMode === 'local' ||
                  gameState.settings.dayVoteMode === 'untimed') && (
                  <button
                    type="button"
                    onClick={() => commitHostState(resolveDayVoting(gameState))}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c] text-xs font-semibold hover:opacity-90"
                  >
                    Tutup Voting &amp; Hitung Hasil (Host)
                  </button>
                )}
            </div>

            {/* Quick-Chat Preset & Diskusi Siang */}
            <div className="lg:col-span-6">
              <WerewolfQuickChat
                title="Quick-Chat Preset & Diskusi"
                messages={gameState.dayChat}
                allowedCategories={[
                  'guardian',
                  'seer',
                  'hunter',
                  'villager',
                  'refusal',
                ]}
                defaultCategory={
                  viewer.role && viewer.role !== 'werewolf' ? viewer.role : 'villager'
                }
                disabled={!viewer.alive}
                onSendMessage={(text, isPreset) =>
                  dispatchAction({
                    type: 'DAY_QUICK_CHAT',
                    playerId: viewer.id,
                    text,
                    isPreset,
                  })
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          FASE 5: GAME OVER
         ==================================================================== */}
      {gameState.phase === 'GAME_OVER' && (
        <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <Trophy className="w-9 h-9 mx-auto text-[#1d4ed8] dark:text-[#60a5fa]" />
            <p className="text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
              Permainan Berakhir
            </p>
            <h2 className="font-serif font-bold text-3xl sm:text-4xl text-[#141413] dark:text-[#f4f3ee]">
              {gameState.winner === 'citizens' ? 'Warga Desa Menang!' : 'Werewolf Menang!'}
            </h2>
            <p className="text-sm text-[#57534e] dark:text-[#a8a29e] max-w-lg mx-auto">
              {gameState.winReason}
            </p>
          </div>

          <div className="divide-y divide-[#f3f1ec] dark:divide-[#2a2a26] border-t border-b border-[#f3f1ec] dark:border-[#2a2a26]">
            {gameState.players.map((p) => (
              <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-medium text-[#141413] dark:text-[#f4f3ee]">
                    {p.name}
                  </span>
                  <span className="ml-2 text-xs text-[#78716c] dark:text-[#a8a29e]">
                    {p.alive ? 'Hidup' : 'Tereliminasi'}
                  </span>
                </div>
                <span className="font-semibold text-xs text-[#1d4ed8] dark:text-[#60a5fa]">
                  {p.role ? ROLE_INFO[p.role].name : '-'}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {isAuthoritativeHost && (
              <button
                type="button"
                onClick={handleBackToLobby}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Main Lagi (Kembali ke Lobby)</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="min-h-[48px] px-5 py-3 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] text-sm font-medium text-[#57534e] dark:text-[#a8a29e]"
            >
              Keluar Room
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
