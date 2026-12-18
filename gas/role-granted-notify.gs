/**
 * 運営が「ロール付与済み」にチェックを入れたら、歓迎チャンネルに
 * 「@○○さん、部員ロールが付きました🎉 まずは #自己紹介 へどうぞ」と本人へメンション付きで投稿する。
 *
 * - ロールは自動では付かない。運営が Discord で付けたあと、シートにチェックを入れるだけ
 * - Botは「IDの人を探す」ためだけに使う（読むだけ）。投稿は Webhook で行う
 * - 完全一致した人にだけ送る。見つからない／候補が複数のときは送らず、シートに理由を書く
 * - 同じ行に2回は送らない（「通知結果」が「送信済み」の行はスキップ）
 *
 * 設定方法（README「ロール付与の通知」）:
 * 1. このファイルを、Googleフォームのスクリプトエディタに「新しいファイル」として貼る
 *    （discord-notify.gs と同じプロジェクトでOK）
 * 2. スクリプト プロパティを追加する
 *      DISCORD_BOT_TOKEN              … Botのトークン（秘密）
 *      DISCORD_GUILD_ID               … サーバーID
 *      DISCORD_WELCOME_WEBHOOK_URL    … 歓迎チャンネルの Webhook URL（秘密）
 *      DISCORD_INTRO_CHANNEL_ID       … #自己紹介 のチャンネルID（なくても動く。その場合は文字だけ）
 *      RESPONSE_SHEET_ID              … 回答スプレッドシートのID（URLの /d/ と /edit の間）
 * 3. setupRoleTrigger を1回実行する（列の追加とトリガー作成。権限の承認を求められる）
 * 4. dryRunRoleNotice を実行して、送る文面をログで確認する（Discordには送られない）
 */

var RG_COL_CHECK = 'ロール付与済み';
var RG_COL_RESULT = '通知結果';

/** 1回だけ実行する: シートに2列を足し、チェック時のトリガーを作る */
function setupRoleTrigger() {
  const ss = rgSpreadsheet_();
  const sheet = ss.getSheets()[0];
  rgEnsureColumns_(sheet);
  const exists = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'onRoleChecked';
  });
  if (!exists) {
    ScriptApp.newTrigger('onRoleChecked').forSpreadsheet(ss).onEdit().create();
  }
  Logger.log('準備できました。シート「' + sheet.getName() + '」に「' + RG_COL_CHECK + '」「' + RG_COL_RESULT + '」の列があります。');
}

/** 編集トリガーから呼ばれる */
function onRoleChecked(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  const cols = rgColumns_(sheet);
  if (!cols) return;
  const c = e.range.getColumn();
  const r1 = e.range.getRow();
  const r2 = r1 + e.range.getNumRows() - 1;
  if (c > cols.check || c + e.range.getNumColumns() - 1 < cols.check) return;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    for (let row = Math.max(r1, 2); row <= r2; row++) {
      if (sheet.getRange(row, cols.check).getValue() !== true) continue;
      rgHandleRow_(sheet, row, cols);
    }
  } finally {
    lock.releaseLock();
  }
}

/** Discordには送らず、いまチェック済みで未送信の行に何が送られるかをログに出す */
function dryRunRoleNotice() {
  const sheet = rgSpreadsheet_().getSheets()[0];
  const cols = rgColumns_(sheet);
  if (!cols) throw new Error('先に setupRoleTrigger を実行してください');
  const last = sheet.getLastRow();
  for (let row = 2; row <= last; row++) {
    if (sheet.getRange(row, cols.check).getValue() !== true) continue;
    if (String(sheet.getRange(row, cols.result).getValue()).indexOf('送信済み') === 0) continue;
    const found = rgFindMember_(sheet.getRange(row, cols.id).getValue());
    Logger.log(row + '行目: ' + (found.ok ? rgMessage_(found.userId) : '送らない（' + found.reason + '）'));
  }
}

function rgHandleRow_(sheet, row, cols) {
  const resultCell = sheet.getRange(row, cols.result);
  if (String(resultCell.getValue()).indexOf('送信済み') === 0) return; // 二重送信しない

  const found = rgFindMember_(sheet.getRange(row, cols.id).getValue());
  if (!found.ok) {
    resultCell.setValue('未送信: ' + found.reason);
    rgWarnStaff_(row, found.reason);
    return;
  }
  try {
    rgPostWelcome_(found.userId);
    resultCell.setValue('送信済み ' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm'));
  } catch (err) {
    const reason = '投稿に失敗: ' + String(err && err.message || err);
    resultCell.setValue('未送信: ' + reason);
    rgWarnStaff_(row, reason);
  }
}

/** 文面。本人にだけメンションが飛ぶ（allowed_mentions で他は無効） */
function rgMessage_(userId) {
  const intro = PropertiesService.getScriptProperties().getProperty('DISCORD_INTRO_CHANNEL_ID');
  const where = intro ? '<#' + intro + '>' : '#自己紹介';
  return '<@' + userId + '>さん、部員ロールが付きました🎉 まずは ' + where + ' へどうぞ';
}

function rgPostWelcome_(userId) {
  const url = PropertiesService.getScriptProperties().getProperty('DISCORD_WELCOME_WEBHOOK_URL');
  if (!url) throw new Error('DISCORD_WELCOME_WEBHOOK_URL が未設定です');
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({ content: rgMessage_(userId), allowed_mentions: { users: [String(userId)] } })
  });
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error('Discordの応答コード ' + code);
}

/** サーバーからIDの人を探す。完全一致が1人のときだけ ok */
function rgFindMember_(rawId) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('DISCORD_BOT_TOKEN');
  const guild = props.getProperty('DISCORD_GUILD_ID');
  if (!token || !guild) return { ok: false, reason: 'Botの設定（DISCORD_BOT_TOKEN / DISCORD_GUILD_ID）がありません' };

  const id = String(rawId || '').trim().replace(/^@/, '').toLowerCase();
  if (!id) return { ok: false, reason: 'Discord IDが空です' };

  let res;
  try {
    res = UrlFetchApp.fetch(
      'https://discord.com/api/v10/guilds/' + encodeURIComponent(guild) +
        '/members/search?limit=10&query=' + encodeURIComponent(id),
      { method: 'get', headers: { Authorization: 'Bot ' + token }, muteHttpExceptions: true }
    );
  } catch (err) {
    return { ok: false, reason: '確認に失敗: ' + String(err && err.message || err) };
  }
  const code = res.getResponseCode();
  if (code !== 200) return { ok: false, reason: rgDescribeError_(code) };

  const exact = JSON.parse(res.getContentText()).filter(function (m) {
    return m.user && String(m.user.username || '').toLowerCase() === id;
  });
  if (exact.length === 1) return { ok: true, userId: exact[0].user.id };
  if (exact.length > 1) return { ok: false, reason: '同じIDの人が複数います。手で確認してください' };
  return { ok: false, reason: 'IDが完全一致する人がいません（打ち間違い、またはまだ参加していません）' };
}

function rgDescribeError_(code) {
  if (code === 401) return 'Botのトークンが正しくありません';
  if (code === 403) return 'Botに権限がありません（SERVER MEMBERS INTENT がオフ、またはBotがサーバーにいません）';
  if (code === 404) return 'サーバーIDが正しくありません';
  if (code === 429) return 'リクエストが多すぎます。しばらくしてからチェックし直してください';
  return 'Discordから想定外の応答（コード ' + code + '）';
}

/** 送れなかったときだけ、運営用チャンネルに知らせる（メンションなし） */
function rgWarnStaff_(row, reason) {
  const url = PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK_URL');
  if (!url) return;
  try {
    UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        content: '⚠️ ロール付与の通知を送れませんでした（シート ' + row + '行目）: ' + reason,
        allowed_mentions: { parse: [] }
      })
    });
  } catch (err) { /* 運営への警告が失敗しても、シートに理由は残っている */ }
}

function rgSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('RESPONSE_SHEET_ID');
  if (!id) throw new Error('スクリプト プロパティ RESPONSE_SHEET_ID が未設定です');
  return SpreadsheetApp.openById(id);
}

/** 見出し行から列番号を探す。足りなければ null */
function rgColumns_(sheet) {
  const last = sheet.getLastColumn();
  if (last < 1) return null;
  const heads = sheet.getRange(1, 1, 1, last).getValues()[0].map(String);
  const at = function (word) {
    for (let i = 0; i < heads.length; i++) if (heads[i].indexOf(word) !== -1) return i + 1;
    return 0;
  };
  const cols = { id: at('Discord ID'), check: at(RG_COL_CHECK), result: at(RG_COL_RESULT) };
  return cols.id && cols.check && cols.result ? cols : null;
}

function rgEnsureColumns_(sheet) {
  const heads = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  if (!heads.some(function (h) { return h.indexOf('Discord ID') !== -1; })) {
    throw new Error('1行目に「Discord ID」を含む見出しが見つかりません');
  }
  const add = function (name) {
    if (heads.some(function (h) { return h.indexOf(name) !== -1; })) return;
    const col = sheet.getLastColumn() + 1;
    sheet.getRange(1, col).setValue(name);
    heads.push(name);
    if (name === RG_COL_CHECK) {
      sheet.getRange(2, col, Math.max(sheet.getMaxRows() - 1, 1), 1).insertCheckboxes();
    }
  };
  add(RG_COL_CHECK);
  add(RG_COL_RESULT);
}
