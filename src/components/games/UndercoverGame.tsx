import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  Eye,
  EyeOff,
  HelpCircle,
  MessageCircle,
  RotateCcw,
  Send,
  Trophy,
  Vote,
  Wifi,
} from 'lucide-react';
import {
  P2PConnectionStatus,
  UndercoverP2PManager,
} from '../../games/undercover/p2pSync';
import {
  ConnectionMode,
  UndercoverAction,
  UndercoverGameState,
  UndercoverSettings,
  WordPairEntry,
} from '../../games/undercover/types';
import {
  applyUndercoverAction,
  buildDefaultRoleComposition,
  continueToDiscussion,
  createInitialUndercoverState,
  enterVotingPhase,
  generateRoomCode,
  resolveVoting,
  ROLE_LABELS,
  runBotActionsForUndercoverPhase,
  sanitizeRoleComposition,
  startUndercoverRound,
} from '../../games/undercover/undercoverEngine';
import {
  FALLBACK_WORD_PAIRS,
  loadWordPairs,
} from '../../games/undercover/wordService';
import { UndercoverLobby } from './undercover/UndercoverLobby';

function createPlayerId(): string {
  return 'p' + Math.random().toString(36).slice(2, 8);
}

export function UndercoverGame() {
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('p2p');
  const [playerNameInput, setPlayerNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const [myPlayerId, setMyPlayerId] = useState<string>(() => createPlayerId());
  const [viewingPlayerId, setViewingPlayerId] = useState<string>('');
  const [gameState, setGameState] = useState<UndercoverGameState | null>(null);

  const [p2pStatus, setP2pStatus] = useState<P2PConnectionStatus>('idle');
  const [p2pInfo, setP2pInfo] = useState<string>('');

  // Sumber kata Google Sheets / cache / fallback
  const [wordPairs, setWordPairs] = useState<WordPairEntry[]>(FALLBACK_WORD_PAIRS);
  const [wordSource, setWordSource] = useState<'sheets' | 'cache' | 'fallback'>('fallback');
  const [isRefreshingWords, setIsRefreshingWords] = useState(false);

  // State UI lokal per perangkat
  const [isHoldingReveal, setIsHoldingReveal] = useState(false);
  const [toggleRevealLock, setToggleRevealLock] = useState(false);
  const [mrWhiteGuessInput, setMrWhiteGuessInput] = useState('');

  const p2pRef = useRef<UndercoverP2PManager | null>(null);
  const latestStateRef = useRef<UndercoverGameState | null>(null);
  latestStateRef.current = gameState;

  const activeViewerId =
    connectionMode === 'local' && viewingPlayerId ? viewingPlayerId : myPlayerId;
  const isAuthoritativeHost = Boolean(
    gameState && gameState.hostId === myPlayerId
  );

  // Muat daftar pasangan kata dari Google Sheets API / cache saat game dibuka
  const refreshWords = useCallback(async () => {
    setIsRefreshingWords(true);
    try {
      const result = await loadWordPairs();
      setWordPairs(result.words);
      setWordSource(result.source);
    } finally {
      setIsRefreshingWords(false);
    }
  }, []);

  useEffect(() => {
    refreshWords();
  }, [refreshWords]);

  // ============================================================================
  // SINKRONISASI STATE HOST -> PEERS
  // ============================================================================
  const commitHostState = useCallback((nextState: UndercoverGameState) => {
    setGameState(nextState);
    if (p2pRef.current) {
      p2pRef.current.broadcastState(nextState);
    }
  }, []);

  const dispatchAction = useCallback(
    (action: UndercoverAction) => {
      const current = latestStateRef.current;
      if (!current) return;

      if (current.hostId === myPlayerId || connectionMode === 'local') {
        const next = applyUndercoverAction(current, action);
        commitHostState(next);
      } else {
        p2pRef.current?.sendActionToHost(action);
      }
    },
    [myPlayerId, connectionMode, commitHostState]
  );

  // Bersihkan koneksi PeerJS saat keluar ("Kembali ke Beranda")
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

  // Jalankan aksi vote bot otomatis hanya di mode simulasi lokal
  useEffect(() => {
    if (!gameState || connectionMode !== 'local') return;
    const hasBots = gameState.players.some((p) => p.isBot);
    if (!hasBots || gameState.phase !== 'VOTING') return;

    const timer = window.setTimeout(() => {
      const current = latestStateRef.current;
      if (!current || current.phase !== 'VOTING') return;
      const updated = runBotActionsForUndercoverPhase(current);
      if (updated !== current) {
        commitHostState(updated);
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [gameState?.phase, gameState?.round, connectionMode, commitHostState]);

  // Sembunyikan ulang kata rahasia saat fase atau sudut pandang berubah
  useEffect(() => {
    setIsHoldingReveal(false);
    setToggleRevealLock(false);
  }, [gameState?.phase, gameState?.round, activeViewerId]);

  useEffect(() => {
    if (gameState?.phase !== 'MR_WHITE_GUESS') {
      setMrWhiteGuessInput('');
    }
  }, [gameState?.phase]);

  // ============================================================================
  // HANDLER BUAT / GABUNG ROOM
  // ============================================================================
  const initP2PManager = () => {
    const manager = new UndercoverP2PManager({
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
        const next = applyUndercoverAction(current, action);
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
      const initial = createInitialUndercoverState(roomCode, {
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
      const initial = createInitialUndercoverState(roomCode, {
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
  // HANDLER LOBBY & RONDE
  // ============================================================================
  const handleUpdateSettings = (settings: UndercoverSettings) => {
    if (!gameState || !isAuthoritativeHost) return;
    commitHostState({
      ...gameState,
      stateVersion: gameState.stateVersion + 1,
      settings: {
        ...settings,
        roleComposition: sanitizeRoleComposition(
          settings.roleComposition,
          gameState.players.length
        ),
      },
    });
  };

  const handleAddBotPlayer = () => {
    if (
      !gameState ||
      !isAuthoritativeHost ||
      gameState.phase !== 'LOBBY' ||
      connectionMode !== 'local'
    ) {
      return;
    }
    const nextIndex = gameState.players.length + 1;
    const botId = createPlayerId();
    const nextPlayers = [
      ...gameState.players,
      {
        id: botId,
        peerId: '',
        name: `Pemain ${nextIndex}`,
        role: null,
        word: null,
        alive: true,
        isBot: true,
        speakingOrder: nextIndex,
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
    const next = applyUndercoverAction(gameState, { type: 'LEAVE_ROOM', playerId });
    commitHostState(next);
  };

  const handleStartRound = () => {
    if (!gameState || !isAuthoritativeHost) return;
    const next = startUndercoverRound(gameState, wordPairs);
    if (next !== gameState) {
      commitHostState(next);
    }
  };

  const handleBackToLobby = () => {
    if (!gameState || !isAuthoritativeHost) return;
    const resetPlayers = gameState.players.map((p, idx) => ({
      ...p,
      role: null,
      word: null,
      alive: true,
      speakingOrder: idx + 1,
    }));
    commitHostState({
      ...gameState,
      stateVersion: gameState.stateVersion + 1,
      phase: 'LOBBY',
      settings: {
        ...gameState.settings,
        roleComposition: sanitizeRoleComposition(
          gameState.settings.roleComposition,
          resetPlayers.length
        ),
      },
      players: resetPlayers,
      activeWordPair: null,
      speakingOrderIds: [],
      votes: {},
      announcement: '',
      lastElimination: null,
      pendingMrWhiteId: null,
      winner: null,
      winReason: null,
    });
  };

  // ============================================================================
  // LAYAR MASUK (BUAT / GABUNG ROOM)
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
      <UndercoverLobby
        state={gameState}
        myPlayerId={myPlayerId}
        connectionMode={connectionMode}
        p2pStatus={p2pStatus}
        p2pInfo={p2pInfo}
        wordPairs={wordPairs}
        wordSource={wordSource}
        isRefreshingWords={isRefreshingWords}
        onRefreshWords={refreshWords}
        onUpdateSettings={handleUpdateSettings}
        onAddBotPlayer={handleAddBotPlayer}
        onRemovePlayer={handleRemovePlayer}
        onStartGame={handleStartRound}
        onLeaveLobby={handleLeaveRoom}
      />
    );
  }

  const viewer =
    gameState.players.find((p) => p.id === activeViewerId) || gameState.players[0];
  const alivePlayers = gameState.players.filter((p) => p.alive);
  const currentHostPlayer = gameState.players.find((p) => p.id === gameState.hostId);
  const isWordVisible = isHoldingReveal || toggleRevealLock;

  const orderedLivingPlayers = gameState.speakingOrderIds
    .map((id) => gameState.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.alive));

  const votedCount = alivePlayers.filter((p) => Boolean(gameState.votes[p.id])).length;

  return (
    <div className="space-y-5">
      {/* Bar Perspektif Simulasi (Hanya tampil pada Mode Simulasi Lokal) */}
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
                  {p.role ? ` (${ROLE_LABELS[p.role]})` : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bar Status Fase (Tanpa Timer) */}
      <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#141413] dark:text-[#f4f3ee]">
          {gameState.phase === 'VOTING' ? (
            <Vote className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
          ) : gameState.phase === 'MR_WHITE_GUESS' ? (
            <HelpCircle className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
          ) : gameState.phase === 'GAME_OVER' ? (
            <Trophy className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
          ) : (
            <MessageCircle className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
          )}

          <span>
            {gameState.phase === 'DISCUSSION' && `Ronde ${gameState.round} · Kata Rahasia & Diskusi`}
            {gameState.phase === 'VOTING' && `Ronde ${gameState.round} · Voting Eliminasi`}
            {gameState.phase === 'MR_WHITE_GUESS' && 'Kesempatan Tebak Mr. White'}
            {gameState.phase === 'ELIMINATION_RESULT' && 'Hasil Eliminasi'}
            {gameState.phase === 'GAME_OVER' && `Ronde ${gameState.round} · Selesai`}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#57534e] dark:text-[#a8a29e]">
          <span>
            Room: <strong className="font-mono text-[#141413] dark:text-[#f4f3ee]">{gameState.roomCode}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Host: <strong className="text-[#141413] dark:text-[#f4f3ee]">{currentHostPlayer?.name}</strong>
          </span>
        </div>
      </div>

      {/* ====================================================================
          FASE 1: KATA RAHASIA & DISKUSI (TAP & HOLD / TOGGLE, TANPA TIMER)
         ==================================================================== */}
      {gameState.phase === 'DISCUSSION' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Kartu Kata Rahasia */}
          <div className="lg:col-span-7 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 sm:p-8 text-center space-y-5">
            {gameState.announcement && (
              <div className="rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] px-4 py-3 text-xs sm:text-sm text-[#57534e] dark:text-[#a8a29e]">
                {gameState.announcement}
              </div>
            )}

            <div>
              <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
                Kata Rahasia untuk {viewer.name}
                {!viewer.alive && ' (Tereliminasi)'}
              </p>
              <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee] mt-1">
                {viewer.alive
                  ? 'Jaga agar tidak terintip teman di sebelah'
                  : 'Anda sudah tereliminasi dari ronde ini'}
              </h2>
            </div>

            {viewer.alive && (
              <>
                <div className="max-w-md mx-auto rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] p-6 min-h-[168px] flex flex-col items-center justify-center">
                  {isWordVisible ? (
                    viewer.role === 'mr_white' ? (
                      <p className="text-sm sm:text-base font-medium leading-relaxed text-[#141413] dark:text-[#f4f3ee]">
                        Tidak ada kata — Kamu adalah Mr. White. Dengarkan dan tebak kata Civilian.
                      </p>
                    ) : (
                      /* Civilian & Undercover: tampilkan KATA-nya saja tanpa label peran */
                      <p className="font-serif font-bold text-4xl sm:text-5xl text-[#141413] dark:text-[#f4f3ee] tracking-tight break-words">
                        {viewer.word}
                      </p>
                    )
                  ) : (
                    <div className="space-y-2 text-[#78716c] dark:text-[#a8a29e]">
                      <EyeOff className="w-8 h-8 mx-auto opacity-75" />
                      <p className="text-sm font-medium">Kata masih tersembunyi</p>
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
                    <span>Tahan untuk Lihat Kata</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setToggleRevealLock((prev) => !prev)}
                    className="w-full min-h-[40px] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]"
                  >
                    {toggleRevealLock ? 'Sembunyikan Kembali' : 'Atau Ketuk untuk Buka/Tutup'}
                  </button>
                </div>
              </>
            )}

            {isAuthoritativeHost ? (
              <div className="pt-2 max-w-md mx-auto">
                <button
                  type="button"
                  onClick={() => commitHostState(enterVotingPhase(gameState))}
                  className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Vote className="w-4 h-4" />
                  <span>Mulai Voting</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-[#78716c] dark:text-[#a8a29e] pt-1">
                Diskusi berlangsung tanpa batas waktu. Host akan menekan Mulai Voting saat selesai.
              </p>
            )}
          </div>

          {/* Info Urutan Bicara Acak */}
          <div className="lg:col-span-5 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-4">
            <div>
              <h3 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                Urutan Bicara
              </h3>
              <p className="text-xs text-[#78716c] dark:text-[#a8a29e] mt-1">
                Berikan satu petunjuk singkat secara berurutan di dunia nyata.
              </p>
            </div>

            <ol className="divide-y divide-[#f3f1ec] dark:divide-[#2a2a26]">
              {orderedLivingPlayers.map((p, idx) => {
                const isSelf = p.id === viewer.id;
                return (
                  <li
                    key={p.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 text-xs font-semibold tabular-nums text-[#1d4ed8] dark:text-[#60a5fa]">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span
                        className={`truncate ${
                          isSelf
                            ? 'font-semibold text-[#141413] dark:text-[#f4f3ee]'
                            : 'text-[#57534e] dark:text-[#a8a29e]'
                        }`}
                      >
                        {p.name}
                        {isSelf ? ' (Anda)' : ''}
                      </span>
                    </div>
                    {idx === 0 && (
                      <span className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e] shrink-0">
                        Pembicara pertama
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {/* ====================================================================
          FASE 2: VOTING (REAL-TIME TANPA MEMBUKA PILIHAN, TANPA TIMER)
         ==================================================================== */}
      {gameState.phase === 'VOTING' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Panel Pilihan Vote */}
          <div className="lg:col-span-7 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee]">
                Pilih Pemain untuk Dieliminasi
              </h2>
              <p className="text-xs text-[#78716c] dark:text-[#a8a29e] mt-1">
                Pilihan masing-masing dirahasiakan sampai seluruh pemain selesai memilih.
              </p>
            </div>

            {!viewer.alive ? (
              <p className="text-sm text-[#57534e] dark:text-[#a8a29e] py-4">
                Anda sudah tereliminasi dan tidak dapat memberikan suara.
              </p>
            ) : (
              <div className="space-y-2">
                {alivePlayers
                  .filter((target) => target.id !== viewer.id)
                  .map((target) => {
                    const selected = gameState.votes[viewer.id] === target.id;
                    return (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() =>
                          dispatchAction({
                            type: 'CAST_VOTE',
                            playerId: viewer.id,
                            targetId: target.id,
                          })
                        }
                        className={`w-full min-h-[50px] px-4 py-3 rounded-xl border text-left flex items-center justify-between transition-colors ${
                          selected
                            ? 'border-[#1d4ed8] bg-[#eff6ff] dark:border-[#60a5fa] dark:bg-[#1e3a8a]/25 font-semibold text-[#141413] dark:text-[#f4f3ee]'
                            : 'border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] hover:border-[#a8a29e] dark:hover:border-[#57534e] text-[#141413] dark:text-[#f4f3ee]'
                        }`}
                      >
                        <span className="text-sm">{target.name}</span>
                        {selected && (
                          <Check className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa]" />
                        )}
                      </button>
                    );
                  })}
              </div>
            )}

            {isAuthoritativeHost && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => commitHostState(resolveVoting(gameState))}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c] text-xs font-semibold hover:opacity-90"
                >
                  Tutup Voting
                </button>
              </div>
            )}
          </div>

          {/* Panel Status Sudah / Belum Memilih */}
          <div className="lg:col-span-5 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                Status Voting
              </h3>
              <span className="text-xs font-semibold tabular-nums text-[#1d4ed8] dark:text-[#60a5fa]">
                {votedCount} / {alivePlayers.length}
              </span>
            </div>

            <div className="divide-y divide-[#f3f1ec] dark:divide-[#2a2a26]">
              {alivePlayers.map((p) => {
                const hasVoted = Boolean(gameState.votes[p.id]);
                return (
                  <div
                    key={p.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="text-[#141413] dark:text-[#f4f3ee] truncate">
                      {p.name}
                      {p.id === viewer.id ? ' (Anda)' : ''}
                    </span>
                    <span
                      className={`text-xs font-medium shrink-0 inline-flex items-center gap-1 ${
                        hasVoted
                          ? 'text-[#1d4ed8] dark:text-[#60a5fa]'
                          : 'text-[#78716c] dark:text-[#a8a29e]'
                      }`}
                    >
                      {hasVoted ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Sudah memilih</span>
                        </>
                      ) : (
                        <span>Menunggu...</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          FASE 3: KESEMPATAN TEBAK MR. WHITE
         ==================================================================== */}
      {gameState.phase === 'MR_WHITE_GUESS' && (
        <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 sm:p-8 max-w-xl mx-auto space-y-5 text-center">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
              Mr. White Tereliminasi!
            </p>
            <h2 className="font-serif font-bold text-2xl sm:text-3xl text-[#141413] dark:text-[#f4f3ee]">
              {gameState.lastElimination?.playerName} adalah Mr. White
            </h2>
            <p className="text-sm text-[#57534e] dark:text-[#a8a29e]">
              {gameState.announcement}
            </p>
          </div>

          {viewer.id === gameState.pendingMrWhiteId ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!mrWhiteGuessInput.trim()) return;
                dispatchAction({
                  type: 'MR_WHITE_GUESS_SUBMIT',
                  playerId: viewer.id,
                  guess: mrWhiteGuessInput,
                });
              }}
              className="space-y-3 text-left"
            >
              <label className="block text-xs font-medium text-[#57534e] dark:text-[#a8a29e]">
                Tebak kata Civilian untuk langsung menang:
              </label>
              <input
                type="text"
                value={mrWhiteGuessInput}
                onChange={(e) => setMrWhiteGuessInput(e.target.value)}
                placeholder="Ketik tebakan kata Civilian..."
                autoFocus
                className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-sm text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] dark:focus:ring-[#60a5fa]"
              />
              <button
                type="submit"
                disabled={!mrWhiteGuessInput.trim()}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm disabled:opacity-45 inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>Kirim Tebakan</span>
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] p-5 text-sm text-[#57534e] dark:text-[#a8a29e]">
              Menunggu tebakan Mr. White...
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          FASE 4: HASIL ELIMINASI (PERAN ASLI TERBUKA)
         ==================================================================== */}
      {gameState.phase === 'ELIMINATION_RESULT' && gameState.lastElimination && (
        <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 sm:p-8 max-w-xl mx-auto space-y-5 text-center">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
              Hasil Voting Ronde {gameState.round}
            </p>
            <h2 className="font-serif font-bold text-3xl text-[#141413] dark:text-[#f4f3ee]">
              {gameState.lastElimination.playerName}
            </h2>
            <p className="text-sm font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
              Peran asli: {ROLE_LABELS[gameState.lastElimination.role]}
            </p>
            <p className="text-xs sm:text-sm text-[#57534e] dark:text-[#a8a29e]">
              {gameState.announcement}
            </p>
          </div>

          {/* Ringkasan perolehan suara setelah voting selesai */}
          {Object.keys(gameState.lastElimination.voteCounts).length > 0 && (
            <div className="text-left rounded-xl border border-[#f3f1ec] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] p-4 space-y-1.5">
              <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e] mb-2">
                Perolehan Suara
              </p>
              {Object.entries(gameState.lastElimination.voteCounts)
                .sort((a, b) => b[1] - a[1])
                .map(([targetId, count]) => {
                  const targetName =
                    gameState.players.find((p) => p.id === targetId)?.name || '-';
                  return (
                    <div
                      key={targetId}
                      className="flex items-center justify-between text-xs text-[#141413] dark:text-[#f4f3ee]"
                    >
                      <span>{targetName}</span>
                      <span className="tabular-nums font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
                        {count} suara
                      </span>
                    </div>
                  );
                })}
            </div>
          )}

          {isAuthoritativeHost ? (
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
              <button
                type="button"
                onClick={() => commitHostState(continueToDiscussion(gameState))}
                className="min-h-[48px] px-5 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm"
              >
                Lanjut Diskusi
              </button>
              <button
                type="button"
                onClick={() => commitHostState(enterVotingPhase(gameState))}
                className="min-h-[48px] px-5 py-3 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] text-sm font-medium text-[#141413] dark:text-[#f4f3ee]"
              >
                Langsung Voting Lagi
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#78716c] dark:text-[#a8a29e]">
              Menunggu Host melanjutkan permainan...
            </p>
          )}
        </div>
      )}

      {/* ====================================================================
          FASE 5: AKHIR RONDE & RINGKASAN
         ==================================================================== */}
      {gameState.phase === 'GAME_OVER' && (
        <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <Trophy className="w-9 h-9 mx-auto text-[#1d4ed8] dark:text-[#60a5fa]" />
            <p className="text-xs font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
              Akhir Ronde {gameState.round}
            </p>
            <h2 className="font-serif font-bold text-3xl sm:text-4xl text-[#141413] dark:text-[#f4f3ee]">
              {gameState.winner === 'civilian'
                ? 'Civilian Menang!'
                : gameState.winner === 'mr_white'
                  ? 'Mr. White Menang!'
                  : 'Undercover Menang!'}
            </h2>
            <p className="text-sm text-[#57534e] dark:text-[#a8a29e] max-w-lg mx-auto">
              {gameState.winReason}
            </p>
          </div>

          {/* Pasangan Kata Civilian vs Undercover */}
          {gameState.activeWordPair && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] p-4 text-center">
                <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
                  Kata Civilian
                </p>
                <p className="font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee] mt-1">
                  {gameState.activeWordPair.civilianWord}
                </p>
              </div>
              <div className="rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] p-4 text-center">
                <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
                  Kata Undercover
                </p>
                <p className="font-serif font-bold text-2xl text-[#1d4ed8] dark:text-[#60a5fa] mt-1">
                  {gameState.activeWordPair.undercoverWord}
                </p>
              </div>
            </div>
          )}

          {/* Ringkasan Peran Asli Semua Pemain */}
          <div>
            <p className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e] mb-2">
              Ringkasan Peran Pemain
            </p>
            <div className="divide-y divide-[#f3f1ec] dark:divide-[#2a2a26] border-t border-b border-[#f3f1ec] dark:border-[#2a2a26]">
              {gameState.players.map((p) => (
                <div
                  key={p.id}
                  className="py-3 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#141413] dark:text-[#f4f3ee]">
                      {p.name}
                    </span>
                    <span className="ml-2 text-xs text-[#78716c] dark:text-[#a8a29e]">
                      {p.alive ? 'Bertahan' : 'Tereliminasi'}
                    </span>
                  </div>
                  <span className="font-semibold text-xs text-[#1d4ed8] dark:text-[#60a5fa] shrink-0">
                    {p.role ? ROLE_LABELS[p.role] : '-'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {isAuthoritativeHost && (
              <>
                <button
                  type="button"
                  onClick={handleStartRound}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Main Ronde Baru</span>
                </button>
                <button
                  type="button"
                  onClick={handleBackToLobby}
                  className="min-h-[48px] px-5 py-3 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] text-sm font-medium text-[#141413] dark:text-[#f4f3ee]"
                >
                  Pengaturan Lobby
                </button>
              </>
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
