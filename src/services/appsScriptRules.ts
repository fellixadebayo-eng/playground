// ============================================================================
// KONFIGURASI BACKEND GOOGLE APPS SCRIPT — CARA MAIN
// ============================================================================
// Tempel URL Web App Google Apps Script (/exec) di environment variable
// `VITE_APPS_SCRIPT_URL` atau langsung isi konstanta `DEFAULT_APPS_SCRIPT_URL`
// di bawah ini.
// ============================================================================

const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxcvvc54z5qiAfNP6TLDhRORtBU8eqcbo8Z8M_nwvvNdRWZ9eOMx25LMxx8DS4hjPYH/exec';

const LOCAL_CACHE_PREFIX = 'fellix_rules_cache_v1_';

// ============================================================================
// SESI ADMIN (DISIMPAN HANYA DI MEMORI TAB — TIDAK DI localStorage/sessionStorage)
// ============================================================================
// Kunci admin diverifikasi langsung oleh Google Apps Script (`ADMIN_KEY` di
// Script Properties). Tidak ada password yang ditulis di kode frontend.
// ============================================================================

let inMemoryAdminKey: string | null = null;

export function hasAdminSession(): boolean {
  return inMemoryAdminKey !== null;
}

export function lockAdminSession(): void {
  inMemoryAdminKey = null;
}

export interface AdminVerifyResult {
  ok: boolean;
  code?: 'not_configured' | 'unauthorized' | 'rate_limited' | 'network';
  error?: string;
}

export interface RulesLoadResult {
  content: string;
  source: 'apps-script' | 'local-cache' | 'default';
  updatedAt: string | null;
}

export interface RulesSaveResult {
  ok: boolean;
  source: 'apps-script' | 'local-only';
  updatedAt: string;
  code?: string;
  error?: string;
}

export function getAppsScriptUrl(): string {
  const envUrl = import.meta.env.VITE_APPS_SCRIPT_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim();
  }
  return DEFAULT_APPS_SCRIPT_URL.trim();
}

export async function verifyAdminSession(adminKey: string): Promise<AdminVerifyResult> {
  const trimmedKey = adminKey.trim();
  if (!trimmedKey) {
    return {
      ok: false,
      code: 'unauthorized',
      error: 'Kunci admin wajib diisi.',
    };
  }

  const endpoint = getAppsScriptUrl();
  if (!endpoint) {
    return {
      ok: false,
      code: 'not_configured',
      error:
        'URL Google Apps Script belum dihubungkan. Isi VITE_APPS_SCRIPT_URL (atau DEFAULT_APPS_SCRIPT_URL) dan atur ADMIN_KEY di Script Properties terlebih dahulu.',
    };
  }

  try {
    // Menggunakan text/plain agar Google Apps Script tidak terblokir CORS preflight
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'verifyAdmin',
        adminKey: trimmedKey,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      ok?: boolean;
      code?: 'not_configured' | 'unauthorized' | 'rate_limited';
      error?: string;
    };

    if (!data.ok) {
      inMemoryAdminKey = null;
      return {
        ok: false,
        code: data.code ?? 'unauthorized',
        error: data.error || 'Kunci admin tidak valid.',
      };
    }

    inMemoryAdminKey = trimmedKey;
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      code: 'network',
      error:
        err instanceof Error
          ? `Gagal terhubung ke Apps Script: ${err.message}`
          : 'Gagal terhubung ke Apps Script.',
    };
  }
}

function readLocalCache(gameId: string): { content: string; updatedAt: string | null } | null {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_PREFIX + gameId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { content?: string; updatedAt?: string | null };
    if (typeof parsed.content === 'string') {
      return { content: parsed.content, updatedAt: parsed.updatedAt ?? null };
    }
  } catch {
    // Abaikan error storage
  }
  return null;
}

function writeLocalCache(gameId: string, content: string, updatedAt: string) {
  try {
    localStorage.setItem(
      LOCAL_CACHE_PREFIX + gameId,
      JSON.stringify({ content, updatedAt })
    );
  } catch {
    // Abaikan error storage
  }
}

export async function fetchGameRules(
  gameId: string,
  defaultRules: string
): Promise<RulesLoadResult> {
  const endpoint = getAppsScriptUrl();
  const cached = readLocalCache(gameId);

  if (!endpoint) {
    if (cached) {
      return {
        content: cached.content,
        source: 'local-cache',
        updatedAt: cached.updatedAt,
      };
    }
    return {
      content: defaultRules,
      source: 'default',
      updatedAt: null,
    };
  }

  try {
    const separator = endpoint.includes('?') ? '&' : '?';
    const url = `${endpoint}${separator}action=getRules&gameId=${encodeURIComponent(gameId)}`;
    const response = await fetch(url, { method: 'GET' });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      ok?: boolean;
      content?: string | null;
      updatedAt?: string | null;
    };

    if (data.ok && typeof data.content === 'string') {
      writeLocalCache(gameId, data.content, data.updatedAt ?? new Date().toISOString());
      return {
        content: data.content,
        source: 'apps-script',
        updatedAt: data.updatedAt ?? null,
      };
    }
  } catch {
    // Jatuh ke cache lokal jika Apps Script belum dapat dijangkau
  }

  if (cached) {
    return {
      content: cached.content,
      source: 'local-cache',
      updatedAt: cached.updatedAt,
    };
  }

  return {
    content: defaultRules,
    source: 'default',
    updatedAt: null,
  };
}

export async function saveGameRules(
  gameId: string,
  content: string
): Promise<RulesSaveResult> {
  const nowIso = new Date().toISOString();
  const endpoint = getAppsScriptUrl();

  if (!endpoint) {
    return {
      ok: false,
      source: 'local-only',
      updatedAt: nowIso,
      code: 'not_configured',
      error: 'URL Google Apps Script belum dihubungkan.',
    };
  }

  if (!inMemoryAdminKey) {
    return {
      ok: false,
      source: 'local-only',
      updatedAt: nowIso,
      code: 'unauthorized',
      error: 'Mode admin terkunci. Silakan masukkan kunci admin terlebih dahulu.',
    };
  }

  try {
    // Menggunakan text/plain agar Google Apps Script tidak terblokir CORS preflight
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'saveRules',
        adminKey: inMemoryAdminKey,
        gameId,
        content,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      ok?: boolean;
      updatedAt?: string;
      code?: string;
      error?: string;
    };

    if (!data.ok) {
      if (data.code === 'unauthorized' || data.code === 'not_configured') {
        inMemoryAdminKey = null;
      }
      return {
        ok: false,
        source: 'local-only',
        updatedAt: nowIso,
        code: data.code,
        error: data.error || 'Gagal menyimpan ke Apps Script.',
      };
    }

    const finalUpdatedAt = data.updatedAt || nowIso;
    // Hanya perbarui cache lokal setelah server mengonfirmasi berhasil
    writeLocalCache(gameId, content, finalUpdatedAt);

    return {
      ok: true,
      source: 'apps-script',
      updatedAt: finalUpdatedAt,
    };
  } catch (err) {
    return {
      ok: false,
      source: 'local-only',
      updatedAt: nowIso,
      code: 'network',
      error: err instanceof Error ? err.message : 'Gagal terhubung ke Apps Script.',
    };
  }
}
