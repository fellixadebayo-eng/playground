import { useState } from 'react';
import { Check, Copy, Minus, Plus, UserPlus, Users, Wifi, Cpu, X } from 'lucide-react';
import {
  buildDefaultRoleComposition,
  getTotalRoles,
  ROLE_INFO,
} from '../../../games/werewolf/constants';
import {
  ConnectionMode,
  Role,
  RoomSettings,
  WerewolfGameState,
} from '../../../games/werewolf/types';
import { P2PConnectionStatus } from '../../../games/werewolf/p2pSync';

interface WerewolfLobbyProps {
  state: WerewolfGameState;
  myPlayerId: string;
  connectionMode: ConnectionMode;
  p2pStatus: P2PConnectionStatus;
  p2pInfo: string;
  onUpdateSettings: (settings: RoomSettings) => void;
  onAddBotPlayer: () => void;
  onRemovePlayer: (playerId: string) => void;
  onStartMatch: () => void;
  onLeaveLobby: () => void;
}

const ROLE_ORDER: Role[] = ['werewolf', 'guardian', 'seer', 'hunter', 'villager'];

export function WerewolfLobby({
  state,
  myPlayerId,
  connectionMode,
  p2pStatus,
  p2pInfo,
  onUpdateSettings,
  onAddBotPlayer,
  onRemovePlayer,
  onStartMatch,
  onLeaveLobby,
}: WerewolfLobbyProps) {
  const [copied, setCopied] = useState(false);
  const isHost = state.hostId === myPlayerId;
  const totalPlayers = state.players.length;
  const totalRoles = getTotalRoles(state.settings.roleComposition);
  const canStart =
    isHost &&
    totalPlayers >= 3 &&
    totalRoles === totalPlayers &&
    state.settings.roleComposition.werewolf >= 1;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(state.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Abaikan jika clipboard diblokir
    }
  };

  const adjustRoleCount = (role: Role, delta: number) => {
    if (!isHost) return;
    const current = state.settings.roleComposition[role];
    const min = role === 'werewolf' ? 1 : 0;
    const nextVal = Math.max(min, current + delta);
    onUpdateSettings({
      ...state.settings,
      roleComposition: {
        ...state.settings.roleComposition,
        [role]: nextVal,
      },
    });
  };

  const handleAutoBalanceRoles = () => {
    if (!isHost) return;
    onUpdateSettings({
      ...state.settings,
      roleComposition: buildDefaultRoleComposition(Math.max(3, totalPlayers)),
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Room & Kode */}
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

          <div className="mt-2 flex items-center gap-3">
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
          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#57534e] dark:text-[#a8a29e] hover:text-[#141413] dark:hover:text-[#f4f3ee] self-start sm:self-center"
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
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-xs font-medium text-[#141413] dark:text-[#f4f3ee] hover:border-[#a8a29e] inline-flex items-center gap-1.5"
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

        {/* Kolom Kanan: Komposisi Peran & Timer */}
        <div className="lg:col-span-7 space-y-5">
          {/* Komposisi Peran */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
                  Komposisi Peran
                </h2>
                <p className="text-xs text-[#78716c] dark:text-[#a8a29e] tabular-nums mt-0.5">
                  Total Peran: {totalRoles} / {totalPlayers} Pemain
                </p>
              </div>

              {isHost && (
                <button
                  type="button"
                  onClick={handleAutoBalanceRoles}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa] hover:bg-[#f3f1ec] dark:hover:bg-[#1e1e1b]"
                >
                  Sesuaikan Otomatis
                </button>
              )}
            </div>

            <div className="divide-y divide-[#f3f1ec] dark:divide-[#2a2a26]">
              {ROLE_ORDER.map((role) => {
                const info = ROLE_INFO[role];
                const count = state.settings.roleComposition[role];
                return (
                  <div
                    key={role}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#141413] dark:text-[#f4f3ee]">
                        {info.name}{' '}
                        <span className="text-xs font-normal text-[#78716c] dark:text-[#a8a29e]">
                          · Tim {info.team}
                        </span>
                      </p>
                      <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                        {info.shortDesc}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!isHost || (role === 'werewolf' ? count <= 1 : count <= 0)}
                        onClick={() => adjustRoleCount(role, -1)}
                        aria-label={`Kurangi ${info.name}`}
                        className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-semibold tabular-nums text-[#141413] dark:text-[#f4f3ee]">
                        {count}
                      </span>
                      <button
                        type="button"
                        disabled={!isHost}
                        onClick={() => adjustRoleCount(role, 1)}
                        aria-label={`Tambah ${info.name}`}
                        className="w-9 h-9 rounded-lg border border-[#e5e2dc] dark:border-[#2a2a26] inline-flex items-center justify-center disabled:opacity-35"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pengaturan Timer */}
          <div className="rounded-2xl border border-[#e5e2dc] dark:border-[#2a2a26] bg-white dark:bg-[#161614] p-5 space-y-5">
            <h2 className="font-serif font-bold text-xl text-[#141413] dark:text-[#f4f3ee]">
              Pengaturan Timer
            </h2>

            {/* Durasi Fase Malam */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-sm font-medium text-[#141413] dark:text-[#f4f3ee]">
                  Durasi Fase Malam
                </span>
                <span className="text-xs text-[#78716c] dark:text-[#a8a29e]">
                  Auto-skip jika habis
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[30, 45, 60, 90].map((sec) => {
                  const active = state.settings.nightDurationSec === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() =>
                        onUpdateSettings({ ...state.settings, nightDurationSec: sec })
                      }
                      className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                        active
                          ? 'bg-[#1d4ed8] dark:bg-[#3b82f6] text-white'
                          : 'border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#57534e] dark:text-[#a8a29e]'
                      } disabled:opacity-60`}
                    >
                      {sec} detik
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Durasi Voting Siang */}
            <div className="pt-4 border-t border-[#f3f1ec] dark:border-[#2a2a26]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-sm font-medium text-[#141413] dark:text-[#f4f3ee]">
                  Voting Siang
                </span>
                <div className="flex gap-1.5">
                  {(['timed', 'untimed'] as const).map((mode) => {
                    const active = state.settings.dayVoteMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          onUpdateSettings({ ...state.settings, dayVoteMode: mode })
                        }
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#141413] text-[#faf9f6] dark:bg-[#f4f3ee] dark:text-[#0d0d0c]'
                            : 'border border-[#e5e2dc] dark:border-[#2a2a26] text-[#57534e] dark:text-[#a8a29e]'
                        } disabled:opacity-60`}
                      >
                        {mode === 'timed' ? 'Timed (Batas Waktu)' : 'Untimed (Bebas)'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {state.settings.dayVoteMode === 'timed' ? (
                <div className="flex flex-wrap gap-2 mt-2">
                  {[45, 60, 90, 120].map((sec) => {
                    const active = state.settings.dayDurationSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          onUpdateSettings({ ...state.settings, dayDurationSec: sec })
                        }
                        className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                          active
                            ? 'bg-[#1d4ed8] dark:bg-[#3b82f6] text-white'
                            : 'border border-[#e5e2dc] dark:border-[#2a2a26] bg-[#faf9f6] dark:bg-[#0d0d0c] text-[#57534e] dark:text-[#a8a29e]'
                        } disabled:opacity-60`}
                      >
                        {sec} detik
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#78716c] dark:text-[#a8a29e] mt-1.5">
                  Voting menunggu semua pemain memilih atau hingga Host menutup sesi voting.
                </p>
              )}
            </div>
          </div>

          {/* Tombol Mulai Game */}
          {isHost ? (
            <div>
              {totalRoles !== totalPlayers && (
                <p className="mb-2 text-xs text-red-600 dark:text-red-400">
                  Jumlah total peran ({totalRoles}) harus sama dengan jumlah pemain ({totalPlayers}).
                </p>
              )}
              <button
                type="button"
                disabled={!canStart}
                onClick={onStartMatch}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb] text-white font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                Bagikan Peran &amp; Mulai Game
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
