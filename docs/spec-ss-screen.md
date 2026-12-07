# SS 画面 技術仕様書

| 項目 | 内容 |
| --- | --- |
| 対象画面 | SS（センター専用領域のフォルダ閲覧・コラボレーション設定） |
| 実装 | `src/pages/SS.tsx` ほか（第 4 章） |
| 作成日 | 2026-11-05 |
| 作成方法 | ソースコードの解析による（実装が正であり、本書は実装から起こした仕様である） |
| 関連資料 | [useFolderNavigation フック 仕様書](./spec-use-folder-navigation.md)（フォルダ移動・履歴・復元の詳細）<br>[画面仕様書案（非エンジニア向け）](./screen-spec-user-sharearea-ss.md)（画面上の文言・操作）<br>[Box API 呼び出し回数の削減対応 報告書](./report-box-api-call-reduction.md) |

## 1. 目的と範囲

### 1.1 目的

SS 画面は、ShareArea 画面で選択された「センター専用領域」について、次の 2 つを提供する。

1. Box のフォルダを閲覧し、対象フォルダを選ぶ（Box UI Elements の Content Explorer を埋め込む）。
2. 選んだフォルダに対する **コラボレーション**（ユーザーまたは部署への Box のアクセス権）を一覧・追加・ロール変更・削除する。

### 1.2 範囲

- 本書は、SS 画面の構造・状態・外部とのやりとり・動作を対象とする。
- 画面上の文言や操作手順は、[画面仕様書案](./screen-spec-user-sharearea-ss.md)を参照する。ただし同書には、現行実装と差異のある箇所がある（第 13 章）。
- ファイルの閲覧・アップロード等の機能は、Box 側の画面部品が提供するもので、本書の対象外である。

### 1.3 前提

- 本リポジトリの API 層（`src/api/index.ts`）は **インメモリのモック実装** であり、実際の通信は行わない（`CLAUDE.md` の記載どおり）。本番の API は別途用意されており、本書では、モックの型定義を **インターフェース契約** として扱う。本番 API のエンドポイントやエラー形式は、本リポジトリからは確認できない（第 12 章）。
- Box の画面部品は、`index.html` が CDN から読み込む（`elements/26.0.0`。2026-11-25 に 23.0.0 から更新。[検証報告](report-box-ui-elements-26-verification.md)）。

## 2. 画面の位置づけ

### 2.1 ルーティング

| パス | 動作 | 定義 |
| --- | --- | --- |
| `/job/ShareArea` | ShareArea 画面（領域のカード一覧） | `UrlPath.ShareArea` |
| `/job/ShareArea/:rootFolderId` | **SS 画面** | `UrlPath.SS` |
| `/job/ShareArea/:rootFolderId/manage` | SS 画面へリダイレクト（旧 URL の互換） | `UrlPath.SSManageLegacy` |

- SS 画面は、共通レイアウトの外側のルートとして定義されている（独自に `Layout` を持つ。`fluid` 指定、`subtitle` に領域名）。
- `:rootFolderId` は、領域のルートとなる Box のフォルダ ID である。

### 2.2 画面遷移

```
ShareArea ── 「コラボレーション設定」ボタン ──▶ SS（rootFolderId = 領域の boxFolderId）
SS ── 「ShareArea に戻る」ボタン ──▶ ShareArea（このとき復元用の保存状態を破棄する）
SS ── サイドメニュー等で他の画面へ ──▶ 他画面（保存状態は残る → 戻ると復元される）
```

### 2.3 アクセス制御

- `:rootFolderId` が、`SHARE_AREAS`（`src/config/shareAreaConfig.ts`）のいずれかの `boxFolderId` と一致しない場合は、ShareArea 画面へリダイレクトする（`isShareAreaRouteFolderId`）。
- 本アプリは、ログイン利用者がその領域に入れるかの判定を **行わない**。実際のアクセス可否は、Box の権限による。
- **SS 画面への遷移ボタン**（ShareArea の「コラボレーション設定」）は、その領域の管理者（`ShareArea.isAdmin`）にだけ表示する。`isAdmin` は、本番では、閲覧可能な領域の一覧 API が、ログインユーザーごとに領域単位で返す想定（モックは `shareAreaConfig.ts` の固定値）。
- **SS 画面に入るたびに、管理者かをサーバーに確認する**（`useAreaAdminGate`、[useAreaAdminGate.ts](../src/hooks/useAreaAdminGate.ts)）。ボタンを隠すだけでは、URL の直接指定や、他の画面から戻る場合を防げないため。
  - 入口は、`SS` コンポーネント 1 か所のみ。ShareArea のボタン経由・URL 直接指定・他画面から戻る（復元）の、どれも必ず通る。
  - 一覧 API（`getMyCenterAreas`）を、入るたびに呼び直す。**結果は Redux に保存しない**（フックの state だけで持つ）。前回の値は、権限が変わっている可能性があるため使わない。
  - 状態は `checking` / `allowed` / `denied`。**`allowed` になるまで `SSContent` を描画しない**。これにより、フォルダの復元、Box トークンの取得、Explorer の生成は、確認後にだけ走る。確認中は `SSGateSkeleton` を出す。（確認を `SSContent` の中や、描画後の `useEffect` で行うと、`SSContent` が作られてすぐ破棄される。）
  - `denied`（管理者でない、その領域が一覧に無い、**取得に失敗した**）のときは、その領域の復元用の保存状態（`ss` スライスの現在地・履歴）を破棄し、「この領域の管理者のみ利用できます」を通知して ShareArea へ戻す。確認できないときは入れない（fail closed）。
  - `rootFolderId`・ログインユーザーが変わったときは、前の結果を使わず `checking` に戻る。
  - **一覧 API は `userCd` が必須。** ログインユーザー情報の読み込み前（`loginUserCd` が空）は、API を呼ばず `checking` で待つ。空のまま呼ぶと取得失敗（= 拒否）になり、管理者でも、URL 直叩き・復元の直後に弾かれるため。開発用トークンがあるときは、ログイン処理がないローカル開発のため、`BoxManage` と同じ `demo-user` で確認する。
- **限界**: 画面を開いたまま権限を失った場合は検知できない。サーバー側（Box のトークン発行時の管理者検証。[spec-box-token-downscope.md](spec-box-token-downscope.md)）で守る。
- `SHARE_AREAS` は、現状は設定ファイルの固定値である。本番では、ログイン利用者の所属に応じて API が返す一覧を用いる想定であり、その場合は、このチェックも API の結果と照合する形への変更が必要となる（第 12 章）。

## 3. 画面構成

```
SS（ルート検証。無効な ID は ShareArea へ。管理者の確認 `useAreaAdminGate`。確認中は SSGateSkeleton）
└─ SSContent（key = rootFolderId。領域が変わると作り直される）
   └─ Layout（fluid, subtitle = 領域のフォルダ名）
      ├─ BoxManager（Box のアクセストークンの取得・更新。表示はなし）
      ├─ 「ShareArea に戻る」ボタン
      ├─ PathBar（現在のパス、戻る/進む、パスのコピー、Web Box / Box Drive で開く）
      │   └─ 復元中は PathBarSkeleton
      └─ 2 カラム
         ├─ 左: Box Content Explorer を埋め込む領域（.box-container）
         │   ├─ アクセストークンがないとき: 「Box に接続中...」
         │   └─ 復元中: ExplorerRestoreSkeleton を重ねて表示
         └─ 右（幅 24rem）: CollaborationPanel
             ├─ 復元中: CollaborationPanelSkeleton
             ├─ フォルダ名
             ├─ コラボレーターを追加（部署・社員の検索、ロール、追加ボタン）
             └─ コラボレータ一覧（常に表示。見出しは文字だけ）
                 └─ CollaboratorRow（行ごと）
```

- 変更操作（追加・削除・ロール変更）の実行中は、右カラムにローディング表示を重ねる。
- 画面幅が狭いときは、2 カラムが縦に並ぶ。

## 4. 構成要素

| 要素 | ファイル | 責務 |
| --- | --- | --- |
| `SS` / `SSContent` | `src/pages/SS.tsx` | ルート検証、Box 画面部品のライフサイクル管理、各フック・各部品の組み立て |
| `useCollaboratorActions` | `src/hooks/useCollaboratorActions.ts` | コラボレーターの追加・削除・ロール更新（API → 通知の共通の流れ。一覧は、thunk の応答で、ssSlice が更新する）、追加フォームの状態、実行中フラグ（`isMutating`） |
| `useBoxExplorer` | `src/hooks/useBoxExplorer.ts` | Box の Explorer を画面に出す側。接続に使うトークンの決定、SDK インスタンスの生成、`show()`、画面を離れるときの `hide()`、`navigate` イベントの購読。内部で `useFolderNavigation` を呼び、その結果（現在のフォルダ・戻る/進む・復元中か）と `hasBoxToken` を返す |
| `useFolderNavigation` | `src/hooks/useFolderNavigation.ts` | 現在のフォルダ、履歴（戻る/進む）、復元の状態管理。Box SDK は `explorerRef` 越しにしか知らない（[別紙](./spec-use-folder-navigation.md)）。旧名 `useBoxExplorer`（2026-11-25 に改名） |
| `PathBar` | `src/components/ss/PathBar.tsx` | パスの表示、戻る/進む、パスのコピー、外部で開くボタン（表示のみ。処理は親が持つ） |
| `CollaborationPanel` | `src/components/ss/CollaborationPanel.tsx` | 追加フォーム、一覧の描画（表示のみ） |
| `CollaboratorRow` | `src/components/ss/CollaboratorRow.tsx` | 一覧 1 行の表示、ロール変更・削除の確認ダイアログ |
| `ssHelpers` | `src/pages/ssHelpers.ts` | パスの組み立て、継承元パスの対応表、API 応答の表示用への変換、追加対象の種別判定・重複判定（純粋関数） |
| `ssSlice` | `src/redux/slices/ssSlice.ts` | コラボレーター一覧、現在フォルダ・履歴の保持と、API 呼び出しの thunk |
| `BoxManager` | `src/components/common/BoxManager/BoxManager.tsx` | Box のアカウント ID・アクセストークンの取得と更新 |
| `ssConstants` | `src/constants/ssConstants.ts` | 表示用パスの起点、ロールの選択肢と既定値 |
| `types/ss.ts` | `src/types/ss.ts` | 画面で使う型 |

## 4A. 定数

| 名称 | 値 | 用途 |
| --- | --- | --- |
| `DISPLAY_PATH_ROOT` | `\share\` | 画面に表示するパスの起点 |
| `DEFAULT_ROLE` | `viewer` | 追加フォームのロールの初期値 |
| `ROLE_OPTIONS` | `editor`（表示名 Editor）/ `viewer`（Viewer） | ロールの選択肢 |
| 状態確認の間隔 | 5 分 | `BoxManager` のトークン期限の確認間隔 |
| トークンの更新基準 | 取得から 2,940 秒（49 分）超 | `BoxManager` |

## 5. 状態

### 5.1 Redux（`ss` スライス）

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `currentCenter` | `{ rootFolderId, rootFolderName, label } \| undefined` | いま操作している領域（センター）。ルートフォルダの ID、名前、対応するセンターの表示名（ラベル）。管理者と確認できたとき、SS 画面が `SHARE_AREAS` から引いて保存する。保存が終わってから、`SSContent` を描画する。表示用の一覧の selector が、祖先の ID を作るときに、ルートフォルダの ID を、ここから読む |
| `collaborationsByFolderId` | `Record<フォルダID, FolderCollaborationEntry>` | フォルダごとの、一覧の取得結果と状態。エントリは、取得を始めたときに作られる（無ければ、未取得） |
| `pendingChanges` | `PendingChange[]` | 自分が成功させた追加・削除・ロール変更で、Box の一覧が、まだ追いついていないもの（記録した順）。表示のとき、本物の一覧に重ねる。メモリのみ（7.4） |
| `currentFolderByRootId` | `Record<ルートID, FolderInfo>` | 領域（ルート）ごとの、離脱時の現在フォルダ。復元に使う |
| `folderHistoryByRootId` | `Record<ルートID, フォルダID[]>` | 領域ごとの履歴 |
| `historyIndexByRootId` | `Record<ルートID, 数値>` | 領域ごとの履歴上の現在位置 |
| `isLoading` / `error` | `boolean` / `SliceError` | slice 共通の、読み込み中フラグと、直近のエラー（一覧の取得と、追加・削除・ロール変更のたびに更新する）。フォルダごとの一覧の取得状態は、`collaborationsByFolderId` の `status` を使う（変更では、変えない）。失敗の通知は、呼び出し側が、`unwrap()` で受けて、toast で行う |

`FolderCollaborationEntry` の内容:

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `items` | `一覧 \| undefined` | Box が返したコラボレーションの生データを、**加工せず**保持する（本物）。継承分も含まれる。未取得なら `undefined`。再取得中は、前の一覧を残す |
| `status` | `"idle"｜"loading"｜"succeeded"｜"failed"` | そのフォルダの取得状態。`idle` は、まだ取得を始めていない状態（エントリを作っただけ）。エントリが無いときも、`collaborationStatusSelector` は `"idle"` を返す |

- 取得状態（`status`）は、**フォルダごと**に持つ。複数のフォルダの取得が重なっても、互いの状態を消さない。
- 領域（ルート）ごとに現在フォルダと履歴を持つため、複数の領域を行き来しても、互いに干渉しない。
- Redux ストアは **永続化されていない**（`redux-persist` なし）。ページの再読み込みで、復元用の状態は失われる。

#### アクション（reducers）

| 名称 | 内容 |
| --- | --- |
| `setCurrentFolder` | 領域ごとの現在フォルダを保存 |
| `setFolderHistory` | 領域ごとの履歴と位置を保存 |
| `clearCurrentFolder` / `clearFolderHistory` | 領域の現在フォルダ / 履歴を破棄 |

#### 非同期処理（thunk）

| 名称 | 内容 |
| --- | --- |
| `getFolderCollaborations(フォルダID)` | Box から一覧を取得し、`collaborationsByFolderId` に、そのまま保存する。あわせて、保留した変更を整理する（追いついたものを外し、期限切れを捨てる。7.4）。必ず通信する |
| `createCollaborations` / `updateCollaborations` / `deleteCollaborations` | 追加・更新・削除。失敗時は、エラーの文字列で reject する。実行中は `isLoading`、失敗は `error`（slice 共通）に反映する。**成功したら、一覧は書き換えず、`pendingChanges` に記録する**（7.4） |

#### セレクタ

| 名称 | 内容 |
| --- | --- |
| `collaborationRowsSelector(フォルダID)` | **表示用の一覧**。本物の一覧に、`pendingChanges` を、記録した順に重ねて返す。一覧が未取得なら `undefined`。祖先の ID を集める処理は、この selector の中に閉じ込める（`currentCenter` と、領域の現在のフォルダの `pathCollection` から作る）。画面は、これを読む。呼び出し側は、`useMemo` で使い回す |

### 5.2 他スライスから参照するもの

| 項目 | 内容 |
| --- | --- |
| `user`: ログイン状態、ログインユーザー ID、Box のアクセストークン | Box 画面部品の表示条件、Box Drive のパス生成 |
| `autoComplete`: グループの一覧（`groups`） | 追加対象が「部署」か「社員」かの判定 |

### 5.3 `SSContent` のローカル状態

Box SDK のインスタンス（`explorerInstance`）、`show()` 済みか（`hasShownRef`）、復元先の固定（`initialRestoreTargetIdRef`）は、`useBoxExplorer` が持つ。追加フォームの選択値（`selectedCollaborator` / `selectedRole`。フォルダが変わるとリセット）と、変更操作の実行中フラグ（`isMutating`。実行中の操作の数で持ち、重なっても最後の 1 件が終わるまで true）は、`useCollaboratorActions` が持つ。

`SSContent` 自身は、ローカルの `useState` を持たない（一覧の開閉も、なくなった）。

## 6. 外部とのやりとり

### 6.1 API（`BoxApi`。モックの型より）

| 操作 | メソッド | 引数 | 戻り値 |
| --- | --- | --- | --- |
| 一覧の取得 | `getFolderCollaborations` | フォルダ ID | コラボレーションの配列 |
| 追加 | `createCollaborations` | `CreateCollaborationsParams` | — |
| ロール変更 | `updateCollaboration` | コラボレーション ID、`{ role }` | — |
| 削除 | `deleteCollaborations` | コラボレーション ID | — |
| アカウント ID | `getBoxAccountId` | ユーザー ID | Box のアカウント ID |
| アクセストークン | `getContentsPickerToken` | アカウント ID | `{ accessToken }` |

#### コラボレーション 1 件（`GetFolderCollaborationsResponse`）

| 項目 | 内容 |
| --- | --- |
| `id` | **コラボレーションのレコード ID**（ユーザー ID・グループ ID ではない）。更新・削除の指定に使う |
| `role` | `editor` / `viewer` |
| `can_view_path`（または `canViewPath`） | 経路の閲覧を許可しているか。表記が 2 通りあるため、両方を受け付ける |
| `accessible_by` | `{ id, type: "user"｜"group", name }`。対象者 |
| `item` | `{ id, type: "folder", name }`。**そのコラボレーションが設定されているフォルダ**。現在のフォルダと異なれば「継承」 |

#### 追加のパラメータ（`CreateCollaborationsParams`）

| 項目 | 値 |
| --- | --- |
| `folderId` | 現在のフォルダ ID |
| `collaboratorId` | 選択した対象の ID |
| `collaboratorType` | 対象が `groups` に含まれれば `department`、そうでなければ `user` |
| `collaboratorName` | 選択した対象の表示名 |
| `role` | 選択したロール |
| `can_view_path` | **常に `true`** |

> 本アプリが作成するコラボレーションは、常に `can_view_path = true` である。この値が true のものだけを「管理対象」（変更・削除できる）として扱う。

### 6.2 Box UI Elements（Content Explorer）

#### 生成と表示

- `window.Box.ContentExplorer` のインスタンスを、画面の表示後に 1 度だけ生成する。
- 次の 3 つが揃ったときに `show()` を呼ぶ: インスタンス、ログイン済み、アクセストークン。`show()` の依存値（ルート ID、トークン、ログイン状態）が変わると、再度呼ばれる。
- `show(ルートID, アクセストークン, オプション)` のオプション:

| オプション | 値 | 目的 |
| --- | --- | --- |
| `container` | `.box-container` | 描画先 |
| `currentFolderId` | 離脱時のフォルダ ID（ルートと異なるときのみ） | 復元時に、ルートを経由せず直接表示する |
| `canPreview` / `canDownload` | `false` | プレビューとダウンロードを無効にする（API 呼び出しの節約） |
| `canUpload` / `canDelete` / `canRename` / `canCreateNewFolder` | `false` | 変更系操作のボタンを表示しない（画面上のみ。Box 側の権限は変わらない） |
| `size` | `large` | 表示サイズ |
| `itemActions` | （未使用。`[FILE-COLLAB]` でコメントアウトして保留） | 行の「…」メニューに独自項目を足し、ファイルをコラボレーション対象にする。設計は [spec-box-token-downscope.md](spec-box-token-downscope.md) の第 7 節 |

- 第 1 引数のルート ID は、パンくずの起点として使われる。
- アクセストークンは、Redux のトークン、なければ `localStorage` の `box_dev_token`（開発用）の順で使う。

#### イベント

- `navigate` イベントで、フォルダ移動を `useFolderNavigation`（の `handleNavigate`）に通知する。この接続は `useBoxExplorer` の中で行う。リスナーは、登録の前後に `removeAllListeners` で整理する。

#### 破棄

- 画面を離れるとき、`show()` 済みであれば `hide()` を呼ぶ。`hide()` が例外を投げても、遷移は妨げない。

### 6.3 外部アプリの起動

| 操作 | 動作 |
| --- | --- |
| Web Box で開く | `https://app.box.com/folder/{現在のフォルダID}` を新しいタブで開く（`noopener,noreferrer`） |
| Box Drive で開く | `isexplorer:{エンコードしたローカルパス}` を `window.open` で開く。ローカルパスは `C:\Users\{ユーザーID}\Box\{経路}\{現在のフォルダ名}`。経路は Box のパス情報からルート（ID `0`）を除いたもの |
| パスのコピー | 表示用のフルパス（`\share\…`）をクリップボードへ |

> Box Drive のパスは、`C:\Users\` と `\Box` を **固定の文字列** で組み立てている。Box のインストール先が異なる環境では、正しく開けない。

## 7. 動作仕様

### 7.1 初期化の流れ

1. ルート検証を行う（無効な ID は ShareArea へ）。
2. `BoxManager` が、ログイン済みであればアカウント ID を取得し、続けてアクセストークンを取得する。
3. 現在フォルダ・履歴・復元先を、Redux の領域別の保存値から決める。

   | 項目 | 決め方 |
   | --- | --- |
   | 初期の現在フォルダ | 保存値があればそれ。なければルート（名前は空） |
   | 初期の履歴 | 保存値。先頭がルートでなければ、ルートを先頭に補う。空ならルートのみ |
   | 履歴の位置 | 保存値（既定 0） |
   | 復元先 | 保存した現在フォルダがルートと異なるときのみ、その ID |

4. Explorer のインスタンスを生成し、トークンが揃えば `show()` する。復元先があれば `currentFolderId` を渡す。
5. 最初の `navigate` イベントで、現在フォルダが確定する。

### 7.2 復元

- 他の画面へ移動し、再び同じ領域の SS 画面へ戻ると、離脱時のフォルダを復元する。
- 復元中は `isRestoring` が true になり、パスバー、Explorer、右カラムをスケルトン表示にする。
- 復元の判定・手順の詳細は、[useFolderNavigation 仕様書](./spec-use-folder-navigation.md)の復元の章を参照する。
- 「ShareArea に戻る」で離れた場合は、現在フォルダと履歴を破棄するため、**復元されない**（次回はルートから表示する）。
- 復元の状態は Redux のメモリ上にあり、ページの再読み込みで失われる。

### 7.3 フォルダの移動

- 利用者が Explorer でフォルダを開く、パンくずで移動する、戻る/進むを押す、のいずれも、Explorer の `navigate` イベントが `useFolderNavigation` に通知され、現在フォルダと履歴が更新される想定である。
- 「戻る / 進む」でも、Explorer が `navigateTo` の結果として発火する `navigate` イベントで、現在フォルダが更新される（この処理は、2026-11-05 に修正した。修正前は、イベントが無視され、パスバーと右カラムが移動前のフォルダのままになっていた）。詳細は [useFolderNavigation 仕様書](./spec-use-folder-navigation.md)の第 8 章を参照する。
- 現在フォルダが変わると、次が起きる。
  - 右カラムのフォルダ名が更新される。
  - 追加フォームの入力がリセットされる。
  - コラボレーター一覧が、新しいフォルダの内容に更新される（取得する。7.4）。
  - パスバーが更新される（7.8）。

### 7.4 コラボレーター一覧

#### 状態遷移

```mermaid
flowchart TD
    A[フォルダを表示] --> B[Boxから取得して保存（本物）]
    B --> V[本物 + 保留した変更 を重ねて表示]
    V -->|別のフォルダへ移動| A
    V -->|追加・削除・ロール変更| C[保留した変更に記録] --> V
```

| 項目 | 仕様 |
| --- | --- |
| 取得のタイミング | フォルダが変わるたび（表示したときを含む）に、`getFolderCollaborations` で取得する。毎回通信する |
| 再取得 | 追加の重複を検出したとき、追加・削除・ロール変更が失敗したときに、現在のフォルダの一覧を取り直す。画面の一覧が、実態とずれているサインのため |
| 更新 | 一覧専用のボタンも、自動の定期取得も、ない。フォルダを移動して戻ると、取得し直す |
| 復元中 | 取得しない |
| 取得中 | 一覧が未取得のときは、行のスケルトンを 5 行表示する |
| 取得失敗 | エラーメッセージを表示する（第 9 章） |
| 0 件 | 「コラボレーターは設定されていません」 |
| 追加・削除・ロール変更の後 | **取り直さない。** 成功した変更を、保留した変更に記録し、表示のとき、本物の一覧に重ねる（7.5〜7.7） |

設計の経緯、検討した案、懸念は、[design-collaboration-refetch.md](./design-collaboration-refetch.md) を参照する。

**保留した変更（`pendingChanges`）の仕組み**

本番で、変更の直後に一覧を取ると、その変更が、まだ反映されていない内容が返った（2026-12 に確認）。原因は、Box 側の反映の遅れ（結果整合）と見ている（**反映遅れの長さは未測定**）。取得した一覧を、そのまま表示すると、削除した人が復活するなど、変更が元に戻って見える。

そこで、本物の一覧（Box が返した内容）は、**加工せず**に保存し、自分の変更は、別に「保留した変更」として覚える。表示するとき（selector）に、本物へ、記録した順に重ねる。

| 種類 | メモの内容 | 表示への重ね方 |
| --- | --- | --- |
| 追加 | 追加先のフォルダ ID、応答の行 | 追加先のフォルダと、その**子孫**の一覧に、行が無ければ足す（子孫には、継承行として出る） |
| ロール変更 | 継承元のフォルダ ID、行の ID、変更後のロール | **全フォルダ**の一覧の、同じ ID の行のロールを書き換える |
| 削除 | 継承元のフォルダ ID、行の ID、`hasAppeared` | **全フォルダ**の一覧から、同じ ID の行を外す |

- 継承元のフォルダ ID は、行の `item.id`（その設定を行ったフォルダ）。追加とロール変更は、応答の行から取り、削除は、応答が行を返さないので、保持している一覧から、その行を探す。継承の行は、配下のフォルダの一覧にも、同じ ID で入るので、ID だけで、どのフォルダにも効く。
- 追加を子孫に出すため、`collaborationRowsSelector` が、表示するフォルダの祖先の ID（`pathCollection` と領域のルート。`getAncestorIds`）を、自分で作る。画面は、祖先を意識しない。
- **メモを外す条件**:
  1. **追いついたとき**。取得したフォルダが、メモの継承元のフォルダと同じで、その一覧が変更を反映していれば、外す。子孫のフォルダの取得では、判定しない。
     - 追加: 追加した行が、一覧に**ある**。
     - ロール変更: その行のロールが、変更後と**同じ**。
     - 削除: 「一度、一覧に出たことがあり（`hasAppeared`）、いまは無い」。`hasAppeared` は、記録の時点で、保持しているどれかの本物の一覧に、その行があったか（追加の直後に削除した行は false）で決め、取得のたびに更新する。「無い」だけで判定すると、「消えた」と「最初から出ていない」を区別できないため。
  2. **期限（60 秒。`PENDING_TTL_MS`。暫定値）を過ぎたとき**。追いついたか確認できなくても、取得のときに、黙って捨てる（`console.debug` に出す。利用者への警告はしない）。
- 追加の応答に ID が無い、継承元が分からない行は、記録しない。
- 実装は、`src/redux/slices/ssPendingChanges.ts`（判定と重ね合わせの純粋関数）と `ssSlice.ts`（記録と整理）。

**限界**

- ページの再読み込み（F5）では、state が失われるため、Box の反映が遅れている間は、古い一覧が出る。
- Box の遅れが、60 秒を超えると、メモが捨てられ、元に戻って見える。
- 同じ行を、他の管理者が、60 秒以内に変更すると、その変更が、少しの間、見えない。
- 同じフォルダに滞在している間は、他の管理者の変更は、見えない（自動取得なし）。

### 7.5 コラボレーターの追加

1. 部署・社員を検索して選ぶ（未選択の間は追加ボタンが押せない）。ロールを選ぶ（既定は Viewer）。
2. 追加ボタンを押すと、確認ダイアログを表示する。OK で処理を続行する。
3. 処理中フラグを立てる。
4. 重複チェックを行う。**画面に出ている一覧**（保留した変更を重ねたもの）に、管理対象のコラボレーションで、同じ対象（ID と種別が一致）があれば、エラーを表示して中止し、**一覧を取り直す**。一覧が未取得なら、このチェックは行わない。通信はしない。
5. 追加を実行する（`can_view_path = true`）。失敗したら、エラーを表示して中止し、**一覧を取り直す**。
6. 完了メッセージを表示し、フォームをリセットする。一覧は、保留した追加として、表示に重なる（取り直さない。7.4）。

> 手順 4 で、通信しないのは、最終的な重複の判定は、サーバーが行うため。他の管理者が、直前に追加した人は、画面の一覧に無いので、検出できないが、サーバーが重複で拒否し、手順 5 の取り直しで、画面が実態に合う。また、削除した直後に、同じ人を追加しても、重ねた一覧では、削除が反映されているので、誤って、重複とは判定されない。

### 7.6 ロール変更

1. 管理対象の行で、ロールを変更する。元と同じ値を選んだときは、何も起きない。
2. 確認ダイアログを表示する。キャンセル（または閉じる）すると、選択を元のロールへ戻す。継承の行は、**継承元のコラボレーションを変更する** 旨を、継承元のパスとともに表示する。
3. OK で、コラボレーション ID を指定して更新する。失敗したら、エラーを表示して中止する。
4. 完了メッセージを表示する。一覧は、応答の内容で更新される（取り直さない。7.4）。

### 7.7 コラボレーターの削除

1. 管理対象の行の削除ボタン（行にマウスを置くと表示される）を押す。
2. 確認ダイアログを表示する。継承の行は、継承元のコラボレーションを削除する旨を、継承元のパスとともに表示する。
3. OK で、コラボレーション ID を指定して削除する。失敗したら、エラーを表示して中止する。
4. 以降は 7.6 の 4 と同じ。

### 7.8 パスバー

| 要素 | 仕様 |
| --- | --- |
| パス表示 | `\share\` + 現在フォルダの経路。経路は、Box のパス情報からルート（ID `0`）を除き、フォルダ名を `\` で連結する。現在フォルダが ID `0`、または ID なしのときは、`\share\` のみ |
| 表示の分割 | 経路が 2 階層以上のときは、先頭の階層、中間、末尾の階層に分けて表示する。幅が足りないときは、中間の部分だけを省略（`…`）表示する。マウスを置くとフルパスを表示する |
| 戻る / 進む | 履歴上の前後のフォルダへ移動する。移動できないときは、ボタンを無効にする |
| パスをコピー | フルパスをクリップボードへコピーする。成功・失敗をメッセージで知らせる |
| Web Box で開く | 6.3 |
| Box Drive で開く | 6.3 |

### 7.9 「ShareArea に戻る」

- 領域の現在フォルダと履歴を Redux から破棄し、ShareArea 画面へ移動する。

### 7.10 Box のアクセストークンの管理

- `BoxManager` は、ログイン後にアカウント ID を取得し、続けてアクセストークンを取得する。
- 5 分ごとに、取得時刻を確認し、**取得から 49 分を超えていれば再取得する**。
- 取得時刻は、Redux の `tokenDt` に保存される。

## 8. 表示状態の一覧

| 状態 | パスバー | Explorer 領域 | 右カラム |
| --- | --- | --- | --- |
| アクセストークンなし | 通常 | 「Box に接続中...」 | 通常 |
| 復元中 | スケルトン | スケルトンを重ねる | スケルトン |
| 変更操作の実行中 | 通常 | 通常 | ローディングを重ねる。追加・ロール・削除の操作を受け付けない |
| 一覧の取得中 | 通常 | 通常 | 行のスケルトン 5 行 |

## 9. メッセージ

| 契機 | 種別 | メッセージ |
| --- | --- | --- |
| パスをコピー（成功） | 成功 | パスをコピーしました |
| パスをコピー（失敗） | エラー | コピーに失敗しました |
| 一覧の取得に失敗（フォルダの表示時、追加時の重複チェック時） | エラー | コラボレーター一覧の取得に失敗しました |
| 追加（重複） | エラー | 同じコラボレーターは既に設定されています |
| 追加（成功） | 成功 | {対象者名} を追加しました |
| 追加（失敗） | エラー | 「コラボレーターの追加に失敗しました: {API が返したエラーの文字列}」 |
| ロール変更（成功） | 成功 | {対象者名} のロールを更新しました |
| ロール変更（失敗） | エラー | 「コラボレーターのロール更新に失敗しました: {API が返したエラーの文字列}」 |
| 削除（成功） | 成功 | {対象者名} を削除しました |
| 削除（失敗） | エラー | 「コラボレーターの削除に失敗しました: {API が返したエラーの文字列}」 |

- 通知は、画面上部の通知（`toast`）で表示する。

## 10. 非機能

### 10.1 Box API の呼び出し

月間の API 呼び出し上限（100,000 回）に対し、呼び出し回数を抑える設計としている。詳細は[報告書](./report-box-api-call-reduction.md)を参照。要点:

- コラボレーター一覧は、フォルダが変わるたびに取得する（キャッシュしない）。API 呼び出し回数が問題になった場合に、対策する（運用して判断する。2026-12）。
- 追加時の重複チェックでは、必ず最新を取得する。
- 復元時は、ルートを経由せず直接表示する。
- Explorer のフォルダ取得は、Box 側が毎回強制的に通信するため、設定では削減できない。

### 10.2 レスポンシブ

- 画面幅が広いとき（`lg` 以上）は、左に Explorer、右に幅 24rem のコラボレーションパネルを並べる。それ未満では、縦に並べる。

## 11. テスト

| 対象 | ファイル | 備考 |
| --- | --- | --- |
| SS 画面 | `src/pages/SS.test.tsx` | `useFolderNavigation`、`PathBar`、`CollaborationPanel` はスタブに置き換えて検証している（`useBoxExplorer` は実物。`window.Box` は未設定） |
| ヘルパー | `SS.test.tsx` 内 | `toCollaborationListItem` 等の分岐 |
| スライス | `src/redux/slices/ssSlice.test.ts` | 一覧の取得、コラボレーションの追加・変更・削除 |
| パネル / 行 / パスバー | `src/components/ss/*.test.tsx` | |
| `useBoxExplorer` | `src/hooks/useBoxExplorer.test.tsx`（20 件） | トークンの決定、`show()` の引数、復元先、`navigate` イベントの購読と、状態への反映、`hide()` による破棄を、偽の `window.Box` で検証している |
| `useCollaboratorActions` | `src/hooks/useCollaboratorActions.test.tsx` | 追加・削除・ロール更新の成功と失敗の流れ、実行中フラグ、フォームのリセットを検証している |
| `useFolderNavigation` | `src/hooks/useFolderNavigation.test.tsx`（30 件） | 履歴・復元・「戻る / 進む」を、フック単体で検証している |

## 12. 制約・既知事項・要確認

| 項目 | 内容 |
| --- | --- |
| 本番 API | このリポジトリのモックからは、エンドポイント、エラー形式（特に、重複追加時のエラー）が確認できない。要確認 |
| 領域の一覧 | ルート検証が、固定の `SHARE_AREAS` と照合している。本番で、ログイン利用者ごとに領域が変わる場合は、照合先の変更が必要 |
| 状態の永続化 | 復元用の状態は、ページの再読み込みで失われる |
| 一覧の古さ | 他の人の変更は、最大 5 分は反映されない（この画面からの変更は即時に反映される） |
| 復元先の取得失敗 | 復元先が削除された、または権限を失った場合の処理がなく、復元中の表示が続く可能性がある |
| 復元先がルートの子孫でない場合 | Box 上で移動された場合など。パンくずが、All Files からの全階層で表示される |
| Box Drive のパス | `C:\Users\{ID}\Box` の固定。環境が異なると開けない |
| Explorer の領域 | 領域の描画は、アクセストークン（Redux）の有無で決まる。`localStorage` の開発用トークンのみがある場合、`show()` の呼び出しは行われるが、描画先の領域がなく、表示されない可能性がある（コード上の観察。未検証） |
| 変更系操作の無効化 | 画面上のボタンを隠すだけで、Box 側の権限は変わらない（トークンのダウンスコープで絞る設計は [spec-box-token-downscope.md](spec-box-token-downscope.md)） |
| 画面部品のバージョン | Box UI Elements は `26.0.0` に固定（CDN。2026-11-25 に 23.0.0 から更新）。`currentFolderId` は公式未記載の挙動に依存している。jsdom 上で、依存している動きが 23.0.0 と同じことを検証済み（React 19 は関係しない）。**更新後の、画面の見た目と、本物の Box との通信（26 が新しく送る `X-Box-Client-Version` ヘッダーの CORS）は、未確認**（[検証報告](report-box-ui-elements-26-verification.md) の第 7.2 節）。戻すときは、`index.html` の 2 行を `23.0.0` に戻す |
| 共有リンク（Share） | ファイルの行の「…」メニューの「Share」（共有リンクの作成）は、既定で出る（23・26 とも）。**`canShare: false` と `canSetShareAccess: false` で、出さないようにしてある**（2026-11-25。jsdom で、消えることを確認済み。テスト: `useBoxExplorer.test.tsx`） |
| パスバーの表示 | 経路が 2 階層以上のとき、先頭の階層の表示が `\share\` + `\` + 階層名となり、バックスラッシュが 2 つ続く表記になる（コード上の観察。画面での確認は未実施） |
| 削除した試作 | フォルダ取得のキャッシュと、パスバーの更新ボタンは、使わないことにして、コードごと削除した（2026-12。復活させるときは、コミット `319f0c3` の前後の履歴を参照）。コラボレーター一覧のキャッシュも削除した。本番環境は、`319f0c3` の直前の状態で、開発用トークンも入っていない。本番へ反映するときは、開発用トークンに関する部分を、含めないこと |

## 13. 既存の画面仕様書案との差異

[`screen-spec-user-sharearea-ss.md`](./screen-spec-user-sharearea-ss.md) の第 7 章（SS）と、現行実装の差異。提出前に、いずれかへの統一が必要。

| 箇所 | 画面仕様書案の記載 | 現行実装 |
| --- | --- | --- |
| 戻るボタンの名称（7.2） | 「センター専用領域に戻る」 | 「ShareArea に戻る」 |
| Box Drive で開く（7.3） | 「エクスプローラーで開きます」のメッセージを表示する | メッセージは表示しない（`isexplorer:` を開くのみ） |

> コラボレーター一覧、追加時の重複チェックの最新取得は、画面仕様書案の 7.4〜7.6 に、2026-11-05 に反映済みである。
