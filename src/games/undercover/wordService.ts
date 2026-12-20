import { UndercoverLevel, WordPairEntry } from './types';

// ============================================================================
// KONFIGURASI GOOGLE SHEETS API (WEB APP GOOGLE APPS SCRIPT)
// ============================================================================
// Tempel URL Web App Google Apps Script Anda di sini agar game mengambil
// daftar pasangan kata langsung dari Google Sheets.
// Format JSON yang diharapkan dari API:
//   [{ id, category, level, pair: ["kataA", "kataB"] }]
//
// Jika kosong, gagal diakses, atau sedang offline, aplikasi otomatis
// menggunakan cache di localStorage (`undercover_words_cache`) atau fallback
// pasangan kata Indonesia bawaan di bawah ini.
// ============================================================================
const SHEET_API_URL = '';

export const WORDS_CACHE_KEY = 'undercover_words_cache';
const SHUFFLE_BAG_KEY = 'undercover_shuffle_bag_v1';

/** Data cadangan offline (bahasa Indonesia) lintas kategori & level */
export const FALLBACK_WORD_PAIRS: WordPairEntry[] = [
  { id: 'fb-1', category: 'Makanan & Minuman', level: 'easy', pair: ['Kopi', 'Teh'] },
  { id: 'fb-2', category: 'Makanan & Minuman', level: 'easy', pair: ['Bakso', 'Mie Ayam'] },
  { id: 'fb-3', category: 'Makanan & Minuman', level: 'medium', pair: ['Sate', 'Rendang'] },
  { id: 'fb-4', category: 'Benda Sehari-hari', level: 'easy', pair: ['Payung', 'Jas Hujan'] },
  { id: 'fb-5', category: 'Benda Sehari-hari', level: 'medium', pair: ['Bantal', 'Guling'] },
  { id: 'fb-6', category: 'Tempat', level: 'easy', pair: ['Pantai', 'Kolam Renang'] },
  { id: 'fb-7', category: 'Tempat', level: 'medium', pair: ['Bandara', 'Stasiun'] },
  { id: 'fb-8', category: 'Hiburan', level: 'medium', pair: ['Bioskop', 'Konser'] },
  { id: 'fb-9', category: 'Alam & Hewan', level: 'hard', pair: ['Harimau', 'Cheetah'] },
  { id: 'fb-10', category: 'Teknologi', level: 'hard', pair: ['Laptop', 'Tablet'] },
];

export interface WordLoadResult {
  words: WordPairEntry[];
  source: 'sheets' | 'cache' | 'fallback';
}

function normalizeLevel(value: unknown): UndercoverLevel {
  const str = String(value ?? '').trim().toLowerCase();
  if (str === 'easy' || str === 'medium' || str === 'hard') return str;
  return 'medium';
}

/** Validasi & sanitasi respons JSON dari Google Sheets API */
function sanitizeWordList(raw: unknown): WordPairEntry[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: WordPairEntry[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const pair = item.pair;
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const wordA = String(pair[0] ?? '').trim();
    const wordB = String(pair[1] ?? '').trim();
    if (!wordA || !wordB) continue;

    const category = String(item.category ?? 'Umum').trim() || 'Umum';
    const id = item.id !== undefined && item.id !== null ? String(item.id) : `sheet-${i}`;

    cleaned.push({
      id,
      category,
      level: normalizeLevel(item.level),
      pair: [wordA, wordB],
    });
  }

  return cleaned;
}

function readCachedWords(): WordPairEntry[] | null {
  try {
    const raw = localStorage.getItem(WORDS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const cleaned = sanitizeWordList(parsed);
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

function writeCachedWords(words: WordPairEntry[]) {
  try {
    localStorage.setItem(WORDS_CACHE_KEY, JSON.stringify(words));
  } catch {
    // Abaikan jika penyimpanan lokal penuh atau diblokir
  }
}

/** Mengambil pasangan kata dari Google Sheets API dengan fallback cache & offline */
export async function loadWordPairs(): Promise<WordLoadResult> {
  const url = SHEET_API_URL.trim();

  if (url) {
    try {
      const response = await fetch(url, { method: 'GET' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      const cleaned = sanitizeWordList(data);
      if (cleaned.length > 0) {
        writeCachedWords(cleaned);
        return { words: cleaned, source: 'sheets' };
      }
    } catch {
      // Lanjut ke cache lokal jika jaringan/API gagal
    }
  }

  const cached = readCachedWords();
  if (cached) {
    return { words: cached, source: 'cache' };
  }

  return { words: FALLBACK_WORD_PAIRS, source: 'fallback' };
}

/** Ekstrak daftar kategori unik secara dinamis dari data kata */
export function getAvailableCategories(words: WordPairEntry[]): string[] {
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const w of words) {
    const cat = w.category.trim();
    if (cat && !seen.has(cat)) {
      seen.add(cat);
      categories.push(cat);
    }
  }
  return categories;
}

/** Filter daftar pasangan kata berdasarkan kategori & level */
export function filterWordPairs(
  words: WordPairEntry[],
  category: string,
  level: 'Semua' | UndercoverLevel
): WordPairEntry[] {
  return words.filter((entry) => {
    const matchCategory = category === 'Semua' || entry.category === category;
    const matchLevel = level === 'Semua' || entry.level === level;
    return matchCategory && matchLevel;
  });
}

// ============================================================================
// SHUFFLE BAG & FLIP PAIR
// ============================================================================
// Shuffle Bag memastikan pasangan kata tidak muncul dua kali sebelum seluruh
// kata pada pool filter selesai digunakan. Flip Pair mengacak kata mana yang
// menjadi milik Civilian dan mana yang menjadi milik Undercover.
// ============================================================================

function readStoredBagIds(): string[] {
  try {
    const raw = localStorage.getItem(SHUFFLE_BAG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function writeStoredBagIds(ids: string[]) {
  try {
    localStorage.setItem(SHUFFLE_BAG_KEY, JSON.stringify(ids));
  } catch {
    // Abaikan error storage
  }
}

export interface DrawnWordPairResult {
  entry: WordPairEntry;
  civilianWord: string;
  undercoverWord: string;
  nextUsedIds: string[];
}

export function drawNextWordPair(
  allWords: WordPairEntry[],
  category: string,
  level: 'Semua' | UndercoverLevel,
  sessionUsedIds: string[]
): DrawnWordPairResult {
  const filteredPool = filterWordPairs(allWords, category, level);
  // Jika filter tidak menghasilkan kata (mis. kategori+level kosong), fallback ke semua kata
  const pool = filteredPool.length > 0 ? filteredPool : allWords.length > 0 ? allWords : FALLBACK_WORD_PAIRS;

  const combinedUsed = new Set<string>([
    ...sessionUsedIds.map(String),
    ...readStoredBagIds(),
  ]);

  let available = pool.filter((item) => !combinedUsed.has(String(item.id)));

  // Jika semua kata dalam pool sudah dipakai, reset isi Shuffle Bag untuk pool ini
  if (available.length === 0) {
    for (const item of pool) {
      combinedUsed.delete(String(item.id));
    }
    available = [...pool];
  }

  // Ambil secara acak dari sisa Shuffle Bag
  const picked = available[Math.floor(Math.random() * available.length)];
  combinedUsed.add(String(picked.id));

  const nextUsedIds = Array.from(combinedUsed);
  writeStoredBagIds(nextUsedIds);

  // Flip Pair: 50% kemungkinan menukar posisi kata Civilian vs Undercover
  const flip = Math.random() < 0.5;
  const civilianWord = flip ? picked.pair[1] : picked.pair[0];
  const undercoverWord = flip ? picked.pair[0] : picked.pair[1];

  return {
    entry: picked,
    civilianWord,
    undercoverWord,
    nextUsedIds,
  };
}
