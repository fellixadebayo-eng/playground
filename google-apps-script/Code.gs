/**
 * ============================================================================
 * GOOGLE APPS SCRIPT BACKEND — CARA MAIN (FELLIX'S PLAYGROUND)
 * ============================================================================
 * Cara pasang:
 * 1. Buat Google Sheets baru, lalu buka menu Extensions > Apps Script.
 * 2. Salin seluruh kode ini ke Code.gs dan simpan.
 * 3. Klik Deploy > New deployment > pilih "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin Web App URL (berakhiran /exec) ke `VITE_APPS_SCRIPT_URL` di .env
 *    atau isi konstanta `DEFAULT_APPS_SCRIPT_URL` di `src/services/appsScriptRules.ts`.
 * ============================================================================
 */

var SHEET_NAME = 'CaraMain';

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

function doGet(e) {
  try {
    var sheet = getOrCreateSheet_();
    var rows = sheet.getDataRange().getValues();
    var targetGameId = e && e.parameter && e.parameter.gameId ? String(e.parameter.gameId).trim() : '';

    if (targetGameId) {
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
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var data = JSON.parse(rawBody);
    var action = data.action || 'saveRules';

    if (action !== 'saveRules') {
      return jsonResponse_({ ok: false, error: 'Action tidak dikenal.' });
    }

    var gameId = String(data.gameId || '').trim();
    if (!gameId) {
      return jsonResponse_({ ok: false, error: 'gameId wajib diisi.' });
    }

    var content = typeof data.content === 'string' ? data.content : '';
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
      sheet.getRange(rowIndex, 2, 1, 2).setValues([[content, nowIso]]);
    } else {
      sheet.appendRow([gameId, content, nowIso]);
    }

    return jsonResponse_({
      ok: true,
      gameId: gameId,
      content: content,
      updatedAt: nowIso,
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}
