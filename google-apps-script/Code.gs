/**
 * ============================================================================
 * GOOGLE APPS SCRIPT BACKEND — CARA MAIN (FELLIX'S PLAYGROUND)
 * ============================================================================
 * Cara pasang:
 * 1. Buat Google Sheets baru, lalu buka menu Extensions > Apps Script.
 * 2. Salin seluruh kode ini ke Code.gs dan simpan.
 * 3. Atur Kunci Admin (WAJIB agar hanya Anda yang bisa mengedit):
 *    - Buka menu Project Settings (ikon roda gigi) > bagian Script Properties.
 *    - Klik "Add script property":
 *        Property: ADMIN_KEY
 *        Value   : <password kuat rahasia Anda, jangan dibagikan ke siapa pun>
 *    - Klik "Save script properties".
 * 4. Klik Deploy > New deployment > pilih "Web app"
 *    (atau jika sudah pernah deploy: Deploy > Manage deployments > Edit >
 *     Version: New version > Deploy).
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin Web App URL (berakhiran /exec) ke `VITE_APPS_SCRIPT_URL` di .env
 *    atau isi konstanta `DEFAULT_APPS_SCRIPT_URL` di `src/services/appsScriptRules.ts`.
 *
 * Catatan keamanan:
 * - Pembacaan (GET) tetap publik agar semua pemain bisa melihat Cara Main.
 * - Perubahan (POST) hanya diterima jika `adminKey` cocok dengan `ADMIN_KEY`
 *   yang disimpan di Script Properties Google Apps Script.
 * ============================================================================
 */

var SHEET_NAME = 'CaraMain';
var ADMIN_KEY_PROPERTY = 'ADMIN_KEY';
var MAX_CONTENT_LENGTH = 50000;
var MAX_FAILED_ATTEMPTS = 5;
var LOCKOUT_SECONDS = 600; // 10 menit
var FAILED_ATTEMPTS_CACHE_KEY = 'admin_failed_attempts';

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(['gameId', 'content', 'updatedAt']);
  }
  return sheet;
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Perbandingan string konstan waktu (mengurangi risiko timing attack).
 */
function safeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  var lenA = a.length;
  var lenB = b.length;
  var maxLen = Math.max(lenA, lenB);
  var diff = lenA ^ lenB;
  for (var i = 0; i < maxLen; i++) {
    var codeA = i < lenA ? a.charCodeAt(i) : 0;
    var codeB = i < lenB ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

/**
 * Validasi Kunci Admin terhadap Script Property `ADMIN_KEY` dengan batas
 * percobaan gagal (rate limit sementara via CacheService).
 */
function verifyAdminKey_(providedKey) {
  var expectedKey = PropertiesService.getScriptProperties().getProperty(ADMIN_KEY_PROPERTY);
  if (!expectedKey || typeof expectedKey !== 'string' || !expectedKey.trim()) {
    return {
      ok: false,
      code: 'not_configured',
      error: 'ADMIN_KEY belum diatur di Project Settings > Script Properties Google Apps Script.',
    };
  }

  var cache = CacheService.getScriptCache();
  var attemptsRaw = cache.get(FAILED_ATTEMPTS_CACHE_KEY);
  var attempts = attemptsRaw ? parseInt(attemptsRaw, 10) : 0;
  if (isNaN(attempts)) {
    attempts = 0;
  }

  if (attempts >= MAX_FAILED_ATTEMPTS) {
    return {
      ok: false,
      code: 'rate_limited',
      error: 'Terlalu banyak percobaan gagal. Silakan tunggu 10 menit lalu coba lagi.',
    };
  }

  if (typeof providedKey !== 'string' || !providedKey || !safeEqual_(providedKey, expectedKey)) {
    cache.put(FAILED_ATTEMPTS_CACHE_KEY, String(attempts + 1), LOCKOUT_SECONDS);
    return {
      ok: false,
      code: 'unauthorized',
      error: 'Kunci admin salah. Hanya pemilik yang dapat mengedit Cara Main.',
    };
  }

  // Reset hitungan gagal saat verifikasi berhasil
  cache.remove(FAILED_ATTEMPTS_CACHE_KEY);
  return { ok: true };
}

function isValidGameId_(gameId) {
  return typeof gameId === 'string' && gameId.length > 0 && gameId.length <= 64 && /^[a-z0-9-]+$/i.test(gameId);
}

function doGet(e) {
  try {
    var sheet = getOrCreateSheet_();
    var rows = sheet.getDataRange().getValues();
    var targetGameId = e && e.parameter && e.parameter.gameId ? String(e.parameter.gameId).trim() : '';

    if (targetGameId) {
      if (!isValidGameId_(targetGameId)) {
        return jsonResponse_({ ok: false, error: 'gameId tidak valid.' });
      }
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === targetGameId) {
          return jsonResponse_({
            ok: true,
            gameId: targetGameId,
            content: String(rows[i][1] || ''),
            updatedAt: rows[i][2] ? String(rows[i][2]) : null,
          });
        }
      }
      return jsonResponse_({
        ok: true,
        gameId: targetGameId,
        content: null,
        updatedAt: null,
      });
    }

    var allRules = {};
    for (var j = 1; j < rows.length; j++) {
      var id = String(rows[j][0]).trim();
      if (id) {
        allRules[id] = {
          content: String(rows[j][1] || ''),
          updatedAt: rows[j][2] ? String(rows[j][2]) : null,
        };
      }
    }

    return jsonResponse_({ ok: true, rules: allRules });
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Terjadi kesalahan saat membaca data.' });
  }
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var data = JSON.parse(rawBody);
    var action = data.action || 'saveRules';

    // Wajib verifikasi kunci admin untuk semua permintaan POST
    var authCheck = verifyAdminKey_(data.adminKey);
    if (!authCheck.ok) {
      return jsonResponse_(authCheck);
    }

    if (action === 'verifyAdmin') {
      return jsonResponse_({ ok: true });
    }

    if (action !== 'saveRules') {
      return jsonResponse_({ ok: false, error: 'Action tidak dikenal.' });
    }

    var gameId = String(data.gameId || '').trim();
    if (!isValidGameId_(gameId)) {
      return jsonResponse_({ ok: false, error: 'gameId tidak valid.' });
    }

    var content = typeof data.content === 'string' ? data.content : '';
    if (content.length > MAX_CONTENT_LENGTH) {
      return jsonResponse_({
        ok: false,
        error: 'Isi cara main terlalu panjang (maksimal 50.000 karakter).',
      });
    }

    var nowIso = new Date().toISOString();
    var sheet = getOrCreateSheet_();
    var rows = sheet.getDataRange().getValues();
    var rowIndex = -1;

    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === gameId) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex > 0) {
      var targetRange = sheet.getRange(rowIndex, 2, 1, 2);
      // Format sebagai teks polos agar baris diawali "-", "=", "+", "@" tidak dianggap rumus
      targetRange.setNumberFormat('@');
      targetRange.setValues([[content, nowIso]]);
    } else {
      var newRow = sheet.getLastRow() + 1;
      var newRange = sheet.getRange(newRow, 1, 1, 3);
      newRange.setNumberFormat('@');
      newRange.setValues([[gameId, content, nowIso]]);
    }

    return jsonResponse_({
      ok: true,
      gameId: gameId,
      content: content,
      updatedAt: nowIso,
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Terjadi kesalahan saat menyimpan data.' });
  }
}
