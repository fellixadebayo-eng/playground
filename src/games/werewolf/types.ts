// ============================================================================
// TIPE DATA & MODEL STATE — GAME WEREWOLF (FELLIX'S PLAYGROUND)
// ============================================================================

export type Role = 'werewolf' | 'villager' | 'guardian' | 'seer' | 'hunter';

export type GamePhase =
  | 'LOBBY'
  | 'ROLE_REVEAL'
  | 'NIGHT'
  | 'HUNTER_REVENGE'
  | 'DAY'
  | 'GAME_OVER';

export type DayVoteMode = 'timed' | 'untimed';
export type ConnectionMode = 'p2p' | 'local';

export interface RoleComposition {
  werewolf: number;
  guardian: number;
  seer: number;
  hunter: number;
  villager: number;
}

export interface RoomSettings {
  nightDurationSec: number;
  dayVoteMode: DayVoteMode;
  dayDurationSec: number;
  hunterDurationSec: number;
  roleComposition: RoleComposition;
}

export interface Player {
  id: string;
  /** PeerJS ID unik untuk koneksi langsung antar perangkat */
  peerId: string;
  name: string;
  role: Role | null;
  alive: boolean;
  ready: boolean;
  isBot: boolean;
  eliminatedBy?: 'werewolf' | 'vote' | 'hunter' | null;
}

export interface SeerInspection {
  round: number;
  targetId: string;
  targetName: string;
  isWerewolf: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  round: number;
  timestamp: number;
  channel: 'werewolf' | 'day';
  isPreset?: boolean;
}

export interface NightActionsState {
  /** Map playerId -> targetId atau 'NO_KILL' */
  werewolfVotes: Record<string, string>;
  /** Map guardianId -> targetId atau 'SKIP' */
  guardianTargets: Record<string, string>;
  /** Map seerId -> targetId atau 'SKIP' */
  seerTargets: Record<string, string>;
}

export interface WerewolfGameState {
  roomCode: string;
  stateVersion: number;
  hostId: string;
  phase: GamePhase;
  round: number;
  /** Timestamp epoch (ms) kapan timer fase berakhir, atau null jika untimed */
  phaseEndsAt: number | null;
  settings: RoomSettings;
  players: Player[];
  nightActions: NightActionsState;
  /** Hasil penerawangan pribadi milik masing-masing Seer */
  seerHistory: Record<string, SeerInspection[]>;
  /** Map voterId -> targetId atau 'SKIP' */
  dayVotes: Record<string, string>;
  /** Pesan pengumuman ringkasan malam / siang */
  announcement: string;
  /** ID Hunter yang baru tereliminasi & sedang memilih target balas dendam */
  pendingHunterId: string | null;
  /** Fase tujuan setelah Hunter Revenge selesai */
  hunterNextPhase: 'DAY' | 'NIGHT' | null;
  /** Chat koordinasi khusus Werewolf saat malam */
  werewolfChat: ChatMessage[];
  /** Chat / Quick-Chat di fase siang */
  dayChat: ChatMessage[];
  /** Pemenang permainan jika phase === 'GAME_OVER' */
  winner: 'citizens' | 'werewolves' | null;
  winReason: string | null;
}

/** Aksi yang dikirim dari perangkat pemain ke perangkat Host aktif */
export type PlayerAction =
  | { type: 'JOIN_REQUEST'; player: Pick<Player, 'id' | 'peerId' | 'name'> }
  | { type: 'LEAVE_ROOM'; playerId: string }
  | { type: 'MARK_READY'; playerId: string }
  | { type: 'NIGHT_WEREWOLF_VOTE'; playerId: string; targetId: string }
  | { type: 'NIGHT_GUARDIAN_PROTECT'; playerId: string; targetId: string }
  | { type: 'NIGHT_SEER_INSPECT'; playerId: string; targetId: string }
  | { type: 'WEREWOLF_CHAT_SEND'; playerId: string; text: string; isPreset?: boolean }
  | { type: 'DAY_QUICK_CHAT'; playerId: string; text: string; isPreset?: boolean }
  | { type: 'DAY_VOTE'; playerId: string; targetId: string }
  | { type: 'HUNTER_REVENGE_SHOT'; playerId: string; targetId: string | 'SKIP' };

export type PeerEnvelope =
  | { kind: 'STATE_SYNC'; state: WerewolfGameState }
  | { kind: 'ACTION'; action: PlayerAction };
