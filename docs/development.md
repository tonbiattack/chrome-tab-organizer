# Development Notes

このドキュメントは、ローカルでこの Chrome 拡張を修正するときの前提をまとめたものです。

## 前提

- Manifest V3 の Chrome 拡張です
- popup UI から処理を実行します
- コアロジックはテストしやすいように UI から分離しています
- popup 設定とカスタムルールは `chrome.storage.local` に保存します

## 実装の分割

処理は「純粋ロジック」と「Chrome API アダプタ」に分けています。popup も background も同じアダプタを使うため、実装の重複はありません。

### `src/tab-organizer-core.mjs`

- Chrome API に依存しない純粋ロジック
- URL の正規化・対象判定（`normalizeUrl` / `isSupportedUrl`）
- 標準ルール / カスタムルールのコンパイルと優先順位付け（`compileStandardRules` / `buildActiveRules`。`rulePriorityMode` でカスタム優先 / 標準優先を切り替え）
- URL とルールの照合（`matchRule`）と管理対象グループの判定（`isManagedGroupTitle`）
- GitHub のリポジトリ判定（`parseGitHubRepository`）
- `githubRepoGrouping: "repository"` のとき、標準 GitHub ルールの直前に動的ルール（`std:github-repository`）を差し込む

### `src/github-repository.mjs`

- `std:github-repository` ルールの定義と挿入処理
- core と popup-logic の両方から使うため、依存を持たない（core → popup-logic の循環 import を避ける）
- `createGitHubRepositoryRule` / `insertGitHubRepositoryRule`（配列をその場で変更する）
- URL の解析・予約 owner の判定・色決めは core 側の `parseGitHubRepository` / `repositoryColor` が担当する

### `src/settings-file.mjs`

- Chrome API に依存しない外部設定ファイルの純粋ロジック
- `createSettingsSnapshot` / `serializeSettingsFile`: 現在の設定をバージョン付き JSON にする
- `parseSettingsFile`: JSON を検証し、`chrome.storage` へ保存できる設定だけを返す。不正時は `{ ok: false, errors }` を返し、呼び出し側は保存しない
- 未知のキー、型違い、未対応の色・正規表現・標準ルール名、重複 ID、条件のないカスタムルールを拒否する
- `collapseMode` を enum 検証し、旧 `collapseGroups`（真偽値）は `expanded` / `collapsed` に読み替える
- 省略されたキーは返却値に含めない（既存設定を維持する）

### `src/auto-grouping.mjs`

- Chrome API に依存しない自動グループ化のイベント制御
- `createAutoGroupController`: ウィンドウ単位のデバウンス、実行中の再入防止、実行直後のイベント抑制
- `schedule(windowId)` / `cancel(windowId)` / `cancelAll()`。タイマーと時刻はテスト用に差し替え可能

### `src/tab-organizer-planner.mjs`

- Chrome API に依存しない計画立案ロジック
- `planDuplicateRemoval`: 閉じてよい重複タブと残すタブを決める
- `planGrouping`: 移動順・作成するグループ・解除するグループ・折りたたみ状態を決める
- Chrome API は呼ばないため、テストでは配列を渡すだけで検証できます

### `src/tab-organizer-undo.mjs`

- Chrome API に依存しない Undo 用の純粋ロジック
- `buildTabsSnapshot`: 操作前のタブ順序・グループ・色・折りたたみ状態を保存形式に変換
- `isUndoRecordAvailable` / `describeUndoRecord`: 5 分間の履歴期限とラベル
- `planUndoRestore`: 現在のタブとの対応付け、開き直すタブ、復元するグループ、解除するグループを決定

### `src/tab-organizer.mjs`

- planner の計画を Chrome API で実行するアダプタ
- `loadStandardRules`: `src/group-rules.json` を読み込んで RegExp 付きルールにする（キャッシュあり）
- `removeDuplicateTabs` / `sortAndGroupTabs` / `ungroupAllGroups`
- `buildGroupPlanForWindow` / `applyGroupPlan`: 計画の作成と適用を分離（プレビュー用）
- `sortAllWindowsTabs`: 複数ウィンドウをまとめて整理し、Undo スナップショットを 1 回だけ保存
- `mergeWindowsInto` / `buildMergedWindowPlan`: 全ウィンドウを 1 つに統合してから整理するオプション用。ウィンドウ統合自体は Undo 対象外
- `captureUndoSnapshot` / `readUndoRecord` / `clearUndoRecord`: `chrome.storage.session` への Undo 記録
- `undoLastOperation`: スナップショットからタブ順序・グループを復元し、削除タブは URL から開き直す

### `popup.js`

- popup の初期化・設定の読み込みと保存（`chrome.storage.local`）
- 現在ウィンドウのタブ数表示（全ウィンドウ対象時はウィンドウ数も表示）
- 全ウィンドウ整理時の「1つのウィンドウにまとめる」設定・プレビュー・実行
- 実行結果のステータスメッセージ表示
- `chrome.commands` の現在のショートカット表示
- ショートカットからの重複削除 / グループ化 / 管理グループ解除
- 標準ルールの凡例表示・個別チェックボックスによる有効/無効切り替え
- 標準ルールの一括選択 / 一括解除
- カスタムルールの追加 / 編集 / 削除 / 有効化
- カスタムルールの優先順位の並び替え（↑↓）と、標準ルールとの優先関係（`rulePriorityMode`）の保存
- カスタムルールの import / export
- Jira タブ URL から課題キー抽出
- Google ドキュメント URL から Doc ID 抽出
- Jira 課題キー / Google Doc ID / URL パターンを複合条件として 1 ルールにまとめる
- 整理後のグループの折りたたみ（`collapseMode` 設定: `expanded` / `collapsed` / `preserve`）
- 開いているグループをまとめて解除する（`ungroupAllGroups`。`excludeNames` と `managedRules` で対象を絞れる）
- 自動グループ解除の設定保存（`autoUngroup` / `autoUngroupMinutes` / `ungroupExcludedNames`）
- 自動グループ解除のタイマー予約（`chrome.alarms`、グループ化が起きたときだけ）
- 外部設定ファイルの選択・再読み込み・連携解除・書き出し（File System Access API + IndexedDB）
- `タブを開いたときに自動でグループ化` の設定保存（`autoGrouping`、既定 false）

### `background.js`

- `chrome.commands` のショートカット実行
- popup と同じ設定（`chrome.storage.local`）とアダプタを使う
- `chrome.tabs.onCreated` / `onUpdated` を契機に、`autoGrouping` が有効なときだけ対象ウィンドウを自動で整理する
- 自動実行は Undo を記録せず、重複削除もしない
- 自動グループ化でグループを作ったとき、`autoUngroup` が有効なら `chrome.alarms` に解除タイマーを予約する
- `chrome.alarms.onAlarm` で、期限が来た管理グループだけを解除する（タブは閉じない）
- `chrome.runtime.onStartup` / `onInstalled` で、設定が ON ならタイマーを復元する

## テスト

通常:

```bash
npm test
```

カバレッジ:

```bash
npm run test:coverage
```

テストは `tests/**/*.test.mjs`（ESM）です。`package.json` の `jest.testMatch` で対象を限定しています。

既存テストでは次を確認しています。

- URL 正規化と対象外 URL の判定
- サービス判定（Confluence / Jira / GitHub / Slack / Notion / Gemini / Google / ChatGPT / Claude / Perplexity / DeepSeek / Muse / Gmail / Calendar / Google Maps / YouTube / Amazon / Spotify / Netflix / Discord / Figma / X / Cloudflare / Qiita / Zenn / note / Hatena / Stack Overflow）
- 重複タブの計画（ハッシュ違い、`chrome://`、ピン留め・アクティブタブの保護）
- 整理計画（ルール優先順、手動グループの保持、ピン留め、折りたたみ、解除対象）
- Chrome API アダプタ（移動順、ungroup 対象、グループ更新、対象ウィンドウのクエリ）
- popup 純粋ロジック（設定復元、カスタムルールの優先順位と並び替え、Jira / Google Doc 抽出、import / export）
- 折りたたみモードの設定解決（既定 `expanded`、不正値の丸め、旧 `collapseGroups` の読み替え）
- Undo 純粋ロジック（スナップショット整形、履歴期限、対応付け、hash 違い、閉じたウィンドウ）
- Undo アダプタ（記録の保存、復元、部分失敗、期限切れ）
- ルール定義の整合性（名前の重複なし・Chrome 許可色のみ使用）
- 外部設定ファイル（スナップショット、検証、正規化、不正 JSON の拒否）
- 自動グループ化のイベント制御（デバウンス、ウィンドウ分離、再入防止、実行直後の抑制、無効 ID、失敗後の再開）
- GitHub リポジトリ単位グループ化（挿入位置、owner/repo の解析、予約パス除外、同名別 owner、repository / service モード、カスタムルールとの優先関係）

## Chrome での確認手順

1. `chrome://extensions/` を開く
2. 対象拡張の更新ボタンを押す
3. popup を開く
4. `重複タブを削除` と `ドメインごとに整理` を確認する
5. `全ウィンドウを対象にする` の保存を確認する
6. `整理後のグループ` を `折りたたむ` にして整理し、グループが折りたたまれることを確認する。`既存の状態を維持` では、事前に折りたたんだグループが折りたたまれたままになることを確認する
7. 標準ルールの `すべて解除` → `ドメインごとに整理` が正常に動作することを確認する（グループ化なしで並び替えのみ実行される）
8. `グループをすべて解除` を押し、ルール名と一致するグループだけが解除され、手動グループは残ることを確認する
9. カスタムルールの追加 / 編集 / 削除 / 有効化を確認する
10. カスタムルールのエクスポートとインポートを確認する
11. 整理または重複削除の直後に `直前の操作を元に戻す` を押し、タブ順序・グループが戻ることを確認する
12. ピン留めタブとアクティブタブが重複削除で残ることを確認する。`重複タブの判定` を `#以降も区別` にすると hash 違いが別タブとして残ることを確認する
13. `ドメインごとに整理` でプレビューが表示され、`キャンセル` では変化せず、`整理を実行` でだけ整理されることを確認する
14. カスタムルールの ↑↓ で順序を変えると、複数ルールに一致するタブのグループが変わることを確認する。`優先順位` を `標準ルールを優先` にすると標準ルールが採用されることを確認する
15. `設定を書き出す` で JSON を保存し、外部で `enabledRules` などを編集して `設定ファイルを選択` → `再読み込み` で反映されることを確認する
16. 不正な JSON（未知キー・壊れた正規表現）を選ぶとエラーが表示され、既存設定が変わらないことを確認する。`連携解除` 後に `再読み込み` が無効になることも確認する
17. `タブを開いたときに自動でグループ化` を ON にし、ルール対象のタブを開いて約 1.2 秒後にグループ化されることを確認する。OFF では何も起きないこと、ピン留めタブと手動グループが動かないことも確認する
18. 自動グループ化を ON にしたまま複数のタブを連続で開き、グループ操作がループしないこと（デバウンスと実行直後の抑制）を確認する
19. `GitHub のグループ化` を `リポジトリ単位` にして GitHub の Issues / Pull requests / Actions を開き、`owner/repo` 名のグループにまとまることを確認する。`サービス単位` に戻すと `GitHub` 1 グループに戻ることも確認する
20. 同じリポジトリ名を持つ別 owner のタブを開き、別グループになることを確認する。プロフィールや Explore などは `GitHub` グループのままであることも確認する
21. 複数ウィンドウを開いた状態で `全ウィンドウを対象にする` を OFF のまま `すべてのウィンドウを整理` を押し、プレビューに全ウィンドウ分のグループが表示され、`整理を実行` で各ウィンドウが個別に整理されることを確認する

## 変更時の注意点

- 標準ルール定義は `src/group-rules.json` を単一ソースとし、`loadStandardRules` が RegExp を組み立てる
- popup で `import` を使うファイルは `type="module"` で読み込む必要がある
- `chrome://` と `chrome-extension://` は Chrome API 操作の対象外として扱っている
- グループ化処理では、ルール名と一致するタイトルの既存グループだけを解除して再作成する。手動で作ったグループ（タイトルがルール名と一致しないもの）には触れない
- `ungroupAllGroups` は既定ですべての開いているグループを解除し、`excludeNames` に一致するタイトルと、`managedRules` を渡した場合の非管理グループは残す
- popup で `chrome.storage` を使うため、`manifest.json` に `storage` 権限が必要。自動解除のタイマーには `alarms` 権限が必要
- ショートカット表示は `chrome.commands.getAll()` を使う。未割り当てなら `manifest.json` の既定キーを表示する
- カスタム URL パターンは保存時と読込時の両方で正規表現として検証している
- カスタムルールの import / export は JSON 形式で行い、対象はカスタムルールのみ。配列の順序を優先順位として扱う
- 外部設定ファイルは `showOpenFilePicker` でユーザーが選んだ File System Access のハンドルだけを IndexedDB（`tab-organizer-settings-file` / `handles`）に保存する。`host_permissions` は追加しない
- 再読み込み時は `queryPermission` が `granted` ならそのまま読み、それ以外はユーザー操作を起点に `requestPermission` する。拒否されたらハンドルを破棄して再選択を促す
- 外部設定ファイルの適用は検証が通った場合だけ `chrome.storage.local` に書き込む。不正時は既存設定を変更しない
- ルールの優先順位は `buildActiveRules` が `rulePriorityMode`（`custom-first` 既定 / `standard-first`）で決め、その後 `ruleOrder` があれば `applyRuleOrder` で上書きする。同一タブが複数ルールに一致した場合は先頭のルールが採用される
- カスタムルールの並び替えは `reorderCustomRules` / `moveCustomRule`（popup 純粋ロジック）で行い、ストレージ保存後に再描画する。インポート時も配列順を維持する
- 重複削除は既定でピン留めタブ・アクティブタブを保護し、残すタブはアクティブ → ピン留め → 先頭の順で選ぶ。`protectPinned` / `protectActive` を明示的に `false` にすると従来動作になる
- 重複判定は `urlComparison` 設定（`ignore-hash` 既定 / `exact`）で切り替える。`exact` は hash を含む URL 完全一致で比較する
- 手動グループ（タイトルがルール名と一致しないグループ）は整理・重複削除のどちらでも変更しない
- 整理は `buildGroupPlanForWindow` でプレビュー用の計画を作り、`applyGroupPlan` で適用する。popup は確認後にだけ適用し、その直前に Undo スナップショットを保存する
- プレビュー集計は `summarizeGroupPlans`（純粋ロジック）を使い、UI 側で件数を再計算しない
- 標準ルールをすべて解除した状態でも整理ボタンは正常動作する（グループ化なし・タブ並び替えのみ）
- `sortAndGroupTabs` の第 4 引数 `{ collapseMode }` でグループの折りたたみ状態を制御できる（`expanded` / `collapsed` / `preserve`）
- 折りたたみ設定は `collapseMode`（既定 `expanded`）として保存する。popup のセレクト、background、自動グループ化はすべてこの値を使う
- `preserve` は同名の既存グループがある場合だけ `collapsed` を引き継ぐ。新規グループは展開で作る
- アクティブタブを含むグループは `planGrouping` の `resolveCollapsed` が常に展開にする（折りたたみ設定より優先）
- 旧 `collapseGroups` は `resolvePopupSettings` と `parseSettingsFile` が `collapseMode` に読み替える。`collapseMode` が指定されていればそちらを優先する
- タイトル一致ベースのため、手動グループでもルール名と同名なら管理対象として扱われる
- Undo 記録は `chrome.storage.session` の `undo:last` キーに保存し、TTL は `UNDO_TTL_MS`（5 分）。`chrome.storage.session` が無い環境では `chrome.storage.local` にフォールバックする
- Undo は最後の 1 操作のみ。削除タブは `chrome.tabs.create` による URL 再生成で、入力内容は復元しない
- 復元時は残存タブを URL とピン留め状態で対応付ける。SPA の hash 違いは別タブとして開き直す
- 閉じられたウィンドウは復元せず、結果の `errors` に件数を入れて部分失敗として扱う
- 自動グループ化は `autoGrouping`（既定 false）が true のときだけ動く。設定は実行のたびに `chrome.storage.local` から読み直すため、サービスワーカーが再起動しても次のイベントから再開する
- デバウンスは 1200ms、実行直後の抑制は 2500ms（`AUTO_GROUP_DEBOUNCE_MS` / `AUTO_GROUP_SUPPRESS_MS`）。自分のグループ操作で発生したイベントを拾わないための措置
- 自動実行は対象ウィンドウだけを `sortAndGroupTabs` で整理し、Undo を記録しない。重複削除は自動では行わない
- 自動グループ化はピン留めタブ・手動グループを変更しない（`planGrouping` の保護をそのまま利用する）
- 自動グループ解除は `autoUngroup`（既定 false）が true のときだけ動く。`autoUngroupMinutes` は 1〜1440 分（既定 30）に丸め、`ungroupExcludedNames` は前後空白・大文字小文字を無視して完全一致で除外する
- 解除タイマーは `chrome.alarms`（`tab-organizer-auto-ungroup`）を 1 本だけ使い、グループ化のたびに `delayInMinutes` で予約し直す。解除対象は `managedRules` に一致するグループだけで、タブは閉じない
- `chrome.alarms` は拡張の更新やブラウザ再起動で消えることがあるため、`onStartup` / `onInstalled` で設定が ON なら予約し直す
- Chrome に保存したタブグループは `chrome.tabGroups` の対象外で、拡張から削除できない。UI と README に制約を明記している
- GitHub リポジトリ単位グループ化は `githubRepoGrouping`（`service` 既定 / `repository`）で切り替える。`repository` では `std:github-repository` を標準 `std:GitHub` の直前に挿入し、`matchRule` が URL から `owner/repo` を組み立てる
- `std:github-repository` は `GitHub` より先に評価される。カスタムルールが先頭に来る設定（`custom-first`）でも、GitHub リポジトリルールは GitHub 標準ルールの直前の位置を保つ
- `src/github-repository.mjs` は core からも popup-logic からも import される。core が popup-logic を import しているため、この定義を popup-logic に置くと循環参照になる。ルール定義を増やすときは同じ分離を守る
- `parseSettingsFile` の `githubRepoGrouping` は enum 検証し、`createSettingsSnapshot` は不正値を `service` に丸める

## 改善余地

- popup UI のスクリーンショットを README に追加する
- Jira API と連携して親課題やエピック名から自動でルール生成する
