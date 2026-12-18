# みんなの留学部 オリエンテーションWeb

ミーティングに参加できない部員が、自分のペースでオリエンテーションを受けるためのページです。
最後のクイズに全問正解すると Discord ID を送信でき、運営がそのIDを検索してチャンネル権限を付けます。

- 公開: GitHub Pages（https://iroha-t.github.io/ryugakubu_orien/ 、`main` ブランチを公開）。ビルドなし。`main` を更新すると、1〜2分で自動で反映されます
- リポジトリは公開設定なので、`index.html` やメンター写真は誰でも読めます。Webhook URL などの秘密情報は書かないでください
- 検索エンジンには載らない設定です（`noindex` と `robots.txt`）。リンクはDiscordの中だけで配ってください。

## ファイル

| ファイル | 中身 |
| --- | --- |
| `index.html` | サイト全体（文章・動き・効果音・クイズ・メンター・フォーム設定）。1ファイルで完結 |
| `img/` | スライドから切り出した画像（`img/mentors/` はメンター写真） |
| `gas/discord-notify.gs` | フォーム回答をDiscordに通知するスクリプト（フォーム側に貼る） |

## 文章やクイズを直すには

GitHubでファイルを開き、鉛筆アイコン（Edit）で直して「Commit changes」を押すと、1〜2分でサイトに反映されます。

- 設定はすべて `index.html` の `<script>` 冒頭にまとまっています
- クイズ: `QUIZ`。`o` が選択肢、`a` が正解の番号（0から数える）、`e` が正解時の解説
- 文章: `index.html` の `<section class="step" ...>` ごとに1ステップ。その中の `class="slide"` が1枚ずつ浮き上がるカードです。カードを増やすときは `<div class="slide card">…</div>` を足すだけで、ドットと「次のカード」は自動で付きます。隣り合うカードを1枚にまとめて見せる設定は、`<script>` の `mergeSlides(ゲート番号, [[列1のカード番号],[列2のカード番号]])` の行です（パソコンは横並び、スマホは縦並び）
- メンター診断: `MENTORS`。`regions`（例: `["アメリカ"]`）と `fields`（例: `["理系・エンジニア"]`）を入れたメンターだけが診断結果に出ます。地域・分野の名前は `REGIONS` / `FIELDS` と同じ表記にしてください。写真と名前の対応は入れる前に確認してください
- 完了画面の「Discordへ出発！」: `CONFIG.discordUrl` にサーバーの招待リンクやチャンネルURLを入れると、押したときにそこへ移動します（空なら演出のみ）

## Googleフォームの接続

`index.html` の `CONFIG.form` に、フォームの各質問の `entry.数字` を入れます。

1. フォームの編集画面 → ︙ → 「事前入力したURLを取得」
2. 3つの質問に適当な文字（例: aaa, bbb, ccc）を入れて「リンクを取得」→ コピー
3. URLの中の `entry.123456=aaa` の `entry.123456` 部分をそれぞれ `discordId` / `displayName` / `nickname` に入れる

`discordId` が空の間は「プレビュー版」として動き、送信はされません。

## Discord通知

`gas/discord-notify.gs` の先頭コメントの手順どおりに設定します。Webhook URL はスクリプト プロパティにだけ保存し、このリポジトリには書かないでください（公開されるため）。

## 運営メンバーで管理する

- このリポジトリ: Settings → Collaborators で運営メンバーを追加（または Organization に移管）
- Googleフォームと回答スプレッドシート: 共有から運営メンバーを編集者に追加

## ロール付与の通知（本人へメンション）

運営が Discord で部員ロールを付けたあと、回答シートの「ロール付与済み」にチェックを入れると、歓迎チャンネルに
「@○○さん、部員ロールが付きました🎉 まずは #自己紹介 へどうぞ」と**本人へメンション付き**で投稿されます。
ロールは自動では付きません（これまでどおり運営が手で付けます）。

- スクリプト: `gas/role-granted-notify.gs`（フォームのスクリプトエディタに新しいファイルとして貼る。`discord-notify.gs` と同じプロジェクトでOK）
- 送るのは、Discord IDが**完全一致する1人**のときだけ。見つからない・候補が複数のときは送らず、シートの「通知結果」に理由が書かれ、運営用チャンネルにも警告が出ます
- 同じ行には2回送りません（「通知結果」が「送信済み」の行はスキップ）。やり直すときは「通知結果」を消してチェックを入れ直します
- メンションは本人だけに飛びます（`@everyone` などは無効）
- 文面は固定のテンプレートで、`rgMessage_` を直すと変えられます

設定（サーバー管理者の作業）:

1. Bot を作る（サーバーの管理者の作業。Botは「IDの人を探す」ためだけに使い、権限は何も付けません）
   1. [Discord Developer Portal](https://discord.com/developers/applications) で「New Application」を作る（名前例: 留学部ID確認）
   2. 左メニュー「Bot」→「Reset Token」でトークンをコピーする（一度しか表示されないので、すぐスクリプト プロパティ `DISCORD_BOT_TOKEN` に貼る）
   3. 同じ画面で「Privileged Gateway Intents」の **SERVER MEMBERS INTENT をオン**にして保存する（オフだと検索が 403 エラーになる）。「Public Bot」はオフにしておく
   4. 左メニュー「OAuth2 → URL Generator」で scope は `bot` だけにチェックし、権限は何もチェックしない。出てきたURLを開いて、留学部のサーバーに招待する
   5. Discordの設定 → 詳細設定 → 開発者モードをオンにし、サーバー名を右クリック →「サーバーIDをコピー」（`DISCORD_GUILD_ID` に使う）
2. 歓迎チャンネルで「チャンネルの編集 → 連携サービス → ウェブフック」から Webhook を作り、URLをコピー
3. Apps Script のスクリプト プロパティに追加: `DISCORD_BOT_TOKEN` / `DISCORD_GUILD_ID` / `DISCORD_WELCOME_WEBHOOK_URL` / `DISCORD_INTRO_CHANNEL_ID`（#自己紹介 のチャンネルID。なくても動き、その場合は文字だけ） / `RESPONSE_SHEET_ID`（回答シートのURLの `/d/` と `/edit` の間）
4. `setupRoleTrigger` を1回実行（シートに「ロール付与済み」「通知結果」の列を足し、チェック時のトリガーを作る。権限の承認を求められます）
5. テスト行にチェックを入れる前に `dryRunRoleNotice` を実行すると、送る文面がログに出ます（Discordには送られません）

Webhook URL と Bot トークンは秘密情報です。リポジトリやチャットには書かないでください。
