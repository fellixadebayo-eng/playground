import { useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { P2PConnectionStatus } from '../../../games/undercover/p2pSync';
import {
  buildDefaultRoleComposition,
  sanitizeRoleComposition,
  validateRoleComposition,
} from '../../../games/undercover/undercoverEngine';
import {
  ConnectionMode,
  UndercoverGameState,
  UndercoverLevel,
  UndercoverSettings,
  WordPairEntry,
} from '../../../games/undercover/types';
import {
  filterWordPairs,
  getAvailableCategories,
} from '../../../games/undercover/wordService';

interface UndercoverLobbyProps {
  state: UndercoverGameState;
  myPlayerId: string;
  connectionMode: ConnectionMode;
  p2pStatus: P2PConnectionStatus;
  p2pInfo: string;
  wordPairs: WordPairEntry[];
  wordSource: 'sheets' | 'cache' | 'fallback';
  isRefreshingWords: boolean;
  onRefreshWords: () => void;
  onUpdateSettings: (settings: UndercoverSettings) => void;
  onAddBotPlayer: () => void;
  onRemovePlayer: (playerId: string) => void;
  onStartGame: () => void;
  onLeaveLobby: () => void;
}

const LEVEL_OPTIONS: { id: 'Semua' | UndercoverLevel; label: string }[] = [
  { id: 'Semua', label: 'Semua' },
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

export function UndercoverLobby({
  state,
  myPlayerId,
  connectionMode,
  p2pStatus,
  p2pInfo,
  wordPairs,
  wordSource,
  isRefreshingWords,
  onRefreshWords,
  onUpdateSettings,
  onAddBotPlayer,
  onRemovePlayer,
  onStartGame,
  onLeaveLobby,
}: UndercoverLobbyProps) {
  const [copied, setCopied] = useState(false);

  const isHost = state.hostId === myPlayerId;
  const totalPlayers = state.players.length;
  const mrWhiteLocked = totalPlayers < 6;

  // Pastikan Mr. White selalu 0 saat total pemain < 6
  const effectiveComp = sanitizeRoleComposition(state.settings.roleComposition, totalPlayers);
  const validation = validateRoleComposition(effectiveComp, totalPlayers);
  const totalRoles = effectiveComp.civilian + effectiveComp.undercover + effectiveComp.mrWhite;

  const categories = ['Semua', ...getAvailableCategories(wordPairs)];
  const matchedPairsCount = filterWordPairs(
    wordPairs,
    state.settings.category,
    state.settings.level
  ).length;

  const canStart = isHost && validation.valid;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(state.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Abaikan jika clipboard diblokir browser
    }
  };

  const adjustRole = (role: 'civilian' | 'undercover' | 'mrWhite', delta: number) => {
    if (!isHost) return;
    if (role === 'mrWhite' && mrWhiteLocked) return;

    const current = effectiveComp[role];
    const nextValue = Math.max(0, current + delta);
    const nextComp = sanitizeRoleComposition(
      { ...effectiveComp, [role]: nextValue },
      totalPlayers
    );

    onUpdateSettings({
      ...state.settings,
      roleComposition: nextComp,
    });
  };

  const handleAutoBalance = () => {
    if (!isHost) return;
    onUpdateSettings({
      ...state.settings,
      roleComposition: buildDefaultRoleComposition(Math.max(3, totalPlayers)),
    });
  };

  const sourceLabel =
    wordSource === 'sheets'
      ? 'Google Sheets'
      : wordSource === 'cache'
        ? 'Cache Offline'
        : 'Kata Bawaan';

  return (
    <div className="space-y-5">
      {/* Header Kode Room & Status Koneksi */}
      <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#78716c] dark:text-[#a8a29e]">
            {connectionMode === 'p2p' ? (
              <Wifi className="w-3.5 h-3.5 text-[#1d4ed8] dark:text-[#60a5fa]" />
            ) : (
              <Cpu className="w-3.5 h-3.5 text-[#1d4ed8] dark:text-[#60a5fa]" />
            )}
            <span>
              {connectionMode === 'p2p'
                ? p2pInfo || `PeerJS P2P (${p2pStatus})`
                : 'Mode Simulasi Lokal (Tanpa Koneksi)'}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-[#57534e] dark:text-[#a8a29e]">
              Kode Room:
            </span>
            <span className="font-mono font-bold text-2xl tracking-widest text-[#141413] dark:text-[#f4f3ee]">
              {state.roomCode}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs font-medium text-[#141413] dark:text-[#f4f3ee] inline-flex items-center gap-1"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin' : 'Salin'}</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onLeaveLobby}
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] self-start sm:self-center whitespace-nowrap"
        >
          Keluar Room
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Kolom Kiri: Daftar Pemain */}
        <div className="lg:col-span-5 rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#57534e] dark:text-[#a8a29e]" />
              <span>Pemain ({totalPlayers})</span>
            </h2>

            {isHost && connectionMode === 'local' && (
              <button
                type="button"
                onClick={onAddBotPlayer}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Pemain Simulasi</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-[#f3f1ec] dark:divide-[#2a2a26]">
            {state.players.map((p) => {
              const isPlayerHost = p.id === state.hostId;
              const isSelf = p.id === myPlayerId;
              return (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#141413] dark:text-[#f4f3ee] truncate">
                      {p.name}
                      {isSelf && (
                        <span className="ml-1.5 text-xs text-[#1d4ed8] dark:text-[#60a5fa]">
                          (Anda)
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#78716c] dark:text-[#a8a29e]">
                      {isPlayerHost ? 'Host' : p.isBot ? 'Simulasi Lokal' : 'Pemain'}
                    </p>
                  </div>

                  {isHost && !isSelf && (
                    <button
                      type="button"
                      onClick={() => onRemovePlayer(p.id)}
                      aria-label={`Keluarkan ${p.name}`}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-[#78716c] hover:text-red-600 dark:text-[#a8a29e] dark:hover:text-red-400"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {totalPlayers < 3 && (
            <p className="mt-4 text-xs text-[#78716c] dark:text-[#a8a29e]">
              {connectionMode === 'p2p'
                ? 'Minimal 3 pemain untuk memulai. Bagikan kode room ke teman Anda untuk bergabung.'
                : 'Minimal 3 pemain untuk memulai. Tambahkan pemain simulasi untuk menguji.'}
            </p>
          )}
        </div>

        {/* Kolom Kanan: Filter Kata & Komposisi Peran */}
        <div className="lg:col-span-7 space-y-5">
          {/* Komposisi 3 Peran */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                  Komposisi Peran
                </h2>
                <p className="text-xs text-[#78716c] dark:text-[#a8a29e] tabular-nums mt-0.5">
                  Total Peran: {totalRoles} / {totalPlayers} Pemain · Undercover + Mr. White &lt; Civilian
                </p>
              </div>

              {isHost && (
                <button
                  type="button"
                  onClick={handleAutoBalance}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa] hover:bg-[#f3f1ec] dark:hover:bg-[#1e1e1b] whitespace-nowrap"
                >
                  Sesuaikan Otomatis
                </button>
              )}
            </div>

            <div className="divide-y divide-[#f3f1ec] dark:divide-[#2a2a26]">
              {/* Civilian */}
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#141413] dark:text-[#f4f3ee]">
                    Civilian
                  </p>
                  <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                    Mendapat kata utama yang sama.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!isHost || effectiveComp.civilian <= 1}
                    onClick={() => adjustRole('civilian', -1)}
                    aria-label="Kurangi Civilian"
                    className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-sm font-semibold tabular-nums text-[#141413] dark:text-[#f4f3ee]">
                    {effectiveComp.civilian}
                  </span>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => adjustRole('civilian', 1)}
                    aria-label="Tambah Civilian"
                    className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Undercover */}
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#141413] dark:text-[#f4f3ee]">
                    Undercover
                  </p>
                  <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                    Mendapat kata berbeda yang masih satu konteks.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!isHost || effectiveComp.undercover <= 0}
                    onClick={() => adjustRole('undercover', -1)}
                    aria-label="Kurangi Undercover"
                    className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-sm font-semibold tabular-nums text-[#141413] dark:text-[#f4f3ee]">
                    {effectiveComp.undercover}
                  </span>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => adjustRole('undercover', 1)}
                    aria-label="Tambah Undercover"
                    className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Mr. White (Dikunci jika pemain < 6) */}
              <div
                className={`py-3 flex items-center justify-between gap-4 ${
                  mrWhiteLocked ? 'opacity-65' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#141413] dark:text-[#f4f3ee] flex items-center gap-1.5">
                    <span>Mr. White</span>
                    {mrWhiteLocked && (
                      <Lock
                        className="w-3.5 h-3.5 text-[#78716c] dark:text-[#a8a29e]"
                        aria-hidden="true"
                      />
                    )}
                  </p>
                  <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                    {mrWhiteLocked
                      ? 'Butuh minimal 6 pemain'
                      : 'Tidak mendapat kata; harus menebak kata Civilian jika tereliminasi.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!isHost || mrWhiteLocked || effectiveComp.mrWhite <= 0}
                    onClick={() => adjustRole('mrWhite', -1)}
                    aria-label="Kurangi Mr. White"
                    className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-sm font-semibold tabular-nums text-[#141413] dark:text-[#f4f3ee]">
                    {effectiveComp.mrWhite}
                  </span>
                  <button
                    type="button"
                    disabled={!isHost || mrWhiteLocked}
                    onClick={() => adjustRole('mrWhite', 1)}
                    aria-label="Tambah Mr. White"
                    className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Filter Kategori & Level Kata */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                  Sumber Kata
                </h2>
                <p className="text-xs text-[#78716c] dark:text-[#a8a29e] tabular-nums mt-0.5">
                  {sourceLabel} · {matchedPairsCount} pasangan kata cocok (Shuffle Bag &amp; Flip Pair)
                </p>
              </div>

              {isHost && (
                <button
                  type="button"
                  disabled={isRefreshingWords}
                  onClick={onRefreshWords}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingWords ? 'animate-spin' : ''}`} />
                  <span>Muat Ulang</span>
                </button>
              )}
            </div>

            {/* Filter Kategori */}
            <div>
              <p className="text-xs font-medium text-[#57534e] dark:text-[#a8a29e] mb-2">
                Kategori
              </p>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => {
                  const active = state.settings.category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={!isHost}
                      onClick={() =>
                        onUpdateSettings({
                          ...state.settings,
                          category: cat,
                        })
                      }
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1d4ed8] dark:bg-[#3b82f6] text-white'
                          : 'border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]'
                      } disabled:opacity-60`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filter Level */}
            <div className="pt-3 border-t border-[#f3f1ec] dark:border-[#2a2a26]">
              <p className="text-xs font-medium text-[#57534e] dark:text-[#a8a29e] mb-2">
                Level
              </p>
              <div className="flex flex-wrap gap-1.5">
                {LEVEL_OPTIONS.map((lvl) => {
                  const active = state.settings.level === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() =>
                        onUpdateSettings({
                          ...state.settings,
                          level: lvl.id,
                        })
                      }
                      className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c]'
                          : 'border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee]'
                      } disabled:opacity-60`}
                    >
                      {lvl.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tombol Mulai Game */}
          {isHost ? (
            <div>
              {!validation.valid && validation.message && (
                <p className="mb-2 text-xs text-red-600 dark:text-red-400">
                  {validation.message}
                </p>
              )}
              <button
                type="button"
                disabled={!canStart}
                onClick={onStartGame}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                Mulai Game
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] text-center text-sm text-[#57534e] dark:text-[#a8a29e]">
              Menunggu Host memulai permainan...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
