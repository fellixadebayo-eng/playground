import { Role, RoleComposition } from './types';

export interface RoleMeta {
  id: Role;
  name: string;
  team: 'Warga' | 'Werewolf';
  shortDesc: string;
  abilityHint: string;
}

export const ROLE_INFO: Record<Role, RoleMeta> = {
  werewolf: {
    id: 'werewolf',
    name: 'Werewolf',
    team: 'Werewolf',
    shortDesc: 'Memburu warga di malam hari dan menyamar saat siang.',
    abilityHint:
      'Di malam hari, koordinasi dengan sesama Werewolf di ruang chat rahasia untuk memilih target atau memilih No-Kill.',
  },
  guardian: {
    id: 'guardian',
    name: 'Guardian',
    team: 'Warga',
    shortDesc: 'Melindungi satu pemain setiap malam dari serangan Werewolf.',
    abilityHint:
      'Pilih satu pemain (termasuk diri sendiri) setiap malam agar kebal dari serangan Werewolf.',
  },
  seer: {
    id: 'seer',
    name: 'Seer',
    team: 'Warga',
    shortDesc: 'Menerawang identitas satu pemain setiap malam.',
    abilityHint:
      'Pilih satu pemain di malam hari untuk mengetahui secara rahasia apakah dia Werewolf atau bukan.',
  },
  hunter: {
    id: 'hunter',
    name: 'Hunter',
    team: 'Warga',
    shortDesc: 'Membawa satu target ikut tereliminasi saat dirinya gugur.',
    abilityHint:
      'Jika Anda tereliminasi baik malam maupun siang, Anda langsung mendapat kesempatan menembak 1 pemain lain.',
  },
  villager: {
    id: 'villager',
    name: 'Villager',
    team: 'Warga',
    shortDesc: 'Warga desa yang mengandalkan diskusi tajam saat siang.',
    abilityHint:
      'Tidak ada aksi di malam hari. Amati klaim dan gerak-gerik pemain lain saat voting siang.',
  },
};

export interface QuickChatCategory {
  id: Role | 'refusal';
  label: string;
  presets: string[];
}

export const QUICK_CHAT_PRESETS: Record<Role | 'refusal', QuickChatCategory> = {
  guardian: {
    id: 'guardian',
    label: 'Guardian',
    presets: [
      'Saya menjaga seseorang malam ini.',
      'Malam damai kemungkinan karena perlindungan saya.',
      'Saya klaim sebagai Guardian, tolong percaya pada saya.',
    ],
  },
  seer: {
    id: 'seer',
    label: 'Seer',
    presets: [
      'Saya sudah menerawang seseorang semalam.',
      'Hasil terawangan: pemain tersebut AMAN (bukan Werewolf).',
      'Waspada! Hasil terawangan saya menemukan WEREWOLF!',
    ],
  },
  hunter: {
    id: 'hunter',
    label: 'Hunter',
    presets: [
      'Jangan vote saya, saya siap membalas jika tereliminasi!',
      'Saya klaim Hunter dan sudah menyiapkan target balasan.',
      'Jika saya gugur malam nanti, curigai orang yang paling menekan saya.',
    ],
  },
  villager: {
    id: 'villager',
    label: 'Villager',
    presets: [
      'Saya murni Warga biasa, tidak punya peran khusus.',
      'Siapa yang gerak-geriknya paling mencurigakan hari ini?',
      'Ayo fokus voting dengan tenang agar tidak salah eliminasi.',
    ],
  },
  werewolf: {
    id: 'werewolf',
    label: 'Werewolf',
    presets: [
      'Target dia malam ini.',
      'Kita No-Kill (tahan serangan) saja malam ini.',
      'Hati-hati, target itu mungkin dijaga Guardian.',
    ],
  },
  refusal: {
    id: 'refusal',
    label: 'Refusal / Menolak',
    presets: [
      'Saya menolak mengungkap peran saya saat ini.',
      'Saya memilih tidak berkomentar dulu sebelum bukti lebih jelas.',
      'Saya menolak tuduhan tersebut — cek suara pemain lain!',
    ],
  },
};

/** Menghitung komposisi peran awal yang seimbang sesuai jumlah pemain */
export function buildDefaultRoleComposition(playerCount: number): RoleComposition {
  const count = Math.max(3, playerCount);

  if (count < 5) {
    return {
      werewolf: 1,
      guardian: 0,
      seer: 1,
      hunter: 0,
      villager: Math.max(0, count - 2),
    };
  }

  const werewolf = count >= 9 ? 3 : count >= 6 ? 2 : 1;
  const guardian = 1;
  const seer = 1;
  const hunter = 1;
  const villager = Math.max(0, count - (werewolf + guardian + seer + hunter));

  return {
    werewolf,
    guardian,
    seer,
    hunter,
    villager,
  };
}

export function getTotalRoles(comp: RoleComposition): number {
  return comp.werewolf + comp.guardian + comp.seer + comp.hunter + comp.villager;
}
