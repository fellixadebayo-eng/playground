import { useEffect, useState } from 'react';
import { Minus, Pencil, Plus, RotateCcw, Trophy, Undo2 } from 'lucide-react';

type CounterMode =
  | 'free'
  | 'badminton'
  | 'basket'
  | 'voli'
  | 'tenis-meja'
  | 'futsal';

interface ModeOption {
  id: CounterMode;
  label: string;
  subtitle: string;
}

const MODE_OPTIONS: ModeOption[] = [
  { id: 'free', label: 'Bebas (1–10)', subtitle: 'Skor fleksibel 1 hingga 10 pemain' },
  { id: 'badminton', label: 'Badminton', subtitle: 'Set 21 poin · Deuce maks 30 · Best of 3' },
  { id: 'basket', label: 'Basket', subtitle: 'Tombol +1, +2, +3 · Quarter & Foul' },
  { id: 'voli', label: 'Voli', subtitle: 'Set 25 poin (Set 5: 15) · Best of 5' },
  { id: 'tenis-meja', label: 'Tenis Meja', subtitle: 'Set 11 poin · Servis otomatis · Best of 5' },
  { id: 'futsal', label: 'Futsal / Bola', subtitle: 'Skor gol · Babak 1 & 2 · Pelanggaran' },
];

interface PlayerScore {
  name: string;
  score: number;
}

interface MatchState {
  teamAName: string;
  teamBName: string;
  scoreA: number;
  scoreB: number;
  setsA: number;
  setsB: number;
  setHistory: { a: number; b: number }[];
  period: number; // Quarter (Basket) / Babak (Futsal) / Set saat ini
  foulsA: number;
  foulsB: number;
  server: 'A' | 'B';
}

interface StoredCounterState {
  mode: CounterMode;
  freeCount: number;
  freeStep: number;
  freePlayers: PlayerScore[];
  match: MatchState;
}

const STORAGE_KEY = 'fellix_score_counter_v1';

const DEFAULT_FREE_PLAYERS: PlayerScore[] = Array.from({ length: 10 }, (_, idx) => ({
  name: `Pemain ${idx + 1}`,
  score: 0,
}));

const DEFAULT_MATCH: MatchState = {
  teamAName: 'Tim A',
  teamBName: 'Tim B',
  scoreA: 0,
  scoreB: 0,
  setsA: 0,
  setsB: 0,
  setHistory: [],
  period: 1,
  foulsA: 0,
  foulsB: 0,
  server: 'A',
};

function loadInitialState(): StoredCounterState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredCounterState>;
      if (parsed && parsed.mode && Array.isArray(parsed.freePlayers) && parsed.match) {
        return {
          mode: parsed.mode,
          freeCount: Math.min(10, Math.max(1, Number(parsed.freeCount) || 2)),
          freeStep: Number(parsed.freeStep) || 1,
          freePlayers:
            parsed.freePlayers.length === 10 ? parsed.freePlayers : DEFAULT_FREE_PLAYERS,
          match: { ...DEFAULT_MATCH, ...parsed.match },
        };
      }
    }
  } catch {
    // Abaikan error storage
  }
  return {
    mode: 'free',
    freeCount: 2,
    freeStep: 1,
    freePlayers: DEFAULT_FREE_PLAYERS,
    match: DEFAULT_MATCH,
  };
}

function isSetWon(
  mode: CounterMode,
  a: number,
  b: number,
  currentSetNumber: number
): 'A' | 'B' | null {
  if (mode === 'badminton') {
    if ((a >= 21 || b >= 21) && Math.abs(a - b) >= 2) return a > b ? 'A' : 'B';
    if (a === 30 || b === 30) return a > b ? 'A' : 'B';
    return null;
  }
  if (mode === 'voli') {
    const target = currentSetNumber >= 5 ? 15 : 25;
    if ((a >= target || b >= target) && Math.abs(a - b) >= 2) return a > b ? 'A' : 'B';
    return null;
  }
  if (mode === 'tenis-meja') {
    if ((a >= 11 || b >= 11) && Math.abs(a - b) >= 2) return a > b ? 'A' : 'B';
    return null;
  }
  return null;
}

function getSetWinThreshold(mode: CounterMode): number {
  if (mode === 'badminton') return 2; // Best of 3
  if (mode === 'voli' || mode === 'tenis-meja') return 3; // Best of 5
  return 99;
}

export function ScoreCounterGame() {
  const [state, setState] = useState<StoredCounterState>(loadInitialState);
  const [matchUndoStack, setMatchUndoStack] = useState<MatchState[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Abaikan error storage
    }
  }, [state]);

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === state.mode) ?? MODE_OPTIONS[0];

  const handleSelectMode = (mode: CounterMode) => {
    setMatchUndoStack([]);
    setState((prev) => ({
      ...prev,
      mode,
      match: {
        ...DEFAULT_MATCH,
        teamAName: prev.match.teamAName,
        teamBName: prev.match.teamBName,
      },
    }));
  };

  // ============================================================================
  // HANDLER MODE BEBAS (1–10 PEMAIN)
  // ============================================================================
  const handleFreeCountChange = (count: number) => {
    setState((prev) => ({ ...prev, freeCount: count }));
  };

  const handleFreeScoreDelta = (idx: number, delta: number) => {
    setState((prev) => {
      const nextPlayers = prev.freePlayers.map((p, i) =>
        i === idx ? { ...p, score: p.score + delta } : p
      );
      return { ...prev, freePlayers: nextPlayers };
    });
  };

  const handleFreeNameChange = (idx: number, name: string) => {
    setState((prev) => {
      const nextPlayers = prev.freePlayers.map((p, i) =>
        i === idx ? { ...p, name } : p
      );
      return { ...prev, freePlayers: nextPlayers };
    });
  };

  const handleResetFreeScores = () => {
    setState((prev) => ({
      ...prev,
      freePlayers: prev.freePlayers.map((p) => ({ ...p, score: 0 })),
    }));
  };

  // ============================================================================
  // HANDLER MODE OLAHRAGA (2 TIM / PEMAIN)
  // ============================================================================
  const pushMatchUpdate = (updater: (m: MatchState) => MatchState) => {
    setMatchUndoStack((stack) => [...stack.slice(-19), state.match]);
    setState((prev) => ({
      ...prev,
      match: updater(prev.match),
    }));
  };

  const handleUndoMatch = () => {
    setMatchUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setState((prev) => ({ ...prev, match: previous }));
      return stack.slice(0, -1);
    });
  };

  const handleMatchScoreDelta = (side: 'A' | 'B', delta: number) => {
    pushMatchUpdate((m) => {
      const nextA = side === 'A' ? Math.max(0, m.scoreA + delta) : m.scoreA;
      const nextB = side === 'B' ? Math.max(0, m.scoreB + delta) : m.scoreB;

      // Update indikator servis otomatis untuk Badminton & Tenis Meja
      let nextServer = m.server;
      if (state.mode === 'badminton' && delta > 0) {
        nextServer = side;
      } else if (state.mode === 'tenis-meja') {
        const totalPoints = nextA + nextB;
        const isDeuce = nextA >= 10 && nextB >= 10;
        if (isDeuce) {
          nextServer = totalPoints % 2 === 0 ? 'A' : 'B';
        } else {
          nextServer = Math.floor(totalPoints / 2) % 2 === 0 ? 'A' : 'B';
        }
      }

      return {
        ...m,
        scoreA: nextA,
        scoreB: nextB,
        server: nextServer,
      };
    });
  };

  const handleCommitSet = (winnerSide: 'A' | 'B') => {
    pushMatchUpdate((m) => ({
      ...m,
      setsA: winnerSide === 'A' ? m.setsA + 1 : m.setsA,
      setsB: winnerSide === 'B' ? m.setsB + 1 : m.setsB,
      setHistory: [...m.setHistory, { a: m.scoreA, b: m.scoreB }],
      scoreA: 0,
      scoreB: 0,
      period: m.period + 1,
      server: winnerSide,
    }));
  };

  const handleNextPeriod = () => {
    pushMatchUpdate((m) => ({
      ...m,
      period: m.period + 1,
      // Di Basket, team foul di-reset setiap pergantian quarter (sampai OT)
      foulsA: state.mode === 'basket' ? 0 : m.foulsA,
      foulsB: state.mode === 'basket' ? 0 : m.foulsB,
    }));
  };

  const handleFoulDelta = (side: 'A' | 'B', delta: number) => {
    pushMatchUpdate((m) => ({
      ...m,
      foulsA: side === 'A' ? Math.max(0, m.foulsA + delta) : m.foulsA,
      foulsB: side === 'B' ? Math.max(0, m.foulsB + delta) : m.foulsB,
    }));
  };

  const handleResetMatch = () => {
    setMatchUndoStack([]);
    setState((prev) => ({
      ...prev,
      match: {
        ...DEFAULT_MATCH,
        teamAName: prev.match.teamAName,
        teamBName: prev.match.teamBName,
      },
    }));
  };

  const visibleFreePlayers = state.freePlayers.slice(0, state.freeCount);
  const highestFreeScore =
    state.freeCount > 1 ? Math.max(...visibleFreePlayers.map((p) => p.score)) : null;

  const currentSetWinner = isSetWon(
    state.mode,
    state.match.scoreA,
    state.match.scoreB,
    state.match.setHistory.length + 1
  );
  const setsToWinMatch = getSetWinThreshold(state.mode);
  const matchChampion =
    state.match.setsA >= setsToWinMatch
      ? state.match.teamAName || 'Tim A'
      : state.match.setsB >= setsToWinMatch
        ? state.match.teamBName || 'Tim B'
        : null;

  return (
    <div className="space-y-6">
      {/* Pemilih Mode Permainan / Olahraga */}
      <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-medium text-[#78716c] dark:text-[#a8a29e]">
            Mode Counter
          </span>
          <span className="text-xs text-[#1d4ed8] dark:text-[#60a5fa] font-medium">
            {activeModeMeta.subtitle}
          </span>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pilih mode counter">
          {MODE_OPTIONS.map((opt) => {
            const active = state.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectMode(opt.id)}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1d4ed8] dark:bg-[#3b82f6] text-white'
                    : 'border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ====================================================================
          TAMPILAN MODE BEBAS (1–10 PEMAIN)
         ==================================================================== */}
      {state.mode === 'free' ? (
        <div className="space-y-5">
          {/* Pengaturan Jumlah Pemain (1–10) & Langkah Poin */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <span className="text-xs font-medium text-[#57534e] dark:text-[#a8a29e] whitespace-nowrap">
                Pemain (1–10)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                  const active = state.freeCount === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleFreeCountChange(num)}
                      className={`w-9 h-9 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                        active
                          ? 'bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c]'
                          : 'border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#78716c] dark:text-[#a8a29e] mr-1">
                  Kelipatan:
                </span>
                {[1, 5, 10].map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, freeStep: step }))}
                    className={`min-h-[36px] px-2.5 rounded-md text-xs font-semibold tabular-nums ${
                      state.freeStep === step
                        ? 'bg-[#1d4ed8] dark:bg-[#3b82f6] text-white'
                        : 'border border-[#e5e2dc] dark:border-[#2a2a26] text-[#57534e] dark:text-[#a8a29e]'
                    }`}
                  >
                    ±{step}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleResetFreeScores}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Skor</span>
              </button>
            </div>
          </div>

          {/* Grid Kartu Pemain (1–10) */}
          <div
            className={`grid gap-4 ${
              state.freeCount === 1
                ? 'grid-cols-1 max-w-md mx-auto'
                : state.freeCount === 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {visibleFreePlayers.map((player, idx) => {
              const isLeader =
                highestFreeScore !== null &&
                highestFreeScore > 0 &&
                player.score === highestFreeScore;

              return (
                <div
                  key={idx}
                  className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
                    isLeader
                      ? 'border-[#1d4ed8]/50 dark:border-[#60a5fa]/50 bg-white dark:bg-[#161614]'
                      : 'border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex-1 min-w-0 flex items-center gap-2 border-b border-dashed border-[#d6d3cd] dark:border-[#3f3f46] focus-within:border-solid focus-within:border-[#1d4ed8] dark:focus-within:border-[#60a5fa] pb-1">
                      <input
                        type="text"
                        value={player.name}
                        onChange={(e) => handleFreeNameChange(idx, e.target.value)}
                        placeholder={`Pemain ${idx + 1}`}
                        aria-label={`Nama pemain ${idx + 1}`}
                        className="w-full min-w-0 font-serif font-bold text-lg text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] bg-transparent focus:outline-none"
                      />
                      <Pencil
                        className="w-3.5 h-3.5 text-[#78716c] dark:text-[#a8a29e] shrink-0"
                        aria-hidden="true"
                      />
                    </label>
                    {isLeader && (
                      <Trophy
                        className="w-4 h-4 text-[#1d4ed8] dark:text-[#60a5fa] shrink-0"
                        aria-label="Skor tertinggi"
                      />
                    )}
                  </div>

                  <div className="my-6 text-center">
                    <span className="font-serif font-bold text-5xl sm:text-6xl text-[#141413] dark:text-[#f4f3ee] tabular-nums">
                      {player.score}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleFreeScoreDelta(idx, -state.freeStep)}
                      aria-label={`Kurangi skor ${player.name}`}
                      className="min-h-[48px] rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] dark:hover:border-[#57534e] active:scale-[0.98] transition-all inline-flex items-center justify-center gap-1 font-semibold text-base tabular-nums"
                    >
                      <Minus className="w-4 h-4" />
                      <span>{state.freeStep}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFreeScoreDelta(idx, state.freeStep)}
                      aria-label={`Tambah skor ${player.name}`}
                      className="min-h-[48px] rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white active:scale-[0.98] transition-all inline-flex items-center justify-center gap-1 font-semibold text-base tabular-nums"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{state.freeStep}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ====================================================================
           TAMPILAN MODE OLAHRAGA (BADMINTON, BASKET, VOLI, TENIS MEJA, FUTSAL)
           ==================================================================== */
        <div className="space-y-5">
          {/* Bar Status Pertandingan (Set / Quarter / Babak + Undo / Reset) */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {(state.mode === 'badminton' ||
                state.mode === 'voli' ||
                state.mode === 'tenis-meja') && (
                <>
                  <span className="font-semibold text-[#141413] dark:text-[#f4f3ee] tabular-nums">
                    Set ke-{state.match.setHistory.length + 1}
                  </span>
                  <span className="text-[#57534e] dark:text-[#a8a29e] tabular-nums">
                    Skor Set:{' '}
                    <strong className="text-[#141413] dark:text-[#f4f3ee]">
                      {state.match.setsA} – {state.match.setsB}
                    </strong>
                  </span>
                </>
              )}

              {state.mode === 'basket' && (
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[#141413] dark:text-[#f4f3ee] tabular-nums">
                    {state.match.period <= 4
                      ? `Quarter ${state.match.period}`
                      : `Overtime ${state.match.period - 4}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextPeriod}
                    className="min-h-[36px] px-3 py-1 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa] hover:bg-[#f3f1ec] dark:hover:bg-[#1e1e1b]"
                  >
                    Lanjut Quarter
                  </button>
                </div>
              )}

              {state.mode === 'futsal' && (
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[#141413] dark:text-[#f4f3ee] tabular-nums">
                    {state.match.period <= 2
                      ? `Babak ${state.match.period}`
                      : `Perpanjangan ${state.match.period - 2}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextPeriod}
                    className="min-h-[36px] px-3 py-1 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa] hover:bg-[#f3f1ec] dark:hover:bg-[#1e1e1b]"
                  >
                    Lanjut Babak
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={matchUndoStack.length === 0}
                onClick={handleUndoMatch}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={handleResetMatch}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Match</span>
              </button>
            </div>
          </div>

          {/* Banner Pemenang Match atau Konfirmasi Set Selesai */}
          {matchChampion ? (
            <div className="p-4 rounded-xl border border-[#1d4ed8]/40 bg-[#eff6ff] dark:bg-[#1e3a8a]/20 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-[#1d4ed8] dark:text-[#60a5fa]" />
                <span className="text-sm font-semibold text-[#141413] dark:text-[#f4f3ee]">
                  {matchChampion} memenangkan pertandingan ({state.match.setsA}–{state.match.setsB})
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetMatch}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#1d4ed8] dark:bg-[#3b82f6] text-white text-xs font-semibold"
              >
                Pertandingan Baru
              </button>
            </div>
          ) : (
            currentSetWinner && (
              <div className="p-4 rounded-xl border border-[#1d4ed8]/40 bg-[#eff6ff] dark:bg-[#1e3a8a]/20 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#141413] dark:text-[#f4f3ee]">
                  Set ke-{state.match.setHistory.length + 1} dimenangkan oleh{' '}
                  <strong>
                    {currentSetWinner === 'A'
                      ? state.match.teamAName || 'Tim A'
                      : state.match.teamBName || 'Tim B'}
                  </strong>{' '}
                  ({state.match.scoreA}–{state.match.scoreB})
                </span>
                <button
                  type="button"
                  onClick={() => handleCommitSet(currentSetWinner)}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1d4ed8] dark:bg-[#3b82f6] text-white text-xs font-semibold hover:opacity-90"
                >
                  Simpan Set &amp; Lanjut Set Berikutnya
                </button>
              </div>
            )
          )}

          {/* Papan Skor 2 Sisi */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {(['A', 'B'] as const).map((side) => {
              const name = side === 'A' ? state.match.teamAName : state.match.teamBName;
              const score = side === 'A' ? state.match.scoreA : state.match.scoreB;
              const sets = side === 'A' ? state.match.setsA : state.match.setsB;
              const fouls = side === 'A' ? state.match.foulsA : state.match.foulsB;
              const isServing =
                (state.mode === 'badminton' || state.mode === 'tenis-meja') &&
                state.match.server === side;

              return (
                <div
                  key={side}
                  className={`rounded-2xl border p-6 flex flex-col justify-between bg-white dark:bg-[#161614] ${
                    isServing
                      ? 'border-[#1d4ed8]/60 dark:border-[#60a5fa]/60'
                      : 'border-[#e5e2dc] dark:border-[#2a2a26]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex-1 min-w-0 flex items-center gap-2 border-b border-dashed border-[#d6d3cd] dark:border-[#3f3f46] focus-within:border-solid focus-within:border-[#1d4ed8] dark:focus-within:border-[#60a5fa] pb-1">
                      <input
                        type="text"
                        value={name}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            match: {
                              ...prev.match,
                              teamAName: side === 'A' ? e.target.value : prev.match.teamAName,
                              teamBName: side === 'B' ? e.target.value : prev.match.teamBName,
                            },
                          }))
                        }
                        placeholder={side === 'A' ? 'Tim A' : 'Tim B'}
                        aria-label={`Nama ${side === 'A' ? 'Tim A' : 'Tim B'}`}
                        className="w-full min-w-0 font-serif font-bold text-2xl text-[#141413] dark:text-[#f4f3ee] placeholder:text-[#78716c] bg-transparent focus:outline-none"
                      />
                      <Pencil
                        className="w-4 h-4 text-[#78716c] dark:text-[#a8a29e] shrink-0"
                        aria-hidden="true"
                      />
                    </label>

                    {(state.mode === 'badminton' ||
                      state.mode === 'voli' ||
                      state.mode === 'tenis-meja') && (
                      <span className="text-xs font-semibold text-[#78716c] dark:text-[#a8a29e] tabular-nums shrink-0">
                        Set: {sets}
                      </span>
                    )}
                  </div>

                  {isServing && (
                    <p className="mt-1.5 text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa]">
                      Giliran Servis
                    </p>
                  )}

                  {/* Angka Skor Besar */}
                  <div className="my-8 text-center">
                    <span className="font-serif font-bold text-7xl sm:text-8xl text-[#141413] dark:text-[#f4f3ee] tabular-nums leading-none">
                      {score}
                    </span>
                  </div>

                  {/* Kontrol Poin Sesuai Cabang Olahraga */}
                  {state.mode === 'basket' ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-2">
                        <button
                          type="button"
                          onClick={() => handleMatchScoreDelta(side, -1)}
                          className="min-h-[48px] rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee] font-semibold text-sm tabular-nums"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMatchScoreDelta(side, 1)}
                          className="min-h-[48px] rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm tabular-nums"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMatchScoreDelta(side, 2)}
                          className="min-h-[48px] rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm tabular-nums"
                        >
                          +2
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMatchScoreDelta(side, 3)}
                          className="min-h-[48px] rounded-xl bg-[#141413] dark:bg-[#f4f3ee] text-[#faf9f6] dark:text-[#0d0d0c] font-semibold text-sm tabular-nums"
                        >
                          +3
                        </button>
                      </div>

                      <div className="pt-3 border-t border-[#f3f1ec] dark:border-[#2a2a26] flex items-center justify-between text-xs text-[#57534e] dark:text-[#a8a29e]">
                        <span className="tabular-nums">Team Foul: {fouls}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleFoulDelta(side, -1)}
                            className="w-8 h-8 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center"
                            aria-label="Kurangi foul"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFoulDelta(side, 1)}
                            className="w-8 h-8 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center"
                            aria-label="Tambah foul"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleMatchScoreDelta(side, -1)}
                          className="min-h-[52px] rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#141413] dark:text-[#f4f3ee] font-semibold text-base inline-flex items-center justify-center gap-1.5"
                        >
                          <Minus className="w-4 h-4" />
                          <span>1</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMatchScoreDelta(side, 1)}
                          className="min-h-[52px] rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-base inline-flex items-center justify-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{state.mode === 'futsal' ? 'Gol' : '1'}</span>
                        </button>
                      </div>

                      {state.mode === 'futsal' && (
                        <div className="pt-3 border-t border-[#f3f1ec] dark:border-[#2a2a26] flex items-center justify-between text-xs text-[#57534e] dark:text-[#a8a29e]">
                          <span className="tabular-nums">Pelanggaran: {fouls}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleFoulDelta(side, -1)}
                              className="w-8 h-8 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center"
                              aria-label="Kurangi pelanggaran"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFoulDelta(side, 1)}
                              className="w-8 h-8 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center"
                              aria-label="Tambah pelanggaran"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Riwayat Skor Set (untuk Badminton / Voli / Tenis Meja) */}
          {state.match.setHistory.length > 0 && (
            <div className="rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] px-4 py-3 flex flex-wrap items-center gap-3 text-xs text-[#57534e] dark:text-[#a8a29e] tabular-nums">
              <span className="font-medium">Riwayat Set:</span>
              {state.match.setHistory.map((setScore, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c]"
                >
                  Set {idx + 1}: <strong className="text-[#141413] dark:text-[#f4f3ee]">{setScore.a}–{setScore.b}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
