import {
  RoleComposition,
  UndercoverAction,
  UndercoverGameState,
  UndercoverPlayer,
  UndercoverRole,
  WordPairEntry,
} from './types';
import { drawNextWordPair } from './wordService';

// ============================================================================
// MESIN STATE GAME UNDERCOVER (HOSTLESS / HOST-AUTHORITATIVE ENGINE)
// ============================================================================
// Seluruh mutasi state bersifat murni (pure functions) sehingga mudah diuji
// dan dijalankan baik di mode P2P (WebRTC / PeerJS) maupun Simulasi Lokal.
// ============================================================================

export const ROLE_LABELS: Record<UndercoverRole, string> = {
  civilian: 'Civilian',
  undercover: 'Undercover',
  mr_white: 'Mr. White',
};

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Menghitung komposisi peran default yang valid sesuai aturan:
 * - Mr. White HANYA aktif jika total pemain >= 6 (3–5 pemain -> Mr. White = 0).
 * - Undercover + Mr. White < Civilian.
 */
export function buildDefaultRoleComposition(playerCount: number): RoleComposition {
  const count = Math.max(3, playerCount);

  if (count < 6) {
    // 3–5 pemain: Mr. White wajib 0
    const undercover = count >= 5 ? 2 : 1;
    const civilian = count - undercover;
    return {
      civilian,
      undercover,
      mrWhite: 0,
    };
  }

  // >= 6 pemain: aktifkan 1 Mr. White secara default
  const mrWhite = 1;
  const undercover = count >= 8 ? 2 : 1;
  const civilian = Math.max(undercover + mrWhite + 1, count - undercover - mrWhite);

  // Pastikan jumlah tepat sama dengan count dan Undercover + Mr. White < Civilian
  let adjustedUndercover = undercover;
  let adjustedCivilian = count - adjustedUndercover - mrWhite;
  while (adjustedUndercover + mrWhite >= adjustedCivilian && adjustedUndercover > 0) {
    adjustedUndercover -= 1;
    adjustedCivilian = count - adjustedUndercover - mrWhite;
  }

  return {
    civilian: adjustedCivilian || civilian,
    undercover: adjustedUndercover,
    mrWhite,
  };
}

/** Normalisasi komposisi peran agar selalu mematuhi aturan Mr. White >= 6 pemain */
export function sanitizeRoleComposition(
  comp: RoleComposition,
  playerCount: number
): RoleComposition {
  const mrWhite = playerCount < 6 ? 0 : Math.max(0, comp.mrWhite);
  const undercover = Math.max(0, comp.undercover);
  const civilian = Math.max(0, comp.civilian);
  return { civilian, undercover, mrWhite };
}

export function validateRoleComposition(
  comp: RoleComposition,
  playerCount: number
): { valid: boolean; message: string | null } {
  const totalRoles = comp.civilian + comp.undercover + comp.mrWhite;
  const infiltrators = comp.undercover + comp.mrWhite;

  if (playerCount < 3) {
    return { valid: false, message: 'Minimal 3 pemain untuk memulai permainan.' };
  }
  if (playerCount < 6 && comp.mrWhite > 0) {
    return { valid: false, message: 'Mr. White membutuhkan minimal 6 pemain.' };
  }
  if (totalRoles !== playerCount) {
    return {
      valid: false,
      message: `Total peran (${totalRoles}) harus sama dengan jumlah pemain (${playerCount}).`,
    };
  }
  if (infiltrators < 1) {
    return {
      valid: false,
      message: 'Harus ada minimal 1 Undercover atau Mr. White.',
    };
  }
  if (infiltrators >= comp.civilian) {
    return {
      valid: false,
      message: 'Jumlah Undercover + Mr. White harus lebih kecil dari Civilian.',
    };
  }
  return { valid: true, message: null };
}

export function createInitialUndercoverState(
  roomCode: string,
  hostPlayer: Pick<UndercoverPlayer, 'id' | 'peerId' | 'name'>
): UndercoverGameState {
  const initialPlayers: UndercoverPlayer[] = [
    {
      id: hostPlayer.id,
      peerId: hostPlayer.peerId,
      name: hostPlayer.name,
      role: null,
      word: null,
      alive: true,
      isBot: false,
      speakingOrder: 1,
    },
  ];

  return {
    roomCode,
    stateVersion: 1,
    hostId: hostPlayer.id,
    phase: 'LOBBY',
    round: 0,
    settings: {
      category: 'Semua',
      level: 'Semua',
      roleComposition: buildDefaultRoleComposition(3),
    },
    players: initialPlayers,
    activeWordPair: null,
    speakingOrderIds: [],
    votes: {},
    announcement: '',
    lastElimination: null,
    pendingMrWhiteId: null,
    winner: null,
    winReason: null,
    usedWordIds: [],
  };
}

/**
 * RANDOM HOST FAILOVER:
 * Jika perangkat yang bertindak sebagai Host tereliminasi di tengah game,
 * hak kendali Host otomatis berpindah secara acak ke salah satu pemain yang
 * masih hidup (diutamakan pemain manusia non-bot jika ada).
 */
export function applyRandomHostFailover(
  state: UndercoverGameState,
  logs: string[]
): UndercoverGameState {
  const currentHost = state.players.find((p) => p.id === state.hostId);
  if (currentHost && currentHost.alive) {
    return state;
  }

  const livingHumans = state.players.filter((p) => p.alive && !p.isBot);
  const livingAll = state.players.filter((p) => p.alive);
  const candidates = livingHumans.length > 0 ? livingHumans : livingAll;

  if (candidates.length === 0) return state;

  const nextHost = candidates[Math.floor(Math.random() * candidates.length)];
  logs.push(`Kendali Host otomatis berpindah ke ${nextHost.name}.`);

  return {
    ...state,
    hostId: nextHost.id,
  };
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Evaluasi Kondisi Menang:
 * - Civilian menang: seluruh Undercover dan Mr. White tereliminasi.
 * - Undercover / Mr. White menang: jumlah (Undercover + Mr. White) >= Civilian yang tersisa.
 */
export function evaluateWinCondition(
  state: UndercoverGameState,
  extraLog?: string
): UndercoverGameState {
  const alive = state.players.filter((p) => p.alive);
  const aliveCivilians = alive.filter((p) => p.role === 'civilian').length;
  const aliveUndercover = alive.filter((p) => p.role === 'undercover').length;
  const aliveMrWhite = alive.filter((p) => p.role === 'mr_white').length;
  const aliveInfiltrators = aliveUndercover + aliveMrWhite;

  if (aliveInfiltrators === 0) {
    return {
      ...state,
      phase: 'GAME_OVER',
      winner: 'civilian',
      winReason: 'Seluruh Undercover dan Mr. White telah berhasil dieliminasi!',
      announcement: extraLog || state.announcement,
      pendingMrWhiteId: null,
    };
  }

  if (aliveInfiltrators >= aliveCivilians) {
    const winnerTeam: 'undercover' | 'mr_white' =
      aliveUndercover > 0 ? 'undercover' : 'mr_white';
    const reason =
      aliveUndercover > 0 && aliveMrWhite > 0
        ? 'Jumlah Undercover & Mr. White sudah menyamai atau melebihi Civilian yang tersisa.'
        : aliveUndercover > 0
          ? 'Jumlah Undercover sudah menyamai atau melebihi Civilian yang tersisa.'
          : 'Jumlah Mr. White sudah menyamai atau melebihi Civilian yang tersisa.';

    return {
      ...state,
      phase: 'GAME_OVER',
      winner: winnerTeam,
      winReason: reason,
      announcement: extraLog || state.announcement,
      pendingMrWhiteId: null,
    };
  }

  return state;
}

/** Memulai ronde baru (bisa dari Lobby atau langsung dari layar Akhir Ronde) */
export function startUndercoverRound(
  state: UndercoverGameState,
  allWords: WordPairEntry[]
): UndercoverGameState {
  const playerCount = state.players.length;
  const comp = sanitizeRoleComposition(state.settings.roleComposition, playerCount);
  const validation = validateRoleComposition(comp, playerCount);

  if (!validation.valid) {
    return state;
  }

  // 1. Ambil pasangan kata baru via Shuffle Bag + Flip Pair
  const drawn = drawNextWordPair(
    allWords,
    state.settings.category,
    state.settings.level,
    state.usedWordIds
  );

  // 2. Bangun dan acak dek peran (Civilian, Undercover, Mr. White)
  const roleDeck: UndercoverRole[] = [];
  for (let i = 0; i < comp.civilian; i++) roleDeck.push('civilian');
  for (let i = 0; i < comp.undercover; i++) roleDeck.push('undercover');
  for (let i = 0; i < comp.mrWhite; i++) roleDeck.push('mr_white');
  const shuffledRoles = shuffleArray(roleDeck);

  // 3. Bagikan peran & kata rahasia ke pemain
  let assignedPlayers: UndercoverPlayer[] = state.players.map((p, idx) => {
    const role = shuffledRoles[idx];
    const word =
      role === 'civilian'
        ? drawn.civilianWord
        : role === 'undercover'
          ? drawn.undercoverWord
          : null;
    return {
      ...p,
      role,
      word,
      alive: true,
      speakingOrder: idx + 1,
    };
  });

  // 4. Acak urutan bicara — ATURAN WAJIB: Mr. White tidak boleh mendapat urutan bicara #1
  let orderedIds = shuffleArray(assignedPlayers.map((p) => p.id));
  const firstPlayer = assignedPlayers.find((p) => p.id === orderedIds[0]);
  if (firstPlayer?.role === 'mr_white') {
    const swapIdx = orderedIds.findIndex((id) => {
      const candidate = assignedPlayers.find((p) => p.id === id);
      return candidate && candidate.role !== 'mr_white';
    });
    if (swapIdx > 0) {
      [orderedIds[0], orderedIds[swapIdx]] = [orderedIds[swapIdx], orderedIds[0]];
    }
  }

  const orderMap = new Map<string, number>();
  orderedIds.forEach((id, idx) => orderMap.set(id, idx + 1));
  assignedPlayers = assignedPlayers.map((p) => ({
    ...p,
    speakingOrder: orderMap.get(p.id) || 1,
  }));

  return {
    ...state,
    stateVersion: state.stateVersion + 1,
    phase: 'DISCUSSION',
    round: state.round + 1,
    settings: {
      ...state.settings,
      roleComposition: comp,
    },
    players: assignedPlayers,
    activeWordPair: {
      id: drawn.entry.id,
      category: drawn.entry.category,
      level: drawn.entry.level,
      civilianWord: drawn.civilianWord,
      undercoverWord: drawn.undercoverWord,
    },
    speakingOrderIds: orderedIds,
    votes: {},
    announcement:
      'Lihat kata rahasia masing-masing lalu berdiskusi secara langsung sesuai urutan bicara.',
    lastElimination: null,
    pendingMrWhiteId: null,
    winner: null,
    winReason: null,
    usedWordIds: drawn.nextUsedIds,
  };
}

/** Masuk ke fase Voting (tanpa timer) */
export function enterVotingPhase(state: UndercoverGameState): UndercoverGameState {
  if (state.phase !== 'DISCUSSION' && state.phase !== 'ELIMINATION_RESULT') {
    return state;
  }
  return {
    ...state,
    stateVersion: state.stateVersion + 1,
    phase: 'VOTING',
    votes: {},
    lastElimination: null,
    announcement: 'Pilih 1 pemain untuk dieliminasi. Pilihan dirahasiakan sampai semua selesai.',
  };
}

/** Melanjutkan kembali ke fase Diskusi setelah melihat hasil eliminasi */
export function continueToDiscussion(state: UndercoverGameState): UndercoverGameState {
  if (state.phase !== 'ELIMINATION_RESULT') return state;
  return {
    ...state,
    stateVersion: state.stateVersion + 1,
    phase: 'DISCUSSION',
    votes: {},
    announcement: 'Lanjutkan diskusi untuk putaran berikutnya, lalu mulai voting saat siap.',
  };
}

export function areAllVotesCast(state: UndercoverGameState): boolean {
  if (state.phase !== 'VOTING') return false;
  const alive = state.players.filter((p) => p.alive);
  return alive.length > 0 && alive.every((p) => Boolean(state.votes[p.id]));
}

/** Resolusi Hasil Voting (Tanpa Timer; Tie -> kembali ke Diskusi tanpa eliminasi) */
export function resolveVoting(state: UndercoverGameState): UndercoverGameState {
  if (state.phase !== 'VOTING') return state;

  const alivePlayers = state.players.filter((p) => p.alive);
  const voteCounts: Record<string, number> = {};

  for (const voter of alivePlayers) {
    const targetId = state.votes[voter.id];
    if (targetId && alivePlayers.some((p) => p.id === targetId)) {
      voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
    }
  }

  let maxVotes = 0;
  let topTargets: string[] = [];
  for (const [targetId, count] of Object.entries(voteCounts)) {
    if (count > maxVotes) {
      maxVotes = count;
      topTargets = [targetId];
    } else if (count === maxVotes) {
      topTargets.push(targetId);
    }
  }

  // Tidak ada suara masuk atau hasil vote seri (tie) -> tidak ada yang tereliminasi
  if (maxVotes === 0 || topTargets.length !== 1) {
    const tieNames = topTargets
      .map((id) => state.players.find((p) => p.id === id)?.name)
      .filter(Boolean)
      .join(', ');

    const msg =
      maxVotes === 0
        ? 'Belum ada suara yang masuk. Kembali ke diskusi.'
        : `Voting seri antara ${tieNames} (${maxVotes} suara). Tidak ada pemain yang tereliminasi — silakan diskusi atau voting ulang.`;

    return {
      ...state,
      stateVersion: state.stateVersion + 1,
      phase: 'DISCUSSION',
      votes: {},
      lastElimination: null,
      announcement: msg,
    };
  }

  const eliminatedId = topTargets[0];
  const victim = state.players.find((p) => p.id === eliminatedId);
  if (!victim || !victim.role) return state;

  const logs: string[] = [`${victim.name} tereliminasi dengan ${maxVotes} suara.`];
  const nextPlayers = state.players.map((p) =>
    p.id === victim.id ? { ...p, alive: false } : p
  );

  let nextState: UndercoverGameState = {
    ...state,
    stateVersion: state.stateVersion + 1,
    players: nextPlayers,
    lastElimination: {
      playerId: victim.id,
      playerName: victim.name,
      role: victim.role,
      voteCounts,
      receivedVotes: maxVotes,
    },
  };

  // Cek Random Host Failover jika Host yang tereliminasi
  nextState = applyRandomHostFailover(nextState, logs);

  // Jika yang tereliminasi adalah Mr. White -> beri kesempatan menebak kata Civilian!
  if (victim.role === 'mr_white') {
    logs.push(`${victim.name} adalah Mr. White! Beri kesempatan menebak kata Civilian.`);
    return {
      ...nextState,
      phase: 'MR_WHITE_GUESS',
      pendingMrWhiteId: victim.id,
      announcement: logs.join(' '),
    };
  }

  // Selain Mr. White: cek apakah game sudah selesai
  const evaluated = evaluateWinCondition(nextState, logs.join(' '));
  if (evaluated.phase === 'GAME_OVER') {
    return evaluated;
  }

  return {
    ...nextState,
    phase: 'ELIMINATION_RESULT',
    announcement: logs.join(' '),
  };
}

/** Verifikasi tebakan Mr. White saat tereliminasi (case-insensitive & trim) */
export function resolveMrWhiteGuess(
  state: UndercoverGameState,
  guess: string
): UndercoverGameState {
  if (state.phase !== 'MR_WHITE_GUESS' || !state.pendingMrWhiteId) return state;

  const mrWhite = state.players.find((p) => p.id === state.pendingMrWhiteId);
  const cleanedGuess = guess.trim().toLowerCase();
  const actualWord = (state.activeWordPair?.civilianWord || '').trim().toLowerCase();
  const isCorrect = cleanedGuess.length > 0 && actualWord.length > 0 && cleanedGuess === actualWord;

  if (isCorrect) {
    return {
      ...state,
      stateVersion: state.stateVersion + 1,
      phase: 'GAME_OVER',
      pendingMrWhiteId: null,
      winner: 'mr_white',
      winReason: `${mrWhite?.name || 'Mr. White'} berhasil menebak kata Civilian ("${state.activeWordPair?.civilianWord}")!`,
      announcement: `Tebakan tepat! Mr. White menang.`,
    };
  }

  const failMessage = `${mrWhite?.name || 'Mr. White'} menebak "${guess.trim() || '-'}" — salah!`;
  const nextState: UndercoverGameState = {
    ...state,
    stateVersion: state.stateVersion + 1,
    pendingMrWhiteId: null,
    lastElimination: state.lastElimination
      ? {
          ...state.lastElimination,
          mrWhiteGuessFailed: true,
          mrWhiteLastGuess: guess.trim(),
        }
      : null,
    announcement: failMessage,
  };

  const evaluated = evaluateWinCondition(nextState, failMessage);
  if (evaluated.phase === 'GAME_OVER') {
    return evaluated;
  }

  return {
    ...nextState,
    phase: 'ELIMINATION_RESULT',
  };
}

/** Memproses aksi pemain secara idempoten di perangkat Host */
export function applyUndercoverAction(
  state: UndercoverGameState,
  action: UndercoverAction
): UndercoverGameState {
  switch (action.type) {
    case 'JOIN_REQUEST': {
      if (state.phase !== 'LOBBY') return state;
      const existing = state.players.find((p) => p.id === action.player.id);
      if (existing) {
        return {
          ...state,
          stateVersion: state.stateVersion + 1,
          players: state.players.map((p) =>
            p.id === action.player.id
              ? { ...p, peerId: action.player.peerId, name: action.player.name }
              : p
          ),
        };
      }
      const nextPlayers: UndercoverPlayer[] = [
        ...state.players,
        {
          id: action.player.id,
          peerId: action.player.peerId,
          name: action.player.name,
          role: null,
          word: null,
          alive: true,
          isBot: false,
          speakingOrder: state.players.length + 1,
        },
      ];
      return {
        ...state,
        stateVersion: state.stateVersion + 1,
        players: nextPlayers,
        settings: {
          ...state.settings,
          roleComposition: buildDefaultRoleComposition(nextPlayers.length),
        },
      };
    }

    case 'LEAVE_ROOM': {
      if (state.phase !== 'LOBBY') return state;
      const nextPlayers = state.players.filter((p) => p.id !== action.playerId);
      if (nextPlayers.length === state.players.length) return state;
      return {
        ...state,
        stateVersion: state.stateVersion + 1,
        players: nextPlayers,
        settings: {
          ...state.settings,
          roleComposition: buildDefaultRoleComposition(Math.max(3, nextPlayers.length)),
        },
      };
    }

    case 'CAST_VOTE': {
      if (state.phase !== 'VOTING') return state;
      const voter = state.players.find((p) => p.id === action.playerId);
      const target = state.players.find((p) => p.id === action.targetId);
      if (!voter || !voter.alive || !target || !target.alive || voter.id === target.id) {
        return state;
      }

      const updated: UndercoverGameState = {
        ...state,
        stateVersion: state.stateVersion + 1,
        votes: {
          ...state.votes,
          [voter.id]: target.id,
        },
      };
      return areAllVotesCast(updated) ? resolveVoting(updated) : updated;
    }

    case 'MR_WHITE_GUESS_SUBMIT': {
      if (state.phase !== 'MR_WHITE_GUESS') return state;
      if (state.pendingMrWhiteId !== action.playerId) return state;
      return resolveMrWhiteGuess(state, action.guess);
    }

    default:
      return state;
  }
}

/**
 * Helper Simulasi Lokal: Mengisi aksi otomatis untuk bot simulasi agar pengguna
 * tetap bisa mengetes alur Undercover lengkap dari satu perangkat.
 */
export function runBotActionsForUndercoverPhase(
  state: UndercoverGameState
): UndercoverGameState {
  let current = state;

  if (current.phase === 'VOTING') {
    const alive = current.players.filter((p) => p.alive);
    for (const bot of alive.filter((p) => p.isBot)) {
      if (!current.votes[bot.id]) {
        const candidates = alive.filter((p) => p.id !== bot.id);
        if (candidates.length === 0) continue;
        const target = candidates[Math.floor(Math.random() * candidates.length)];
        current = applyUndercoverAction(current, {
          type: 'CAST_VOTE',
          playerId: bot.id,
          targetId: target.id,
        });
      }
      if (current.phase !== 'VOTING') break;
    }
    return current;
  }

  return current;
}
