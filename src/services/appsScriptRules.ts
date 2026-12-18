// ============================================================================
// KONFIGURASI BACKEND GOOGLE APPS SCRIPT — CARA MAIN
// ============================================================================
// Tempel URL Web App Google Apps Script (/exec) di environment variable
// `VITE_APPS_SCRIPT_URL` atau langsung isi konstanta `DEFAULT_APPS_SCRIPT_URL`
// di bawah ini.
// ============================================================================

const DEFAULT_APPS_SCRIPT_URL = '';

const LOCAL_CACHE_PREFIX = 'fellix_rules_cache_v1_';

export interface RulesLoadResult {
  content: string;
  source: 'apps-script' | 'local-cache' | 'default';
  updatedAt: string | null;
}

export interface RulesSaveResult {
  ok: boolean;
  source: 'apps-script' | 'local-only';
  updatedAt: string;
  error?: string;
}

export function getAppsScriptUrl(): string {
  const envUrl = import.meta.env.VITE_APPS_SCRIPT_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim();
  }
  return DEFAULT_APPS_SCRIPT_URL.trim();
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
  writeLocalCache(gameId, content, nowIso);

  const endpoint = getAppsScriptUrl();
  if (!endpoint) {
    return {
      ok: true,
      source: 'local-only',
      updatedAt: nowIso,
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
      error?: string;
    };

    if (!data.ok) {
      throw new Error(data.error || 'Gagal menyimpan ke Apps Script');
    }

    const finalUpdatedAt = data.updatedAt || nowIso;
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
      error: err instanceof Error ? err.message : 'Gagal terhubung ke Apps Script',
    };
  }
}
