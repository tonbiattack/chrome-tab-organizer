# Tab Organizer

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4.svg)](manifest.json)
[![Chrome](https://img.shields.io/badge/Chrome-102%2B-4285F4.svg?logo=googlechrome&logoColor=white)](#動作環境)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E.svg?logo=javascript&logoColor=black)](package.json)

> タブを、サービスごとに片づける。重複を消して、グループにまとめる Chrome 拡張。

**Tab Organizer** は、重複タブの削除とサービス単位のタブ整理をワンクリックで行う Manifest V3 Chrome 拡張です。標準ルールによるグルーピングに加えて、Jira の課題キーや Google Doc ID、任意の URL パターンを組み合わせたカスタムルールで、開いているタブを目的の単位にまとめられます。実行前のプレビューと Undo を備え、タブを失わないように設計しています。

<p align="center">
  <img src="icons/icon128.png" width="96" alt="Tab Organizer のアイコン">
</p>

## スクリーンショット

| ポップアップ | 全ウィンドウ整理のプレビュー |
| --- | --- |
| ![ポップアップ](docs/screenshots/popup.png) | ![全ウィンドウ整理のプレビュー](docs/screenshots/preview.png) |

## 主な機能

| 機能 | 説明 |
| --- | --- |
| 重複タブの削除 | 同じ URL のタブを 1 枚に。アクティブタブとピン留めタブは保護し、`#hash` を無視するか区別するかを選べます |
| サービス単位の整理 | 28 件の標準ルールでタブをグループ化し、グループ単位で並び替えます |
| 全ウィンドウの一括整理 | チェックボックスの状態に関係なく、開いているすべてのウィンドウをまとめて整理できます |
| グループ単位のウィンドウ集約（任意） | 整理時に、同じ名前のグループを 1 つのウィンドウへ集約できます。すべてのタブを 1 つにまとめるのではなく、グループごとに集約します。集約は Undo できないため、プレビューで確認してから実行します |
| 実行前プレビュー | グループ名・色・タブ数・移動件数を確認してから実行。キャンセルすれば何も変わりません |
| Undo | 直前の整理・重複削除を 5 分以内なら元に戻せます。削除したタブは URL から開き直します |
| カスタムルール | Jira 課題キー・Google Doc ID・URL パターンを組み合わせ、任意のグループ名と色で整理できます |
| ルールの優先順位 | カスタムルールを並び替え、標準ルールとの優先関係を選べます |
| 外部設定ファイル | AI や CLI で編集した JSON を読み込み、必要なときに再読み込みできます |
| GitHub リポジトリ単位の整理 | `github.com/{owner}/{repo}` ごとにグループ化できます（任意） |
| 自動グループ化 | オプトインで、タブを開いたときにそのウィンドウだけを自動整理します |
| 自動グループ解除 | オプトインで、グループ化から指定時間（1〜1440 分）が経過したら、拡張が管理するグループだけを自動で解除します。タブは閉じません |
| 折りたたみ制御 | 「展開する」「折りたたむ」「既存の状態を維持」から選べます。アクティブタブを含むグループは展開したままです |
| タブグループの一括解除 | 開いているグループを、タブを閉じずにまとめて解除します。残したいグループ名は除外設定で指定できます |

### 安全に整理するための設計

- **実行前に確認する** — 整理はプレビュー → 実行の 2 段階です。
- **保護する** — ピン留めタブとアクティブタブは重複削除の対象から外します。手動で作ったグループは、ルール名と一致しない限り変更しません。
- **戻せる** — 整理と重複削除の直前状態を記録し、5 分間は Undo できます。
- **ローカルだけで動く** — タブ URL の判定はすべて端末内で行い、外部サーバーへ送信しません。

## 動作環境

- Google Chrome 102 以降（Manifest V3 / `chrome.tabGroups` / `chrome.storage.session`）
- Windows / macOS / Linux
- デベロッパーモードでの読み込みに対応（Chrome Web Store では未公開です）

## インストール

1. このリポジトリを取得します。

```bash
git clone https://github.com/tonbiattack/chrome-tab-organizer.git
cd chrome-tab-organizer
```

2. Chrome で `chrome://extensions/` を開きます。
3. 右上の **デベロッパーモード** を ON にします。
4. **パッケージ化されていない拡張機能を読み込む** をクリックします。
5. このリポジトリのフォルダを選択します。
6. ツールバーから **Tab Organizer** を開きます（必要に応じてピン留めしてください）。

ソースを変更したあとは、`chrome://extensions/` でこの拡張の更新ボタンを押すと反映されます。

## 使い方

1. 整理したいタブが入っているウィンドウを開きます。
2. ツールバーから **Tab Organizer** を開きます。
3. 目的の操作を選びます。整理系のボタンは、まずプレビューが表示されます。

| 操作 | 内容 |
| --- | --- |
| 重複タブを削除 | 現在のウィンドウの重複 URL を 1 枚にします |
| ドメインごとに整理 | 現在のウィンドウ（`全ウィンドウを対象にする` が ON なら全ウィンドウ）をサービス単位でグループ化します |
| すべてのウィンドウを整理 | チェックの状態に関係なく、全ウィンドウを対象にプレビューを作ります |
| すべてのタブグループを解除 | 開いているグループを、タブを閉じずに解除します（`解除しないグループ名` に一致するものは残します） |
| 直前の操作を元に戻す | 直近 5 分以内の整理・重複削除を復元します |

- プレビューで内容を確認し、**整理を実行** を押したときだけ実際に並び替えます。
- **キャンセル** を押すと何も変更しません。
- `全ウィンドウを対象にする`、`自動グループ化`、`自動解除`、`重複タブの判定`、`整理後のグループ`、`GitHub のグループ化` などの設定は保存され、次回以降も引き継がれます。
- `すべてのウィンドウを整理` の隣の **グループごとに1つのウィンドウにまとめる** を ON にすると、整理のあと、同じ名前のグループをタブ数が最も多いウィンドウへ集約します（同数ならウィンドウ ID が小さい方）。すべてのタブを 1 つのウィンドウへまとめるわけではなく、グループ単位で移動します。グループの移動自体は Undo できないため、プレビューに警告が表示され、実行時に直前の Undo 履歴は破棄されます。
- **自動グループ解除** を ON にすると、整理・自動グループ化のあと指定時間が経過した時点で、拡張が管理するグループだけを解除します（タブは閉じません）。時間は 1〜1440 分で指定できます。Chrome の再起動や拡張の更新後も、設定が ON なら予約し直します。
- **解除しないグループ名** はカンマ区切りで指定します。前後空白と大文字小文字は無視して完全一致し、手動解除と自動解除の両方で残されます。
- Chrome に「保存」したタブグループは拡張 API の対象外のため、この拡張からは削除できません。保存済みグループは Chrome のタブグループ画面から操作してください。

### ショートカット

| 操作 | 既定のキー |
| --- | --- |
| 重複タブを削除 | `Alt+Shift+D` |
| ドメインごとに整理 | `Alt+Shift+G` |
| タブグループをすべて解除 | `Alt+Shift+U` |

popup には現在の割り当てが表示されます。Chrome 側で変更した場合も、popup を開き直すと追従します。

## グループルール

標準ルールは [`src/group-rules.json`](src/group-rules.json) で一元管理しています。

| サービス | 判定パターン | グループカラー |
| --- | --- | --- |
| Confluence | `confluence.*`, `*.atlassian.net/wiki` | シアン |
| Jira | `jira.*`, `*.atlassian.net` | 青 |
| GitHub | `github.com` | 紫 |
| Slack | `app.slack.com` | 黄 |
| Notion | `notion.so` | グレー |
| Gemini | `gemini.google.com` | シアン |
| ChatGPT | `chatgpt.com`, `chat.openai.com` | シアン |
| Claude | `claude.ai` | オレンジ |
| Perplexity | `perplexity.ai` | シアン |
| DeepSeek | `chat.deepseek.com`, `deepseek.com` | 青 |
| Muse | `muse.ai` | 紫 |
| Google | `docs.google.com`, `drive.google.com` | 緑 |
| Gmail | `mail.google.com` | 赤 |
| Calendar | `calendar.google.com` | オレンジ |
| Google Maps | `maps.google.com`, `google.com/maps` | 緑 |
| YouTube | `youtube.com`, `youtu.be` | 赤 |
| Amazon | `amazon.co.jp`, `amazon.com`, `amzn.to` | オレンジ |
| Spotify | `open.spotify.com` | 緑 |
| Netflix | `netflix.com` | 赤 |
| Discord | `discord.com` | 紫 |
| Figma | `figma.com` | ピンク |
| X | `x.com`, `twitter.com` | グレー |
| Cloudflare | `dash.cloudflare.com`, `cloudflare.com` | オレンジ |
| Qiita | `qiita.com` | 緑 |
| Zenn | `zenn.dev` | 青 |
| note | `note.com` | グレー |
| Hatena | `hatena.ne.jp`, `hatenablog.com` | 青 |
| Stack Overflow | `stackoverflow.com` | オレンジ |

ルールの追加・変更方法は [docs/customization.md](docs/customization.md) にまとめています。

## カスタムルール

popup から、次の要素を自由に組み合わせたルールを追加できます。

- **Jira 課題キー** — `PROJ-101, PROJ-102` のようにカンマ区切りで指定。`現在のJiraタブから取得` で開いているタブから抽出できます。
- **Google Doc ID** — ドキュメント・スプレッドシート・スライド・フォームの ID。`現在のGoogleドキュメントタブから取得` で抽出できます。
- **URL パターン** — 正規表現、または改行・カンマ区切りのドメイン。

複数のルールに一致したタブは、優先順位の高いルールでグループ化されます。一覧の ↑↓ でカスタムルールを並び替えられ、`優先順位` で標準ルールとカスタムルールのどちらを優先するかを選べます（既定はカスタムルール優先）。ルールは JSON でインポート / エクスポートできます。

## 外部設定ファイル（AI・CLI 連携）

`設定を書き出す` で現在の設定を 1 つの JSON に保存し、`設定ファイルを選択` で読み込めます。反映後に外部で編集した場合は、`再読み込み` で最新の内容を再適用できます。

```json
{
  "version": 1,
  "collapseMode": "preserve",
  "urlComparison": "exact",
  "rulePriorityMode": "standard-first",
  "enabledRules": ["GitHub", "Jira"],
  "customRules": [
    {
      "id": "rule-sprint-42",
      "name": "Sprint 42",
      "color": "red",
      "issueKeys": ["ABC-12"],
      "patterns": []
    }
  ]
}
```

- 形式は [`docs/settings-schema.json`](docs/settings-schema.json)、記入例は [`docs/settings-example.json`](docs/settings-example.json) を参照してください。
- 省略したキーは現在の設定を維持します。`customRules` の配列順は優先順位として扱います。
- 不正な JSON、未知のキー、未対応の色・正規表現・標準ルール名は拒否し、現在の設定は変更しません。
- 読み取り対象はユーザーが選択したファイルだけです。`host_permissions` を追加せず、File System Access API の許可に従います。

## 権限

| 権限 | 用途 |
| --- | --- |
| `tabs` | タブ一覧の取得、移動、削除 |
| `tabGroups` | タブグループの作成と更新 |
| `storage` | popup 設定とカスタムルールの保存 |
| `alarms` | 自動グループ解除のタイマー |

外部設定ファイルの読み取りには File System Access API を使い、ユーザーが選択したファイルだけにアクセスします。`host_permissions` や広範なファイル権限は要求しません。

## プライバシー

この拡張はタブ URL をローカルで読み取り、重複判定やグループ判定に使います。保存するのは次の設定だけです。

- `全ウィンドウを対象にする` の状態
- `グループごとに1つのウィンドウにまとめる` の状態
- `自動グループ化` と `自動グループ解除` の ON / OFF、自動解除までの時間、解除しないグループ名
- `重複タブの判定`（hash を無視するか区別するか）
- `整理後のグループ` と `GitHub のグループ化` の設定
- 標準ルールの有効 / 無効
- カスタムルールと、その並び順・優先順位
- 外部設定ファイルとして選択したファイルのハンドル（IndexedDB。ファイル内容そのものは保存しません）

これらは `chrome.storage.local` に保存され、外部サーバーへ送信しません。Undo 用のスナップショットだけは `chrome.storage.session` に 5 分間保持し、ブラウザ終了時に破棄します。分析ツールやトラッキングもありません。

## 開発

```bash
npm install
npm test
```

カバレッジを確認する場合:

```bash
npm run test:coverage
```

### プロジェクト構成

```text
.
├── manifest.json
├── background.js
├── popup.html
├── popup.js
├── src/
│   ├── auto-grouping.mjs
│   ├── auto-ungroup.mjs
│   ├── github-repository.mjs
│   ├── group-rules.json
│   ├── popup-logic.mjs
│   ├── settings-file.mjs
│   ├── tab-organizer-core.mjs
│   ├── tab-organizer-planner.mjs
│   ├── tab-organizer-undo.mjs
│   └── tab-organizer.mjs
├── tests/
│   ├── adapter.test.mjs
│   ├── auto-grouping.test.mjs
│   ├── core.test.mjs
│   ├── github-repository.test.mjs
│   ├── planner.test.mjs
│   ├── popup-logic.test.mjs
│   ├── settings-file.test.mjs
│   └── undo.test.mjs
├── scripts/
│   └── generate-icons.js
└── docs/
    ├── customization.md
    ├── development.md
    ├── settings-example.json
    └── settings-schema.json
```

主要ファイル:

- `src/group-rules.json` — 標準グループルールの単一定義
- `src/tab-organizer-core.mjs` — URL 判定・ルール照合・管理グループ判定（Chrome API 非依存）
- `src/tab-organizer-planner.mjs` — 重複削除・整理の計画を立てる純粋ロジック
- `src/tab-organizer-undo.mjs` — Undo 用スナップショットと復元手順
- `src/tab-organizer.mjs` — planner の計画を Chrome API で実行するアダプタ
- `src/popup-logic.mjs` — popup の設定復元・カスタムルール操作
- `src/settings-file.mjs` — 外部設定ファイルの検証・シリアライズ
- `src/auto-grouping.mjs` — 自動グループ化のデバウンスと実行制御
- `src/auto-ungroup.mjs` — 自動グループ解除の時間・除外名の正規化

開発時の補足は [docs/development.md](docs/development.md)、ルールのカスタマイズは [docs/customization.md](docs/customization.md) を参照してください。

## 制約と注意

- `chrome://` と `chrome-extension://` は整理対象から除外されます。
- グループ化時は、ルール名と一致する既存グループだけを解除して再構成します。手動グループでも、ルール名と同じタイトルを付けると管理対象として扱われます。
- Undo は整理・重複削除の直前 1 回分のみです。削除したタブは URL から開き直すため、フォーム入力やスクロール位置などのページ状態は復元されません。
- Jira の親子関係そのものは Jira API から取得していません。現時点では課題キー集合をユーザーが定義する方式です。
- 自動グループ化はタブの作成・URL 変更が対象です。既に開いているタブは、手動で `ドメインごとに整理` を実行するまで整理されません。
- 自動グループ化のデバウンスはサービスワーカーのメモリ上で行います。サービスワーカーが停止すると予約中のイベントは失われますが、設定は保存領域から読み直すため、次のイベントで再開します。
- 自動グループ解除のタイマーは `chrome.alarms` で管理します。グループ化が起きるたびに予約し直すため、最後のグループ化から指定時間後に解除されます。解除対象は拡張が管理するグループだけで、`解除しないグループ名` に一致するグループは残します。
- Chrome に保存したタブグループは拡張 API から参照・削除できません。`chrome.tabGroups` が扱うのは開いているグループだけです。
- GitHub のリポジトリ単位グループ化は URL から `owner/repo` を判定します。GitHub API は呼び出しません。
- 会社管理の Chrome 環境では、未署名拡張の読み込みが制限されることがあります。

## ライセンス

[MIT](LICENSE)
