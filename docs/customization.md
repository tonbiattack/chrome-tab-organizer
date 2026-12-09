# Customization Guide

この拡張では、標準ルールとカスタムルールの 2 種類を使えます。

- 標準ルール: [src/group-rules.json](../src/group-rules.json)
- カスタムルール: popup から追加し、`chrome.storage.local` に保存

通常の利用では popup からカスタムルールを追加するだけで十分です。コード編集は、標準ルールそのものを増やしたいときだけ必要です。

## popup から追加できるルール

カスタムルールは 1 つのフォームで定義します。`Jira課題キー` `Google Doc ID` `URLパターン` の 3 つを任意に組み合わせられ、1 件以上入っていれば保存できます。

入力できる内容:

- `グループ名`: タブグループ名
- `グループ色`: 横並びのカラーパレットから選択する Chrome タブグループ色
- `Jira課題キー`: `PROJ-101` のようなキーの一覧
- `Google Doc ID`: Google ドキュメント、スプレッドシート、スライド、フォーム、図形描画の ID 一覧
- `URLパターン`: 正規表現の一覧

Jira 課題キーは次のような URL にマッチします。

- `https://company.atlassian.net/browse/PROJ-101`
- `https://company.atlassian.net/jira/software/...?...&selectedIssue=PROJ-101`

Google Doc ID は次のような URL にマッチします。

- `https://docs.google.com/document/d/<doc-id>/edit`
- `https://docs.google.com/spreadsheets/d/<doc-id>/edit`
- `https://docs.google.com/presentation/d/<doc-id>/edit`

URL パターンは正規表現をカンマ区切りまたは改行区切りで指定します。

例:

- `figma\.com`
- `miro\.com`
- `docs\.company\.example`

使い方の例:

1. 親課題や関連ドキュメントのタブを開く
2. popup の `現在のJiraタブから取得` や `現在のGoogleドキュメントタブから取得` を必要に応じて使う
3. `グループ名` に `親課題A` や `Sprint 42` を入れる
4. 必要なら `URLパターン` に Figma や Miro など追加でまとめたい条件を書く
5. `カスタムルールを追加` を押す

## ルールの構造

各ルールは次の形です。

```js
{
  name: "GitHub",
  color: "purple",
  patterns: [/github\.com/i]
}
```

項目の意味:

- `name`: タブグループ名として表示される文字列
- `color`: Chrome のタブグループ色
- `patterns`: URL に対して評価する正規表現の配列
- `issueKeys`: Jira 課題キーの配列
- `docIds`: Google ドキュメント ID の配列

## コードで標準ルールを追加する

例として Figma を追加する場合:

```js
{ name: "Figma", color: "pink", patterns: [/figma\.com/i] }
```

追加場所:

1. `src/group-rules.json` にルールを追加する

標準ルールは JSON を単一のソースとして持ち、Node 側と browser 側で `RegExp` に変換しています。

## 現在の標準ルール一覧

| サービス | パターン | 色 |
| --- | --- | --- |
| Confluence | `confluence.*`, `atlassian.net/wiki` | cyan |
| Jira | `jira.*`, `atlassian.net` | blue |
| GitHub | `github.com` | purple |
| Slack | `app.slack.com` | yellow |
| Notion | `notion.so` | grey |
| Gemini | `gemini.google.com` | cyan |
| ChatGPT | `chatgpt.com`, `chat.openai.com` | cyan |
| Claude | `claude.ai` | orange |
| Perplexity | `perplexity.ai` | cyan |
| DeepSeek | `chat.deepseek.com`, `deepseek.com` | blue |
| Muse | `muse.ai` | purple |
| Google | `docs.google.com`, `drive.google.com` | green |
| Gmail | `mail.google.com` | red |
| Calendar | `calendar.google.com` | orange |
| Google Maps | `maps.google.com`, `google.com/maps` | green |
| YouTube | `youtube.com`, `youtu.be` | red |
| Amazon | `amazon.co.jp`, `amazon.com`, `amzn.to` | orange |
| Spotify | `open.spotify.com` | green |
| Netflix | `netflix.com` | red |
| Discord | `discord.com` | purple |
| Figma | `figma.com` | pink |
| X | `x.com`, `twitter.com` | grey |
| Cloudflare | `dash.cloudflare.com`, `cloudflare.com` | orange |
| Qiita | `qiita.com` | green |
| Zenn | `zenn.dev` | blue |
| note | `note.com` | grey |
| Hatena | `hatena.ne.jp`, `hatenablog.com` | blue |
| Stack Overflow | `stackoverflow.com` | orange |

## 色の候補

Chrome のタブグループが受け付ける色名は次のとおりです。

- `blue`
- `cyan`
- `green`
- `grey`
- `orange`
- `pink`
- `purple`
- `red`
- `yellow`

popup では上記の色を横並びパレットで表示し、色見本を見ながら選択できます。

`teal` は Chrome API では使えないため指定しないでください。未定義の色名を指定した場合、popup の凡例表示ではフォールバック色が使われます。

## 正規表現を書くときの注意

- ドメイン判定だけなら大文字小文字を無視する `i` フラグを付ける
- 必要以上に広いパターンにしない
- サブドメインも拾いたいときは `jira\.` や `atlassian\.net` のように書く

例:

- `/github\.com/i`
- `/app\.slack\.com/i`
- `/atlassian\.net/i`

## 変更後の確認

1. `npm test` を実行する
2. Chrome 拡張を再読み込みする
3. popup の `標準ルール` または `カスタムルール` 一覧に反映されていることを確認する
4. 対象サイトのタブで `ドメインごとに整理` を実行する

## 補足

重複判定ロジックは `GROUP_RULES` とは別で、`normalizeUrl()` により URL のハッシュだけを除去して比較しています。  
クエリパラメータは保持されるため、`?page=1` と `?page=2` は別タブとして扱われます。

カスタムルールは popup から削除・無効化できます。保存先は `chrome.storage.local` なので、拡張を再読み込みしても残ります。

カスタムルールは JSON ファイルとしてエクスポートし、別の環境へインポートできます。対象はカスタムルールのみで、標準ルールの有効 / 無効状態は含みません。

popup の `外部設定ファイル` を使うと、標準ルールの有効状態・カスタムルール・優先順位をまとめて JSON で管理できます。`allWindows`・`mergeWindows`・`autoGrouping`・`autoUngroup` などの popup 設定も同じファイルで管理できます。形式は [settings-schema.json](settings-schema.json)、例は [settings-example.json](settings-example.json) を参照してください。カスタムルールの配列順が優先順位になります。

`すべてのタブグループを解除` ボタンは、開いているタブグループをタブごと閉じずに解除します。`解除しないグループ名` に一致するタイトルのグループは残します。`全ウィンドウを対象にする` が ON の場合は全ウィンドウが対象になります。

自動グループ解除は、グループ化のあと `autoUngroupMinutes` 分が経過した時点で、拡張が管理するグループだけを解除します。こちらも `解除しないグループ名` を尊重します。Chrome に「保存」したタブグループは拡張 API の対象外で、この拡張からは削除できません。

手動で作ったグループでも、タイトルがルール名と一致している場合は管理対象とみなされます。逆に、タイトルが一致しない手動グループには触れません。
