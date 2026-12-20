// ============================================================================
// TIPE DATA & MODEL STATE — GAME UNDERCOVER (FELLIX'S PLAYGROUND)
// ============================================================================

export type UndercoverRole = 'civilian' | 'undercover' | 'mr_white';

export type UndercoverLevel = 'easy' | 'medium' | 'hard';

export type UndercoverPhase =
  | 'LOBBY'
  | 'DISCUSSION'
  | 'VOTING'
  | 'ELIMINATION_RESULT'
  | 'MR_WHITE_GUESS'
  | 'GAME_OVER';

export type ConnectionMode = 'p2p' | 'local';

export interface WordPairEntry {
  id: string | number;
  category: string;
  level: UndercoverLevel;
  pair: [string, string];
}

export interface RoleComposition {
  civilian: number;
  undercover: number;
  mrWhite: number;
}

export interface UndercoverSettings {
  /** 'Semua' atau nama kategori dinamis dari Google Sheets / fallback */
  category: string;
  /** 'Semua' | 'easy' | 'medium' | 'hard' */
  level: 'Semua' | UndercoverLevel;
  roleComposition: RoleComposition;
}

export interface UndercoverPlayer {
  id: string;
  /** PeerJS ID unik untuk koneksi langsung antar perangkat */
  peerId: string;
  name: string;
  role: UndercoverRole | null;
  /** Kata rahasia milik pemain (null untuk Mr. White) */
  word: string | null;
  alive: boolean;
  isBot: boolean;
  /** Urutan bicara acak (1 = pertama). Mr. White dijamin tidak pernah bernilai 1 */
  speakingOrder: number;
}

export interface EliminationSummary {
  playerId: string;
  playerName: string;
  role: UndercoverRole;
  /** Tally suara final (ditampilkan setelah voting selesai / ditutup) */
  voteCounts: Record<string, number>;
  /** Jumlah suara yang memilih pemain ini */
  receivedVotes: number;
  /** True jika Mr. White baru saja menebak salah */
  mrWhiteGuessFailed?: boolean;
  mrWhiteLastGuess?: string;
}

export interface UndercoverGameState {
  roomCode: string;
  stateVersion: number;
  hostId: string;
  phase: UndercoverPhase;
  round: number;
  settings: UndercoverSettings;
  players: UndercoverPlayer[];
  /** Pasangan kata aktif setelah proses Flip Pair */
  activeWordPair: {
    id: string | number;
    category: string;
    level: UndercoverLevel;
    civilianWord: string;
    undercoverWord: string;
  } | null;
  /** Urutan ID pemain untuk giliran bicara (Mr. White tidak pernah di indeks 0) */
  speakingOrderIds: string[];
  /** Peta voterId -> targetId (hanya status sudah/belum yang dibuka sebelum semua selesai) */
  votes: Record<string, string>;
  /** Ringkasan hasil voting / diskusi terbaru */
  announcement: string;
  /** Data pemain yang baru saja tereliminasi untuk layar Hasil Eliminasi */
  lastElimination: EliminationSummary | null;
  /** ID Mr. White yang sedang diberi kesempatan menebak kata Civilian */
  pendingMrWhiteId: string | null;
  /** Pemenang ronde jika phase === 'GAME_OVER' */
  winner: 'civilian' | 'undercover' | 'mr_white' | null;
  winReason: string | null;
  /** Riwayat pasangan kata yang sudah terpakai untuk Shuffle Bag (di sisi Host) */
  usedWordIds: string[];
}

/** Aksi yang dikirim dari perangkat pemain ke perangkat Host aktif */
export type UndercoverAction =
  | { type: 'JOIN_REQUEST'; player: Pick<UndercoverPlayer, 'id' | 'peerId' | 'name'> }
  | { type: 'LEAVE_ROOM'; playerId: string }
  | { type: 'CAST_VOTE'; playerId: string; targetId: string }
  | { type: 'MR_WHITE_GUESS_SUBMIT'; playerId: string; guess: string };

export type UndercoverPeerEnvelope =
  | { kind: 'STATE_SYNC'; state: UndercoverGameState }
  | { kind: 'ACTION'; action: UndercoverAction };
