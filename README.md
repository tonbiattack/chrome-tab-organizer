# Chrome Tab Organizer

重複タブの削除と、サービス単位のタブ整理をワンクリックで行う Chrome 拡張です。  
標準ルールによるグルーピングに加えて、popup から複合カスタムルールを追加し、Jira の課題キーや Google Doc ID、任意の URL パターンを組み合わせて整理できます。

## できること

- 重複タブを削除する（ピン留め・アクティブタブは保護）
- サービスごとにタブを並び替えてグループ化する
- 開いているすべてのウィンドウをまとめて整理する
- 整理の実行前にグループ名・色・タブ数・移動件数をプレビューする
- popup からショートカットキーを確認する
- `全ウィンドウ対象` やルール有効状態を保存する
- popup からカスタムルールを追加・削除する
- Jira 課題キーや Google Doc ID を使って任意名のグループを作る
- カスタムルールを JSON でインポート / エクスポートする
- カスタムルールの優先順位を並び替え、標準ルールとの優先関係を選ぶ
- 外部 JSON 設定ファイルを読み込み、AI や CLI で編集した設定を再読み込みする
- 拡張が管理するグループだけを解除する
- 直前の整理・重複削除を元に戻す（5分以内）
- オプトインで、タブを開いたときに自動でグループ化する

## 動作概要

### 1. 重複タブを削除

- 現在のウィンドウ内のタブを走査します
- 同じ URL はアクティブタブ → ピン留めタブ → 先頭タブの優先順で 1 件だけ残します
- ピン留めタブとアクティブタブは削除しません
- URL 比較は既定で `#hash` を無視します。設定で `#以降も区別` に切り替えると、SPA の hash 違いを別ページとして残します
- `chrome://` と `chrome-extension://` は対象外です

例:

- `https://example.com/page#top`
- `https://example.com/page#comments`

上記 2 件は同じページとして扱われ、片方だけ残ります。

### 2. ドメインごとに整理

- 現在のウィンドウ内の通常タブを対象にします。`すべてのウィンドウを整理` を使うと、開いている全ウィンドウをまとめて整理できます（`全ウィンドウを対象にする` の状態に関係なく実行）
- ルールに一致したサービスごとにタブをまとめます
- 既存のタブグループがある場合は、ルール名と一致するグループだけを解除して再構成します
- 手動で作ったグループは、タイトルがルール名と一致しない限り維持されます
- ルールに一致しないタブは末尾に残します
- `ドメインごとに整理` を押すと、実行内容（グループ名・色・タブ数・移動件数）のプレビューが表示されます
- `すべてのウィンドウを整理` は、`全ウィンドウを対象にする` が OFF でも全ウィンドウを対象にプレビューを作ります
- `整理を実行` を押したときだけ実際に並び替え・グループ化します。`キャンセル` で変更しません
- `整理後のグループ` で `展開する` / `折りたたむ` / `既存の状態を維持` を選べます
- `既存の状態を維持` は、同じ名前の既存グループが折りたたまれていれば折りたたんだまま、展開されていれば展開したままにします
- アクティブタブを含むグループは、どの設定でも折りたたみません

### 3. 設定の保存

- `全ウィンドウを対象にする` の状態を保存します
- `重複タブの判定`（`#以降を無視` / `#以降も区別`）を保存します
- `GitHub のグループ化`（`サービス単位` / `リポジトリ単位`）を保存します
- `整理後のグループ`（`展開する` / `折りたたむ` / `既存の状態を維持`）を保存します
- 標準ルールの有効 / 無効を保存します
- popup で追加したカスタムルールを保存します
- カスタムルールの並び順と、標準ルールとの優先関係を保存します

### 4. カスタムルール

- popup から `Jira課題キー` `Google Doc ID` `URLパターン` を自由に組み合わせたルールを追加できます
- カスタムルールには任意のグループ名と色を付けられます
- `現在のJiraタブから取得` で、開いている Jira タブ URL から課題キーを抽出できます
- `現在のGoogleドキュメントタブから取得` で、開いている Google ドキュメント URL から Doc ID を抽出できます
- カスタムルールは JSON ファイルでインポート / エクスポートできます
- 複数のルールに一致したタブは、優先順位の高いルールでグループ化されます
- 一覧の ↑↓ ボタンでカスタムルールの優先順位を並び替えられます。インポートした JSON も配列の順序を優先順位として扱います
- `優先順位` の設定で、カスタムルールと標準ルールのどちらを優先するかを選べます（既定は `カスタムルールを優先`）

Jira の使い方の例:

1. 親課題やエピックに属する Jira タブを複数開く
2. popup の `現在のJiraタブから取得` を押す
3. `グループ名` に `親課題A` や `Sprint 42` など任意名を入れる
4. `カスタムルールを追加` を押す
5. `ドメインごとに整理` を実行する

Google ドキュメントの使い方の例:

1. 関連する Google ドキュメント、スプレッドシート、スライドを複数開く
2. popup の `現在のGoogleドキュメントタブから取得` を押す
3. `グループ名` に `設計資料` や `週次レポート` など任意名を入れる
4. `カスタムルールを追加` を押す
5. `ドメインごとに整理` を実行する

### 5. 外部設定ファイル（AI・CLI 連携）

- `設定を書き出す` で、現在の設定を 1 つの JSON ファイルに保存できます
- `設定ファイルを選択` で、ユーザーが選んだ JSON を読み込んで反映します
- 反映後にファイルを外部で編集したら、`再読み込み` で最新の内容を再適用できます
- ファイル形式は [`docs/settings-schema.json`](docs/settings-schema.json)、記入例は [`docs/settings-example.json`](docs/settings-example.json) を参照してください
- AI や CLI で編集する場合は、スキーマに沿った JSON を書き、popup の `再読み込み` を押すだけです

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

- 省略したキーは現在の設定を維持します。`customRules` の配列順は優先順位として扱います
- 不正な JSON、未知のキー、未対応の色・正規表現・標準ルール名は拒否し、現在の設定は変更しません。エラーは popup に表示されます
- 読み取り対象はユーザーが選択したファイルだけです。`host_permissions` を追加せず、Chrome の File System Access の許可に従います
- 許可が失効した場合は `再読み込み` で再許可を求め、拒否された場合は `設定ファイルを選択` から選び直してください。`連携解除` で保存したファイルの関連付けを削除できます

### 6. 元に戻す（Undo）

- `ドメインごとに整理` と `重複タブを削除` の直前状態を自動で記録します
- 実行直後から 5 分間、popup に `直前の操作を元に戻す` ボタンが表示されます
- 残っているタブは並び順・グループ・色・折りたたみ状態を復元します
- 削除したタブは URL から開き直します。フォーム入力やスクロール位置などのページ状態は復元できません
- 記録は `chrome.storage.session`（メモリ）に保存され、ブラウザを閉じると消えます
- 対象は整理と重複削除のみです。`グループをすべて解除` は Undo の対象外です

### 7. 自動グループ化（オプトイン）

- popup の `タブを開いたときに自動でグループ化` を有効にすると、タブの作成・URL 変更・読み込み完了を契機に、そのウィンドウだけをルールに沿ってグループ化します
- 既定は無効です。重複タブの自動削除は行いません
- 連続するイベントは約 1.2 秒待って 1 回にまとめます。実行中は再入せず、実行直後のイベントも自分のグループ操作とみなして約 2.5 秒無視します
- ピン留めタブと、拡張が管理していない既存グループは移動・変更しません。整理の対象になるのは通常タブだけです
- 自動実行は Undo に記録しません。手動の `ドメインごとに整理` だけが Undo の対象です
- サービスワーカーが再起動するとデバウンス中の予約は失われますが、設定は毎回保存領域から読み直すため、次のイベントから通常どおり動作します
- 折りたたみ設定（`展開する` / `折りたたむ` / `既存の状態を維持`）は自動グループ化にも適用されます。アクティブタブを含むグループは折りたたみません

### 8. GitHub をリポジトリ単位でまとめる

- `GitHub のグループ化` を `リポジトリ単位` にすると、`github.com/{owner}/{repo}` 配下のタブを `owner/repo` 名のグループにまとめます
- Issues、Pull requests、Actions、README などのリポジトリ内ページが同じグループに入ります
- `github.com/{owner}/{repo}` の形をしない URL（プロフィール、Explore、設定、`/orgs/...` など）は `GitHub` グループのままです
- 同じリポジトリ名でも owner が違えば別グループになります（`alice/shared` と `bob/shared`）
- グループ色は `owner/repo` から決まるため、同じリポジトリは常に同じ色になります
- カスタムルールが先に一致する場合はカスタムルールが優先されます。`優先順位` の設定に従います
- 既定は `サービス単位` です。従来どおり `GitHub` 1 グループにまとめたい場合は変更不要です

## グループルール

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

## インストール

Chrome Web Store に公開しなくてもローカルで読み込めます。

1. このリポジトリを取得します

```bash
git clone https://github.com/tonbiattack/chrome-tab-organizer.git
cd chrome-tab-organizer
```

2. Chrome で `chrome://extensions/` を開きます
3. 右上の `デベロッパーモード` を ON にします
4. `パッケージ化されていない拡張機能を読み込む` をクリックします
5. このリポジトリのフォルダを選択します
6. ツールバーから `Tab Organizer` を開きます

### 更新手順

ソースを変更したあとに `chrome://extensions/` でこの拡張の更新ボタンを押すと反映されます。

## 使い方

1. 整理したいタブが入っているウィンドウを開きます
2. ツールバーから `Tab Organizer` を開きます
3. 必要に応じて次のどちらかを実行します

- `重複タブを削除`
- `ドメインごとに整理`

popup では次も操作できます。

- `全ウィンドウを対象にする` の切り替え
- `重複タブを削除` `ドメインごとに整理` `グループをすべて解除` のショートカット表示
- 標準ルールの有効 / 無効
- Jira 課題キー / Google Doc ID / URL パターンを組み合わせたカスタムルール追加
- 既存カスタムルールの有効 / 無効と削除
- カスタムルールのインポート / エクスポート
- `グループをすべて解除` による拡張管理グループの解除

## プロジェクト構成

```text
.
├── manifest.json
├── popup.html
├── popup.js
├── src/
│   ├── group-rules.json
│   ├── popup-logic.mjs
│   ├── settings-file.mjs
│   ├── tab-organizer-core.mjs
│   ├── tab-organizer-planner.mjs
│   ├── tab-organizer-undo.mjs
│   └── tab-organizer.mjs
├── tests/
│   ├── adapter.test.mjs
│   ├── core.test.mjs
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

- `src/group-rules.json`: 標準グループルールの単一定義
- `src/popup-logic.mjs`: popup で使う純粋ロジック（設定復元・カスタムルール）
- `src/settings-file.mjs`: 外部設定ファイルのスナップショット作成・検証・シリアライズ（Chrome API 非依存）
- `src/tab-organizer-core.mjs`: URL 判定・ルール照合・管理グループ判定（Chrome API 非依存）
- `src/tab-organizer-planner.mjs`: 重複削除・整理の計画を立てる純粋ロジック（Chrome API 非依存）
- `src/tab-organizer-undo.mjs`: Undo 用スナップショットと復元手順の純粋ロジック（Chrome API 非依存）
- `src/tab-organizer.mjs`: planner の計画を Chrome API で実行するアダプタ（popup / background 共用）
- `popup.js`: popup UI の初期化とボタン処理
- `popup.html`: popup UI とカスタムルール入力フォーム
- `tests/core.test.mjs`: URL 判定・ルール照合のユニットテスト
- `tests/planner.test.mjs`: 重複削除・整理計画のユニットテスト
- `tests/undo.test.mjs`: Undo スナップショット・復元計画のユニットテスト
- `tests/adapter.test.mjs`: Chrome API アダプタのユニットテスト
- `tests/popup-logic.test.mjs`: popup ロジックのユニットテスト
- `tests/settings-file.test.mjs`: 外部設定ファイルの検証・変換のユニットテスト

## セットアップとテスト

```bash
npm install
npm test
```

カバレッジ確認:

```bash
npm run test:coverage
```

開発時の補足は [docs/development.md](docs/development.md) にまとめています。

## 権限

| 権限 | 用途 |
| --- | --- |
| `tabs` | タブ一覧の取得、移動、削除 |
| `tabGroups` | タブグループの作成と更新 |
| `storage` | popup 設定とカスタムルールの保存 |

外部設定ファイルの読み取りには File System Access API を使い、ユーザーが選択したファイルだけにアクセスします。`host_permissions` や広範なファイル権限は要求しません。

## ショートカット

- `重複タブを削除`: `Alt+Shift+D`
- `ドメインごとに整理`: `Alt+Shift+G`
- `グループをすべて解除`: `Alt+Shift+U`

popup には現在のショートカット割り当てを表示します。Chrome 側で変更した場合も、再度 popup を開くと表示が追従します。

## ローカル利用時の補足

この拡張はタブ URL をローカルで読み取り、重複判定やグループ判定に使います。  
保存するのは次の設定だけです。

- `全ウィンドウを対象にする` の状態
- `重複タブの判定`（hash を無視するか区別するか）
- 標準ルールの有効 / 無効
- popup で追加したカスタムルールと、その並び順・優先順位設定
- カスタムルールの import/export に使う JSON ファイルの内容
- 外部設定ファイルとして選択したファイルのハンドル（IndexedDB。ファイル内容そのものは保存しません）

これらは `chrome.storage.local` に保存され、外部サーバーには送信しません。Undo 用のスナップショットだけは `chrome.storage.session` に 5 分間だけ保持し、ブラウザ終了時に破棄します。

## 制約と注意

- `chrome://` と `chrome-extension://` は整理対象から除外されます
- グループ化時は、ルール名と一致する既存グループだけを解除して再構成します
- `グループをすべて解除` は、標準ルール名またはカスタムルール名と一致するグループだけを対象にします
- 手動で作ったグループでも、ルール名と同じタイトルを付けると管理対象として扱われます
- Undo は整理・重複削除の直前 1 回分のみです。削除タブは URL から開き直すため、入力内容などのページ状態は復元されません
- Jira の親子関係そのものは Jira API から自動取得していません。現時点では課題キー集合をユーザーが定義する方式です
- Google Doc ID は URL から抽出または手入力で指定します
- 会社管理の Chrome 環境では、未署名拡張の読み込みが制限されることがあります
- 自動グループ化はタブの作成・URL 変更が対象です。既に開いているタブは、手動で `ドメインごとに整理` を実行するまで整理されません
- 自動グループ化はサービスワーカーのメモリ上でデバウンスします。サービスワーカーが停止すると予約中のイベントは失われますが、設定は保存領域から読み直すため、次のイベントで再開します
- GitHub のリポジトリ単位グループ化は URL から owner/repo を判定します。GitHub API は呼び出しません
- `既存の状態を維持` は、同じタイトルの既存グループがある場合だけ状態を引き継ぎます。新しく作るグループは展開状態で始まります
- 旧設定の `整理後にグループを折りたたむ`（`collapseGroups`）は、新しい `collapseMode` が無い場合だけ `折りたたむ` / `展開する` として読み替えます
- `リポジトリ単位` を有効にすると、標準の `GitHub` ルールの直前に動的ルールが入ります。`グループをすべて解除` は `GitHub リポジトリ` グループも解除対象にします

## 今後の拡張候補

- Jira API と連携して親課題・エピック名を自動取得する
- ウィンドウ全体ではなく選択タブだけを対象にする

## ライセンス

MIT
