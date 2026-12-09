# 設計: 擬似ログイン（別ユーザーとしての表示、保守用）

状態: モック環境で実装済み（仮決めの範囲。動かし方は、これから詰める）

## 1. 目的
別ユーザーで起きた不具合を、保守担当が再現できるように、**ログインユーザーを入れ替えて画面を表示する**。

## 2. 決めたこと（仮）
| 項目 | 内容 |
|---|---|
| 開始方法 | URL パラメータ `?impersonate=<userCd>`、またはヘッダーのユーザーメニュー →「擬似ログイン」でコードを入力 |
| 使える人 | システム管理者のみ（仮: `perm_cd === "admin"`）。擬似ログイン中も、**本人**で判定する |
| 保持 | しない（メモリのみ）。再読み込みで本人に戻る。URL パラメータが付いたままなら、再読み込みで再開する |
| 終了 | ヘッダー下の帯の「解除」。URL パラメータも外す |

## 3. 実装
- `userSlice`: `impersonation`（本人の `originalUserCd` / `originalUserInfo`）、`startImpersonation`（thunk）、`stopImpersonation`（reducer）、`canImpersonateSelector`
  - 開始: 管理者の検証 → `getUser` → 対象が見つからなければ失敗 → `loginUserCd` / `loginUserInfo` を入れ替え（`applyLoginUserInfo` を通すので、`x-jcl-user` も入れ替わる）
  - 擬似ログイン中に別ユーザーへ入れ替えても、戻る先は本人のまま
- `src/hooks/useImpersonation.ts`: 開始・終了の処理、URL パラメータの検知（ログインユーザーの読み込み前・管理者でないときは、何もしない。失敗したらトーストを出してパラメータを外す）
- `src/components/common/Impersonation/Impersonation.tsx`: 帯（`ImpersonationBanner`）、入力ダイアログ（`ImpersonationDialog`）
- `Header.tsx`: 上記を組み込み
- テスト: `src/redux/slices/impersonation.test.ts`

## 4. 注意点・今後
- **クライアントだけの擬似ログインは、見た目の再現まで。** サーバーが `x-jcl-user` を信用しなければ（Windows 認証 / HENGE の結果で本人を判定していれば）、API の結果・403・Box のトークンは、本人のまま。
- 本番で使うなら、**サーバー側で「管理者だけが代理で動ける」検証と、開始・終了の監査ログ**が必要。クライアントの判定だけでは、迂回できる。
- 擬似ログイン中の更新操作は、**そのユーザーとして実行される**（モックでは、メモリ上のみ）。本番では、読み取り専用にするかを決める。
- `refreshLoginUser` は `loginUserCd`（= 擬似ログイン先）を取り直す。
