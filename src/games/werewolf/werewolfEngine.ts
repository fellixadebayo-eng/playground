import {
  ChatMessage,
  Player,
  PlayerAction,
  Role,
  RoomSettings,
  WerewolfGameState,
} from './types';
import { buildDefaultRoleComposition, getTotalRoles } from './constants';

// ============================================================================
// MESIN STATE GAME WEREWOLF (HOSTLESS / HOST-AUTHORITATIVE ENGINE)
// ============================================================================
// Seluruh mutasi state bersifat murni (pure functions) sehingga dapat
// dijalankan langsung di perangkat Host (WebRTC PeerJS) maupun dalam mode
// simulasi lokal tanpa database.
// ============================================================================

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function createInitialWerewolfState(
  roomCode: string,
  hostPlayer: Pick<Player, 'id' | 'peerId' | 'name'>
): WerewolfGameState {
  const initialPlayers: Player[] = [
    {
      id: hostPlayer.id,
      peerId: hostPlayer.peerId,
      name: hostPlayer.name,
      role: null,
      alive: true,
      ready: false,
      isBot: false,
      eliminatedBy: null,
    },
  ];

  const defaultSettings: RoomSettings = {
    nightDurationSec: 45,
    dayVoteMode: 'timed',
    dayDurationSec: 60,
    hunterDurationSec: 30,
    roleComposition: buildDefaultRoleComposition(3),
  };

  return {
    roomCode,
    stateVersion: 1,
    hostId: hostPlayer.id,
    phase: 'LOBBY',
    round: 0,
    phaseEndsAt: null,
    settings: defaultSettings,
    players: initialPlayers,
    nightActions: {
      werewolfVotes: {},
      guardianTargets: {},
      seerTargets: {},
    },
    seerHistory: {},
    dayVotes: {},
    announcement: '',
    pendingHunterId: null,
    hunterNextPhase: null,
    werewolfChat: [],
    dayChat: [],
    winner: null,
    winReason: null,
  };
}

/**
 * RANDOM HOST FAILOVER:
 * Jika pemain yang bertindak sebagai Host tereliminasi di tengah permainan,
 * hak kendali Host otomatis berpindah secara acak ke salah satu pemain yang
 * masih hidup (diutamakan pemain manusia non-bot jika ada) agar game tidak putus.
 */
export function applyRandomHostFailover(
  state: WerewolfGameState,
  logs: string[]
): WerewolfGameState {
  const currentHost = state.players.find((p) => p.id === state.hostId);
  if (currentHost && currentHost.alive) {
    return state;
  }

  const livingHumans = state.players.filter((p) => p.alive && !p.isBot);
  const livingAll = state.players.filter((p) => p.alive);
  const candidates = livingHumans.length > 0 ? livingHumans : livingAll;

  if (candidates.length === 0) {
    return state;
  }

  const nextHost = candidates[Math.floor(Math.random() * candidates.length)];
  logs.push(`Kendali Host otomatis berpindah secara acak ke ${nextHost.name}.`);

  return {
    ...state,
    hostId: nextHost.id,
  };
}

/** Evaluasi Kondisi Menang:
 * - Warga menang jika semua Werewolf tereliminasi.
 * - Werewolf menang jika jumlah Werewolf >= jumlah pihak Warga yang tersisa.
 */
export function evaluateWinCondition(state: WerewolfGameState): WerewolfGameState {
  const alivePlayers = state.players.filter((p) => p.alive);
  const aliveWolves = alivePlayers.filter((p) => p.role === 'werewolf').length;
  const aliveCitizens = alivePlayers.filter((p) => p.role !== 'werewolf').length;

  if (aliveWolves === 0) {
    return {
      ...state,
      phase: 'GAME_OVER',
      phaseEndsAt: null,
      winner: 'citizens',
      winReason: 'Seluruh Werewolf telah berhasil dieliminasi oleh warga.',
    };
  }

  if (aliveWolves >= aliveCitizens) {
    return {
      ...state,
      phase: 'GAME_OVER',
      phaseEndsAt: null,
      winner: 'werewolves',
      winReason:
        'Jumlah Werewolf sudah sama dengan atau melampaui jumlah warga yang tersisa.',
    };
  }

  return state;
}

/** Mengacak & membagikan 5 peran inti ke seluruh pemain lalu masuk ke Secret Reveal */
export function startMatch(state: WerewolfGameState): WerewolfGameState {
  const totalPlayers = state.players.length;
  const totalRoles = getTotalRoles(state.settings.roleComposition);

  if (totalPlayers < 3 || totalRoles !== totalPlayers || state.settings.roleComposition.werewolf < 1) {
    return state;
  }

  const deck: Role[] = [];
  const { werewolf, guardian, seer, hunter, villager } = state.settings.roleComposition;
  for (let i = 0; i < werewolf; i++) deck.push('werewolf');
  for (let i = 0; i < guardian; i++) deck.push('guardian');
  for (let i = 0; i < seer; i++) deck.push('seer');
  for (let i = 0; i < hunter; i++) deck.push('hunter');
  for (let i = 0; i < villager; i++) deck.push('villager');

  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  const assignedPlayers: Player[] = state.players.map((player, idx) => ({
    ...player,
    role: deck[idx],
    alive: true,
    ready: player.isBot, // Pemain simulasi langsung siap saat pembagian peran
    eliminatedBy: null,
  }));

  return {
    ...state,
    stateVersion: state.stateVersion + 1,
    phase: 'ROLE_REVEAL',
    round: 1,
    phaseEndsAt: null,
    players: assignedPlayers,
    nightActions: {
      werewolfVotes: {},
      guardianTargets: {},
      seerTargets: {},
    },
    seerHistory: {},
    dayVotes: {},
    announcement: 'Periksa peran Anda secara rahasia sebelum malam pertama dimulai.',
    pendingHunterId: null,
    hunterNextPhase: null,
    werewolfChat: [],
    dayChat: [],
    winner: null,
    winReason: null,
  };
}

/** Masuk ke Fase Malam */
export function enterNightPhase(
  state: WerewolfGameState,
  roundNumber: number,
  extraAnnouncement?: string
): WerewolfGameState {
  const now = Date.now();
  return {
    ...state,
    stateVersion: state.stateVersion + 1,
    phase: 'NIGHT',
    round: roundNumber,
    phaseEndsAt: now + state.settings.nightDurationSec * 1000,
    nightActions: {
      werewolfVotes: {},
      guardianTargets: {},
      seerTargets: {},
    },
    dayVotes: {},
    pendingHunterId: null,
    hunterNextPhase: null,
    announcement:
      extraAnnouncement ||
      `Malam ke-${roundNumber} tiba. Semua peran aktif bertindak secara bersamaan.`,
  };
}

/** Masuk ke Fase Siang & Voting */
export function enterDayPhase(
  state: WerewolfGameState,
  announcement: string
): WerewolfGameState {
  const now = Date.now();
  const phaseEndsAt =
    state.settings.dayVoteMode === 'timed'
      ? now + state.settings.dayDurationSec * 1000
      : null;

  return {
    ...state,
    stateVersion: state.stateVersion + 1,
    phase: 'DAY',
    phaseEndsAt,
    dayVotes: {},
    pendingHunterId: null,
    hunterNextPhase: null,
    announcement,
  };
}

/** Mengecek apakah semua peran aktif di malam hari sudah selesai memilih */
export function areAllNightActionsComplete(state: WerewolfGameState): boolean {
  if (state.phase !== 'NIGHT') return false;
  const alive = state.players.filter((p) => p.alive);

  const wolvesDone = alive
    .filter((p) => p.role === 'werewolf')
    .every((p) => Boolean(state.nightActions.werewolfVotes[p.id]));
  const guardiansDone = alive
    .filter((p) => p.role === 'guardian')
    .every((p) => Boolean(state.nightActions.guardianTargets[p.id]));
  const seersDone = alive
    .filter((p) => p.role === 'seer')
    .every((p) => Boolean(state.nightActions.seerTargets[p.id]));

  return wolvesDone && guardiansDone && seersDone;
}

/** Resolusi Fase Malam (Tie-Skip / No-Kill, Proteksi Guardian, Trigger Hunter) */
export function resolveNightPhase(state: WerewolfGameState): WerewolfGameState {
  if (state.phase !== 'NIGHT') return state;

  const alivePlayers = state.players.filter((p) => p.alive);
  const aliveWolves = alivePlayers.filter((p) => p.role === 'werewolf');
  const aliveGuardians = alivePlayers.filter((p) => p.role === 'guardian');

  // 1. Hitung suara Werewolf (pemain yang belum memilih otomatis menjadi NO_KILL)
  const tally: Record<string, number> = {};
  for (const wolf of aliveWolves) {
    const choice = state.nightActions.werewolfVotes[wolf.id] || 'NO_KILL';
    tally[choice] = (tally[choice] || 0) + 1;
  }

  let maxVotes = 0;
  let topChoices: string[] = [];
  for (const [choice, count] of Object.entries(tally)) {
    if (count > maxVotes) {
      maxVotes = count;
      topChoices = [choice];
    } else if (count === maxVotes) {
      topChoices.push(choice);
    }
  }

  // Jika seri (tie) atau memilih NO_KILL -> tidak ada korban
  const chosenKillId =
    topChoices.length === 1 && topChoices[0] !== 'NO_KILL' ? topChoices[0] : null;

  // 2. Kumpulkan perlindungan Guardian
  const protectedIds = new Set<string>();
  for (const guardian of aliveGuardians) {
    const target = state.nightActions.guardianTargets[guardian.id];
    if (target && target !== 'SKIP') {
      protectedIds.add(target);
    }
  }

  // 3. Terapkan hasil malam
  const logs: string[] = [];
  let nextPlayers = state.players;
  let eliminatedVictim: Player | null = null;

  if (!chosenKillId) {
    logs.push(
      'Malam berlangsung damai — tidak ada korban jiwa (Werewolf memilih No-Kill atau suara seri).'
    );
  } else if (protectedIds.has(chosenKillId)) {
    logs.push(
      'Malam berlangsung damai — serangan Werewolf berhasil digagalkan oleh Guardian.'
    );
  } else {
    const victim = state.players.find((p) => p.id === chosenKillId && p.alive) || null;
    if (victim) {
      eliminatedVictim = victim;
      nextPlayers = state.players.map((p) =>
        p.id === victim.id ? { ...p, alive: false, eliminatedBy: 'werewolf' } : p
      );
      logs.push(`${victim.name} ditemukan gugur di malam ke-${state.round}.`);
    }
  }

  let nextState: WerewolfGameState = {
    ...state,
    players: nextPlayers,
  };

  // Cek Random Host Failover jika Host yang tereliminasi
  nextState = applyRandomHostFailover(nextState, logs);

  // Jika korban malam adalah Hunter, picu fase Hunter Revenge sebelum masuk Siang
  if (eliminatedVictim && eliminatedVictim.role === 'hunter') {
    const hasLivingTargets = nextState.players.some(
      (p) => p.alive && p.id !== eliminatedVictim!.id
    );
    if (hasLivingTargets) {
      logs.push(
        `${eliminatedVictim.name} adalah Hunter! Memicu tembakan balasan sebelum fajar.`
      );
      return {
        ...nextState,
        stateVersion: nextState.stateVersion + 1,
        phase: 'HUNTER_REVENGE',
        phaseEndsAt: Date.now() + nextState.settings.hunterDurationSec * 1000,
        pendingHunterId: eliminatedVictim.id,
        hunterNextPhase: 'DAY',
        announcement: logs.join(' '),
      };
    }
  }

  const checked = evaluateWinCondition({
    ...nextState,
    announcement: logs.join(' '),
  });
  if (checked.phase === 'GAME_OVER') {
    return {
      ...checked,
      stateVersion: checked.stateVersion + 1,
    };
  }

  return enterDayPhase(nextState, logs.join(' '));
}

/** Mengecek apakah seluruh pemain hidup sudah memberi suara pada Voting Siang */
export function areAllDayVotesComplete(state: WerewolfGameState): boolean {
  if (state.phase !== 'DAY') return false;
  const alive = state.players.filter((p) => p.alive);
  return alive.length > 0 && alive.every((p) => Boolean(state.dayVotes[p.id]));
}

/** Resolusi Voting Siang (Tie -> tidak ada yang mati; Hunter -> Hunter Revenge) */
export function resolveDayVoting(state: WerewolfGameState): WerewolfGameState {
  if (state.phase !== 'DAY') return state;

  const alivePlayers = state.players.filter((p) => p.alive);
  const tally: Record<string, number> = {};

  for (const voter of alivePlayers) {
    const choice = state.dayVotes[voter.id] || 'SKIP';
    tally[choice] = (tally[choice] || 0) + 1;
  }

  let maxVotes = 0;
  let topChoices: string[] = [];
  for (const [choice, count] of Object.entries(tally)) {
    if (count > maxVotes) {
      maxVotes = count;
      topChoices = [choice];
    } else if (count === maxVotes) {
      topChoices.push(choice);
    }
  }

  const logs: string[] = [];
  const lynchTargetId =
    topChoices.length === 1 && topChoices[0] !== 'SKIP' ? topChoices[0] : null;

  let nextPlayers = state.players;
  let eliminatedVictim: Player | null = null;

  if (!lynchTargetId) {
    logs.push(
      'Voting siang berakhir seri atau mayoritas memilih Skip — tidak ada pemain yang dieliminasi.'
    );
  } else {
    const victim = state.players.find((p) => p.id === lynchTargetId && p.alive) || null;
    if (victim) {
      eliminatedVictim = victim;
      nextPlayers = state.players.map((p) =>
        p.id === victim.id ? { ...p, alive: false, eliminatedBy: 'vote' } : p
      );
      logs.push(`${victim.name} tereliminasi melalui voting warga.`);
    }
  }

  let nextState: WerewolfGameState = {
    ...state,
    players: nextPlayers,
  };

  // Cek Random Host Failover jika Host tereliminasi
  nextState = applyRandomHostFailover(nextState, logs);

  // Jika yang tereliminasi di siang hari adalah Hunter, picu fase Hunter Revenge
  if (eliminatedVictim && eliminatedVictim.role === 'hunter') {
    const hasLivingTargets = nextState.players.some(
      (p) => p.alive && p.id !== eliminatedVictim!.id
    );
    if (hasLivingTargets) {
      logs.push(
        `${eliminatedVictim.name} adalah Hunter! Memicu tembakan balasan sebelum malam tiba.`
      );
      return {
        ...nextState,
        stateVersion: nextState.stateVersion + 1,
        phase: 'HUNTER_REVENGE',
        phaseEndsAt: Date.now() + nextState.settings.hunterDurationSec * 1000,
        pendingHunterId: eliminatedVictim.id,
        hunterNextPhase: 'NIGHT',
        announcement: logs.join(' '),
      };
    }
  }

  const checked = evaluateWinCondition({
    ...nextState,
    announcement: logs.join(' '),
  });
  if (checked.phase === 'GAME_OVER') {
    return {
      ...checked,
      stateVersion: checked.stateVersion + 1,
    };
  }

  return enterNightPhase(nextState, state.round + 1, logs.join(' '));
}

/** Resolusi Tembakan Balasan Hunter (Hunter Revenge) */
export function resolveHunterRevenge(
  state: WerewolfGameState,
  targetId: string | 'SKIP'
): WerewolfGameState {
  if (state.phase !== 'HUNTER_REVENGE') return state;

  const hunter = state.players.find((p) => p.id === state.pendingHunterId);
  const logs: string[] = [];
  let nextPlayers = state.players;
  let revengeVictim: Player | null = null;

  if (targetId !== 'SKIP') {
    const target = state.players.find((p) => p.id === targetId && p.alive) || null;
    if (target) {
      revengeVictim = target;
      nextPlayers = state.players.map((p) =>
        p.id === target.id ? { ...p, alive: false, eliminatedBy: 'hunter' } : p
      );
      logs.push(
        `Tembakan balasan Hunter (${hunter?.name || 'Hunter'}) mengeliminasi ${target.name}!`
      );
    }
  } else {
    logs.push(
      `${hunter?.name || 'Hunter'} memilih tidak menembak siapa pun sebelum gugur.`
    );
  }

  let nextState: WerewolfGameState = {
    ...state,
    players: nextPlayers,
    pendingHunterId: null,
  };

  nextState = applyRandomHostFailover(nextState, logs);

  // Jika korban tembakan Hunter kebetulan Hunter lain (multi-hunter), picu berantai
  if (revengeVictim && revengeVictim.role === 'hunter') {
    const hasLivingTargets = nextState.players.some(
      (p) => p.alive && p.id !== revengeVictim!.id
    );
    if (hasLivingTargets) {
      logs.push(`${revengeVictim.name} juga seorang Hunter dan membalas tembakan!`);
      return {
        ...nextState,
        stateVersion: nextState.stateVersion + 1,
        phase: 'HUNTER_REVENGE',
        phaseEndsAt: Date.now() + nextState.settings.hunterDurationSec * 1000,
        pendingHunterId: revengeVictim.id,
        announcement: logs.join(' '),
      };
    }
  }

  const returnPhase = state.hunterNextPhase || 'DAY';
  const checked = evaluateWinCondition({
    ...nextState,
    announcement: logs.join(' '),
  });
  if (checked.phase === 'GAME_OVER') {
    return {
      ...checked,
      stateVersion: checked.stateVersion + 1,
    };
  }

  const combinedAnnouncement = [state.announcement, ...logs].filter(Boolean).join(' ');
  if (returnPhase === 'DAY') {
    return enterDayPhase(nextState, combinedAnnouncement);
  }
  return enterNightPhase(nextState, state.round + 1, combinedAnnouncement);
}

/** Memproses Aksi Pemain secara Idempoten di Perangkat Host */
export function applyPlayerAction(
  state: WerewolfGameState,
  action: PlayerAction
): WerewolfGameState {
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
      const nextPlayers: Player[] = [
        ...state.players,
        {
          id: action.player.id,
          peerId: action.player.peerId,
          name: action.player.name,
          role: null,
          alive: true,
          ready: false,
          isBot: false,
          eliminatedBy: null,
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

    case 'MARK_READY': {
      if (state.phase !== 'ROLE_REVEAL') return state;
      const nextPlayers = state.players.map((p) =>
        p.id === action.playerId ? { ...p, ready: true } : p
      );
      const updatedState: WerewolfGameState = {
        ...state,
        stateVersion: state.stateVersion + 1,
        players: nextPlayers,
      };
      if (nextPlayers.every((p) => p.ready)) {
        return enterNightPhase(updatedState, 1);
      }
      return updatedState;
    }

    case 'NIGHT_WEREWOLF_VOTE': {
      if (state.phase !== 'NIGHT') return state;
      const actor = state.players.find((p) => p.id === action.playerId);
      if (!actor || !actor.alive || actor.role !== 'werewolf') return state;

      const updated: WerewolfGameState = {
        ...state,
        stateVersion: state.stateVersion + 1,
        nightActions: {
          ...state.nightActions,
          werewolfVotes: {
            ...state.nightActions.werewolfVotes,
            [action.playerId]: action.targetId,
          },
        },
      };
      return areAllNightActionsComplete(updated) ? resolveNightPhase(updated) : updated;
    }

    case 'NIGHT_GUARDIAN_PROTECT': {
      if (state.phase !== 'NIGHT') return state;
      const actor = state.players.find((p) => p.id === action.playerId);
      if (!actor || !actor.alive || actor.role !== 'guardian') return state;

      const updated: WerewolfGameState = {
        ...state,
        stateVersion: state.stateVersion + 1,
        nightActions: {
          ...state.nightActions,
          guardianTargets: {
            ...state.nightActions.guardianTargets,
            [action.playerId]: action.targetId,
          },
        },
      };
      return areAllNightActionsComplete(updated) ? resolveNightPhase(updated) : updated;
    }

    case 'NIGHT_SEER_INSPECT': {
      if (state.phase !== 'NIGHT') return state;
      const actor = state.players.find((p) => p.id === action.playerId);
      if (!actor || !actor.alive || actor.role !== 'seer') return state;
      // Setiap Seer hanya menerawang 1x per malam
      if (state.nightActions.seerTargets[action.playerId]) return state;

      const target = state.players.find((p) => p.id === action.targetId);
      const prevHistory = state.seerHistory[action.playerId] || [];
      const nextHistory = target
        ? [
            ...prevHistory,
            {
              round: state.round,
              targetId: target.id,
              targetName: target.name,
              isWerewolf: target.role === 'werewolf',
            },
          ]
        : prevHistory;

      const updated: WerewolfGameState = {
        ...state,
        stateVersion: state.stateVersion + 1,
        nightActions: {
          ...state.nightActions,
          seerTargets: {
            ...state.nightActions.seerTargets,
            [action.playerId]: action.targetId,
          },
        },
        seerHistory: {
          ...state.seerHistory,
          [action.playerId]: nextHistory,
        },
      };
      return areAllNightActionsComplete(updated) ? resolveNightPhase(updated) : updated;
    }

    case 'WEREWOLF_CHAT_SEND': {
      const actor = state.players.find((p) => p.id === action.playerId);
      if (!actor || !actor.alive || actor.role !== 'werewolf') return state;
      const text = action.text.trim();
      if (!text) return state;

      const msg: ChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        senderId: actor.id,
        senderName: actor.name,
        text,
        round: state.round,
        timestamp: Date.now(),
        channel: 'werewolf',
        isPreset: action.isPreset,
      };
      return {
        ...state,
        stateVersion: state.stateVersion + 1,
        werewolfChat: [...state.werewolfChat.slice(-49), msg],
      };
    }

    case 'DAY_QUICK_CHAT': {
      const actor = state.players.find((p) => p.id === action.playerId);
      if (!actor || !actor.alive) return state;
      const text = action.text.trim();
      if (!text) return state;

      const msg: ChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        senderId: actor.id,
        senderName: actor.name,
        text,
        round: state.round,
        timestamp: Date.now(),
        channel: 'day',
        isPreset: action.isPreset,
      };
      return {
        ...state,
        stateVersion: state.stateVersion + 1,
        dayChat: [...state.dayChat.slice(-59), msg],
      };
    }

    case 'DAY_VOTE': {
      if (state.phase !== 'DAY') return state;
      const actor = state.players.find((p) => p.id === action.playerId);
      if (!actor || !actor.alive) return state;

      const updated: WerewolfGameState = {
        ...state,
        stateVersion: state.stateVersion + 1,
        dayVotes: {
          ...state.dayVotes,
          [action.playerId]: action.targetId,
        },
      };
      return areAllDayVotesComplete(updated) ? resolveDayVoting(updated) : updated;
    }

    case 'HUNTER_REVENGE_SHOT': {
      if (state.phase !== 'HUNTER_REVENGE') return state;
      if (state.pendingHunterId !== action.playerId) return state;
      return resolveHunterRevenge(state, action.targetId);
    }

    default:
      return state;
  }
}

/**
 * Helper Simulasi Lokal: Mengisi aksi otomatis untuk pemain simulasi (bot)
 * agar pengguna tetap bisa menguji seluruh alur game dari satu perangkat.
 */
export function runBotActionsForCurrentPhase(
  state: WerewolfGameState
): WerewolfGameState {
  let current = state;

  if (current.phase === 'ROLE_REVEAL') {
    for (const p of current.players) {
      if (p.isBot && !p.ready) {
        current = applyPlayerAction(current, { type: 'MARK_READY', playerId: p.id });
      }
    }
    return current;
  }

  if (current.phase === 'NIGHT') {
    const alive = current.players.filter((p) => p.alive);
    const nonWolves = alive.filter((p) => p.role !== 'werewolf');

    for (const bot of alive.filter((p) => p.isBot)) {
      if (bot.role === 'werewolf' && !current.nightActions.werewolfVotes[bot.id]) {
        const target =
          nonWolves.length > 0
            ? nonWolves[Math.floor(Math.random() * nonWolves.length)].id
            : 'NO_KILL';
        current = applyPlayerAction(current, {
          type: 'NIGHT_WEREWOLF_VOTE',
          playerId: bot.id,
          targetId: target,
        });
      } else if (bot.role === 'guardian' && !current.nightActions.guardianTargets[bot.id]) {
        const target = alive[Math.floor(Math.random() * alive.length)].id;
        current = applyPlayerAction(current, {
          type: 'NIGHT_GUARDIAN_PROTECT',
          playerId: bot.id,
          targetId: target,
        });
      } else if (bot.role === 'seer' && !current.nightActions.seerTargets[bot.id]) {
        const others = alive.filter((p) => p.id !== bot.id);
        const target =
          others.length > 0 ? others[Math.floor(Math.random() * others.length)].id : 'SKIP';
        current = applyPlayerAction(current, {
          type: 'NIGHT_SEER_INSPECT',
          playerId: bot.id,
          targetId: target,
        });
      }
      if (current.phase !== 'NIGHT') break;
    }
    return current;
  }

  if (current.phase === 'DAY') {
    const alive = current.players.filter((p) => p.alive);
    for (const bot of alive.filter((p) => p.isBot)) {
      if (!current.dayVotes[bot.id]) {
        const candidates = alive.filter((p) => p.id !== bot.id);
        const pickSkip = Math.random() < 0.25 || candidates.length === 0;
        const targetId = pickSkip
          ? 'SKIP'
          : candidates[Math.floor(Math.random() * candidates.length)].id;
        current = applyPlayerAction(current, {
          type: 'DAY_VOTE',
          playerId: bot.id,
          targetId,
        });
      }
      if (current.phase !== 'DAY') break;
    }
    return current;
  }

  if (current.phase === 'HUNTER_REVENGE' && current.pendingHunterId) {
    const hunter = current.players.find((p) => p.id === current.pendingHunterId);
    if (hunter?.isBot) {
      const targets = current.players.filter((p) => p.alive && p.id !== hunter.id);
      const targetId =
        targets.length > 0
          ? targets[Math.floor(Math.random() * targets.length)].id
          : 'SKIP';
      current = applyPlayerAction(current, {
        type: 'HUNTER_REVENGE_SHOT',
        playerId: hunter.id,
        targetId,
      });
    }
  }

  return current;
}
