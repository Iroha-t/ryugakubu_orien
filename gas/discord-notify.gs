/**
 * Googleフォームに回答が届いたら、運営用Discordチャンネルに通知する。
 * あわせて、送られたDiscord IDがサーバーにいるかを調べて、通知に書き添える（任意）。
 * ロールの付与はしない。見つかったかどうかを見て、運営が手で付ける。
 *
 * 設定方法（README「Discord通知」）:
 * 1. フォームの編集画面 ⋮ → スクリプトエディタ を開き、このファイルの中身を貼る
 * 2. プロジェクトの設定 → スクリプト プロパティ に DISCORD_WEBHOOK_URL を追加する
 * 3. トリガー → トリガーを追加 → onFormSubmit / フォームから / フォーム送信時
 *
 * サーバー内のID確認（任意。やらなくても通知は届く）:
 * 4. スクリプト プロパティに次の2つも追加する
 *    DISCORD_BOT_TOKEN … 確認用Botのトークン（README参照。Botに付ける権限は不要）
 *    DISCORD_GUILD_ID  … 留学部サーバーのID
 *    どちらかが空のときは、確認をせずに通常の通知だけを送る。
 */
function onFormSubmit(e) {
  const url = PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK_URL');
  if (!url) throw new Error('スクリプト プロパティ DISCORD_WEBHOOK_URL が未設定です');

  const answers = {};
  e.response.getItemResponses().forEach(function (r) {
    answers[r.getItem().getTitle()] = String(r.getResponse() || '').trim();
  });
  const pick = function (word) {
    const key = Object.keys(answers).find(function (k) { return k.indexOf(word) !== -1; });
    return key ? answers[key] : '';
  };
  const id = pick('Discord ID');
  const display = pick('表示名');
  const nick = pick('ニックネーム');

  const lines = [
    '🎓 オリエンテーション修了: **' + id + '**',
    display ? '表示名: ' + display : '',
    nick ? 'ニックネーム: ' + nick : '',
    formatMemberCheck_(checkMember_(id)),
    '→ 内容を確認して、運営がDiscordで部員ロールを付けてください（自動では付きません）'
  ].filter(String);

  postToDiscord_(url, lines.join('\n'));
}

/** 動作確認用: 手動で実行すると「テスト通知」が届く */
function testWebhook() {
  const url = PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK_URL');
  postToDiscord_(url, 'テスト通知（オリエン修了通知の接続確認）');
}

/** ID確認だけを試す。下の TEST_ID を書き換えて実行し、ログ（表示 → ログ）を見る */
function testMemberCheck() {
  const TEST_ID = 'ここに確認したいDiscord IDを書く';
  Logger.log(formatMemberCheck_(checkMember_(TEST_ID)));
}

function postToDiscord_(url, content) {
  UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    // allowed_mentions を空にして、入力内容で @everyone などが飛ばないようにする
    payload: JSON.stringify({ content: content, allowed_mentions: { parse: [] } })
  });
}

/**
 * サーバーの中にそのIDの人がいるかを調べる。ロールは変えない（読むだけ）。
 * 戻り値: { status, members, detail }
 *   status: 'exact'（完全一致が1人）/ 'candidates'（近い候補のみ）/ 'none'（見つからない）
 *           'skipped'（Bot未設定）/ 'error'（確認に失敗）
 * ここで失敗しても、通知そのものは必ず送る。
 */
function checkMember_(rawId) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('DISCORD_BOT_TOKEN');
  const guild = props.getProperty('DISCORD_GUILD_ID');
  if (!token || !guild) return { status: 'skipped', members: [] };

  const id = normalizeId_(rawId);
  if (!id) return { status: 'none', members: [] };

  try {
    const res = UrlFetchApp.fetch(
      'https://discord.com/api/v10/guilds/' + encodeURIComponent(guild) +
        '/members/search?limit=10&query=' + encodeURIComponent(id),
      { method: 'get', headers: { Authorization: 'Bot ' + token }, muteHttpExceptions: true }
    );
    const code = res.getResponseCode();
    if (code !== 200) {
      return { status: 'error', members: [], detail: describeError_(code) };
    }
    return classifyMembers_(id, JSON.parse(res.getContentText()));
  } catch (err) {
    return { status: 'error', members: [], detail: String(err && err.message || err) };
  }
}

/** 入力されたIDをそろえる（先頭の@、前後の空白、大文字小文字を無視する） */
function normalizeId_(raw) {
  return String(raw || '').trim().replace(/^@/, '').toLowerCase();
}

/** 検索結果から、完全一致・近い候補・なし を判定する */
function classifyMembers_(id, list) {
  const members = (list || []).map(function (m) {
    const u = m.user || {};
    return {
      username: String(u.username || '').toLowerCase(),
      name: m.nick || u.global_name || u.username || ''
    };
  });
  const exact = members.filter(function (m) { return m.username === id; });
  if (exact.length === 1) return { status: 'exact', members: exact };
  if (exact.length > 1) return { status: 'candidates', members: exact };
  if (members.length) return { status: 'candidates', members: members };
  return { status: 'none', members: [] };
}

function describeError_(code) {
  if (code === 401) return 'Botのトークンが正しくありません';
  if (code === 403) return 'Botに権限がありません（SERVER MEMBERS INTENT がオフ、またはBotがサーバーにいません）';
  if (code === 404) return 'サーバーIDが正しくありません';
  if (code === 429) return 'リクエストが多すぎます。しばらくしてからもう一度';
  return 'Discordから想定外の応答がありました（コード ' + code + '）';
}

function formatMemberCheck_(r) {
  const show = function (m) { return m.name + '（@' + m.username + '）'; };
  switch (r.status) {
    case 'exact':
      return '🔎 サーバー確認: ✅ 見つかりました → ' + show(r.members[0]);
    case 'candidates':
      return '🔎 サーバー確認: ⚠️ 完全一致はありません。近い候補 → ' + r.members.slice(0, 5).map(show).join('、');
    case 'none':
      return '🔎 サーバー確認: ❌ 見つかりません（IDの打ち間違いか、まだサーバーに入っていない可能性があります）';
    case 'error':
      return '🔎 サーバー確認: ❔ 確認できませんでした（' + r.detail + '）';
    default:
      return ''; // skipped: Bot未設定のときは何も書かない
  }
}
