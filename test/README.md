# テストの書き方ガイド

テストを**一度も書いたことがない人**が、このリポのテストを自分で書けるようになるためのガイドです。
TypeScript と React が、ある程度読めることを前提にしています。

## このガイドの使い方

| 部 | 章 | できるようになること |
|---|---|---|
| **第 1 部 書いてみる** | [1. 最初の 1 件](#1-最初の-1-件) | テストを作って、実行して、結果を読める |
| | [2. テストの基本の形](#2-テストの基本の形) | 画面の無いコードのテストを書ける |
| **第 2 部 道具を覚える** | [3. 画面のテスト](#3-画面のテスト) | 部品を描画して、操作して、確かめられる |
| | [4. モック](#4-モック) | 偽物が要るかを判断して、用意できる |
| | [5. 非同期のテスト](#5-非同期のテスト) | あとから起きる変化を待てる |
| **第 3 部 自分で設計する** | [6. 何をテストするか](#6-何をテストするか) | 仕様を機能ごとに書き、テストの項目を出し、名前を付けられる |
| | [7. 1 ファイルを書き切る](#7-1-ファイルを書き切る) | テストの無い部品を渡されて、仕上げられる |
| **第 4 部 引いて使う** | [8. 困ったとき](#8-困ったとき) | 原因を自分で調べられる |
| | [9. 実例集](#9-実例集) | 似た形のテストを、真似して書ける |
| | [付録](#付録) | チェックリスト、参考ファイル |

**初めての人は、1 → 2 → 3 → 6 → 7 の順で読んでください。** 4 と 5 は、7 章で必要になったときに戻れば足ります。

**テストが落ちたとき**は、症状別の手順書 [troubleshooting.md](./troubleshooting.md) を見てください（このガイドの 8 章は、その要約です）。

各章の最後の「**最低限これだけ**」について: テストは、足そうと思えばいくらでも足せて**キリがありません**。全部できなくてよいので、そこに書いたことは満たしてください。

---

# 第 1 部 書いてみる

## 1. 最初の 1 件

### 1.1 テストとは

**自分の書いたコードが期待どおり動くかを確かめる、もう一つのコード**です。
一度書けば、あとでコードを直したときに、壊していないかをすぐに確かめられます。

### 1.2 作る

`src/pages/first.test.ts` というファイルを作り、次をそのまま貼ります（練習用なので、終わったら消します）。

```ts
import { deriveUserId } from "@/pages/userEditSchema";

describe("deriveUserId", () => {
  it("先頭の Y\\ を取り除く", () => {
    expect(deriveUserId("Y\\taro")).toBe("taro");
  });
});
```

`deriveUserId` は、アカウント名の先頭の `Y\` を取り除く、実際にこのリポにある関数です（文字列の中の `\\` は、`\` 1 文字を表します）。

- ファイル名は **`対象の名前.test.ts`**（画面の部品なら `.test.tsx`）にします。この名前なら、Jest が自動で見つけます。
- 置き場所は、**対象のファイルと同じフォルダ**です。
- `@/` は `src/` を指します。

### 1.3 実行する

```bash
yarn jest first.test
```

```
Tests:       1 passed, 1 total
```

### 1.4 わざと失敗させる

`toBe("taro")` を `toBe("jiro")` に変えて、もう一度実行します。

```
● deriveUserId › 先頭の Y\ を取り除く

  Expected: "jiro"
  Received: "taro"
```

- **Expected が期待した値、Received が実際の値**です。失敗の原因を探すとき、最初にここを見比べます。
- `●` の行は「どのテストが」失敗したか、その下にはテストの何行目かが出ます。

### 1.5 コマンド

```bash
yarn test                      # 全部
yarn test:watch                # 保存するたびに再実行
yarn test:coverage             # どこまでテストが通ったかも出す
yarn jest first.test           # ファイル名で絞る
yarn jest -t "取り除く"         # テスト名（it の文字）で絞る
```

> **最低限これだけ**: 作る → 実行する → **失敗するところを一度見る**。
> コマンドの全部を覚えようとすると、キリがありません。`yarn jest ファイル名` だけで始められます。

---

## 2. テストの基本の形

### 2.1 骨格

```ts
describe("まとまりの名前", () => {        // テストをまとめる箱。入れ子にしてもよい
  beforeEach(() => {
    // 各テストの直前に、毎回走る準備
  });

  it("〜のとき、〜になる", () => {          // テスト 1 件。test と書いても同じ
    // ① 準備   ② 操作   ③ 確認
    expect(実際の値).toBe(期待する値);
  });
});
```

- **テストは「準備 → 操作 → 確認」の順**で書きます。
- **1 つの `it` では、1 つのことだけ確かめます。**
- `it` の名前は、**読めば何を保証しているか分かる文**にします。`"正しく動く"` は、何も伝えません。

### 2.2 確認の書き方（マッチャー）

| 書き方 | 意味 |
|---|---|
| `.toBe(v)` | `===` で同じ（数値、文字列、真偽値） |
| `.toEqual(v)` | 中身が同じ（オブジェクト、配列） |
| `.toBeUndefined()` / `.toBeNull()` | その値である |
| `.toMatch(/正規表現/)` | 文字列が正規表現に合う |
| `.toHaveBeenCalledTimes(n)` | 偽の関数（4 章）が n 回呼ばれた |
| `.toHaveBeenCalledWith(a, b)` | この引数で呼ばれた |
| `.toBeInTheDocument()` | 画面にその要素がある |
| `.toBeDisabled()` / `.toHaveValue(v)` / `.toHaveTextContent(s)` | 画面の要素の状態 |
| `.not.〜` | 逆（例: `.not.toBeInTheDocument()`） |

### 2.3 いちばん簡単なテスト: 関数とスライス

画面が無いコードは、**呼んで、結果を確かめるだけ**です。

**関数**（実例: `src/pages/ssHelpers.test.ts`）

```ts
import { buildPath } from "@/pages/ssHelpers";

describe("buildPath", () => {
  it("ID が '0' なら、ルートを返す", () => {
    const folder = { id: "0", name: "All Files", pathCollection: { entries: [] } };
    expect(buildPath(folder)).toEqual({ fullPath: "\\share\\", relativePath: "" });
  });
});
```

**Redux のスライス**（実例: `src/redux/slices/impersonation.test.ts`）
本物のストアを作り、`dispatch` して、`getState()` を確かめます。

```ts
import { configureStore } from "@reduxjs/toolkit";
import { startImpersonation, userSliceReducer } from "@/redux/slices/userSlice";

describe("startImpersonation", () => {
  it("システム管理者でなければ、開始できない", async () => {
    const store = configureStore({ reducer: { user: userSliceReducer } });
    await store.dispatch(startImpersonation("u001"));
    expect(store.getState().user.impersonation).toBeUndefined();
  });
});
```

> **最低限これだけ**: 「準備 → 操作 → 確認」の形で、**正常な 1 件と、そうでない 1 件**。
> 入力の組み合わせをすべて並べようとすると、キリがありません。**境目の値**（6.2）を優先します。

---

# 第 2 部 道具を覚える

## 3. 画面のテスト

流れは「**描画する → 要素を探す → 操作する → 確かめる**」です。本物のブラウザではなく、jsdom（擬似ブラウザ）の中に描画します。

### 3.1 全体の例

```tsx
import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { setup } from "@test-utils";
import { SharedAreaFilter } from "@/components/ss/SharedAreaList";

describe("SharedAreaFilter", () => {
  it("入力した文字が onChange に渡る", async () => {
    const onChange = jest.fn();                                        // ① 準備: 偽の関数
    const { user } = setup(<SharedAreaFilter value="" onChange={onChange} />); //    描画
    await user.type(screen.getByLabelText("My Collaboration を絞り込み"), "a"); // ② 操作
    expect(onChange).toHaveBeenCalledWith("a");                        // ③ 確認
  });
});
```

### 3.2 描画する

`render` は直接使わず、このリポの道具（`@test-utils`）を使います。

| 道具 | 使うとき | 戻り値 |
|---|---|---|
| `setup(ui)` | ストアを使わない部品 | `{ user, ...描画結果 }` |
| `setupWithStore(ui, { reducers, preloadedState })` | `useSelector` を使う部品 | 上に加えて `{ store, dispatchSpy }` |

`setupWithStore` は、本物のストアを用意します。`reducers` には、**対象が読むスライスだけ**渡します。`MemoryRouter` は、**`router` オプションを渡したときだけ**包みます（`router: true`、または最初の URL を決める `router: { initialEntries: ["/manage/User"] }`）。省略すると、包みません。

### 3.3 要素を探す

`screen` は「いま描画されている画面全体」です。**人が画面を見るときの手がかり**で探します。上から順に検討します。

| 優先 | 書き方 | 手がかり |
|---|---|---|
| 1 | `getByRole("button", { name: "保存" })` | 役割と名前 |
| 2 | `getByLabelText("戻る")` | `aria-label`、`<label>` |
| 3 | `getByText("保存")` | 表示されている文字 |
| 4 | `getByTitle("…")` | `title` 属性 |
| 最後 | `getByTestId("select")` | `data-testid`（主に偽物の部品に付ける） |

先頭の言葉で、**見つからないときの動き**が変わります。

| 書き方 | 見つからないとき | 使いどころ |
|---|---|---|
| `getBy…` | その場で失敗 | あるはずの要素 |
| `queryBy…` | `null` | **無いことの確認** |
| `findBy…` | 出るまで待つ | あとから出る要素（5 章） |

2 つ以上あるときは `getAllBy…`（配列）を使います。

### 3.4 操作する

`setup` が返す `user` を使います。**必ず `await` を付けます。**

| 書き方 | 操作 |
|---|---|
| `await user.click(el)` | クリック |
| `await user.type(el, "abc")` | 入力 |
| `await user.clear(el)` | 入力欄を空にする |
| `await user.selectOptions(el, "c1")` | `<select>` の選択 |

> **最低限これだけ**: `getByRole` か `getByText` で探し、「無いこと」は `queryBy`、操作は `await`。
> 探し方の正解を追求すると、キリがありません。**人が読める手がかりで一意に取れれば**十分です。

---

## 4. モック

### 4.1 モックとは

**テスト対象が使っている別の部品を、偽物に差し替えること**です。理由は 3 つあります。

1. 本物が jsdom で**動かない**（Radix のメニュー、Box の画面など）
2. 本物を**呼びたくない**（通信、画面の移動など）
3. **呼ばれたかを確かめたい**（トーストなど）

**テスト対象そのものは、偽物にしません。** 偽物にすると、何も確かめていないことになります。

### 4.2 偽の関数

`import { jest } from "@jest/globals";` してから使います。

| 書き方 | 役割 |
|---|---|
| `jest.fn()` | 何もせず、呼ばれた回数と引数を記録する |
| `.mockReturnValue(v)` | `v` を返す |
| `.mockResolvedValue(v)` / `.mockRejectedValue(e)` | 成功する / 失敗する Promise を返す |
| `.mockImplementation(fn)` | 呼ばれたら `fn` を実行する |
| 各名前の末尾に `Once` | **次の 1 回だけ**。ただし、**使い切らないと、次のテストに残る**（4.7） |
| `jest.spyOn(obj, "method")` | 本物を見張る。上の指定を足すと差し替えられる。終わったら `mockRestore()` |

**このリポは、各テストの前に、モックの記録を自動で消し、`spyOn` を本物に戻します**（`jest.config.ts` の `clearMocks`、`restoreMocks`）。ただし、`mockReturnValue` で決めた値は、自動では戻りません。`beforeEach` で、既定を決めます（4.7）。

| 掃除 | 消えるもの |
|---|---|
| `jest.clearAllMocks()` | 呼び出しの記録 |
| `jest.resetAllMocks()` | 記録と、設定した戻り値（`spyOn` は、本物に戻らず、`undefined` を返す） |
| `jest.restoreAllMocks()` | `spyOn` を本物に戻す（`jest.fn` の戻り値と記録は、消えない） |

何が、いつ、消えるかの一覧は、**4.7** にあります。

### 4.3 ファイルごと差し替える

`jest.mock("@/パス")` は、そのファイルを丸ごと偽物にします。**書かなければ、本物が使われます。**

| # | 方法 | 偽物の中身 | 向いている場面 |
|---|---|---|---|
| ① | `jest.mock("@/x")`（`__mocks__` なし） | 自動生成。関数は `undefined` を返し、部品は何も出さない | 呼ばれたかだけ見たい |
| ② | `jest.mock("@/x", () => ({ … }))` | その場に書いた内容 | そのテストだけで使う |
| ③ | `__mocks__` ファイル + `jest.mock("@/x")` | そのファイルの内容 | 複数のテストで使い回す |
| ④ | `jest.spyOn` | 1 つのメソッドだけ偽物 | 1 か所だけ失敗させたい |
| ⑤ | `jest.config.ts` の `moduleNameMapper` | `test/mocks/` の内容 | 全テスト共通（**テストには何も書かない**）。CSS、画像、アイコン用 |

**② の例**

```tsx
jest.mock("@/components/common/Information/Information", () => ({
  Information: () => <div data-testid="information" />,   // 「置かれている」ことだけ分かればよい
}));
```

`jest.mock` は、書いた位置に関係なく**ファイルの先頭で実行されます**。`() => ({ … })` の中から、外で作った変数を使わないでください。

### 4.4 どれを選ぶか

```
本物のままでテストできる？
 ├─ はい → モックしない
 └─ いいえ
      ├─ router / アイコン / CSS          → ⑤ 設定済み。何もしない
      ├─ 4.5 の表にある                   → ③ 1 行書くだけ
      ├─ 1 メソッドの結果だけ変えたい     → ④
      ├─ 呼ばれたかだけ見たい             → ①
      └─ それ以外                         → ②（2 回目に同じものを書きたくなったら ③ へ）
```

### 4.5 用意済みの偽物

**1 行書けば使えるもの（③）**

| `jest.mock(…)` に書くパス | テストでの見え方 |
|---|---|
| `@/components/ui/select` | 普通の `<select data-testid="select">` |
| `@/components/ui/radio-group` | `<input type="radio">` |
| `@/components/ui/dialog` | `open` のときだけ中身を出す |
| `@/components/ui/tooltip` | 中身を素通し。説明の文は出ない |
| `@/components/ui/tabs`、`@/components/ui/dropdown-menu` | 素通しの簡易版 |
| `@/components/ui/sonner` | `toast` の呼び出しを記録 |
| `@/components/layout/Layout` | `children` をそのまま出す |
| `@/components/common/Confirm/ConfirmButton` | 押すと、確認なしで `onHandle` を呼ぶ |
| `@/components/common/AutoComplete/AutoCompleteSingle` / `AutoCompleteMulti` | `<select>` |
| `@/components/common/Pagination/Pagination`、`@/components/common/LoadingOverlay` | 簡易版 |
| `@/redux/slices/userSlice`、`@/redux/slices/permissionSlice` | thunk（通信する処理）だけ偽物。selector と reducer は本物 |

**自動で効いているもの（⑤）**

| 対象 | テストでの扱い |
|---|---|
| `react-router` | `useNavigate`、`useParams`、`useLocation`、`useOutletContext`、`useSearchParams` が `jest.fn`（直下の `__mocks__/react-router.tsx`）。`jest.mocked(…)` で値を決める。あとは本物 |
| `lucide-react` | アイコンは `data-testid="chevron-up"` のような要素になる。**一覧に無いアイコンは `undefined`**（8.2） |
| CSS、画像 | 空 |

**`react-router` の偽物と、本物にする方法**

直下の [`__mocks__/react-router.tsx`](../__mocks__/react-router.tsx) が、**全テストで自動的に効きます**。`jest.fn` にしているのは、**5 つのフック**です。何も決めなければ、`useNavigate` は `undefined`、`useParams` は `{}`、`useLocation` は `pathname: "/"` の場所、`useOutletContext` は `{}`、`useSearchParams` は `[空の URLSearchParams, jest.fn()]` を返します。`MemoryRouter`、`NavLink`、`Navigate` などは、本物です。

| フック | 何も決めなかったとき | テストからの操作 |
|---|---|---|
| `useNavigate()` | `undefined`（`navigate` を呼ぶ画面のテストは、自分の `jest.fn()` を返させる） | `jest.mocked(useNavigate).mockReturnValue(navigate as never)`（`navigate` は、自分で作った `jest.fn()`） |
| `useParams()` | `{}` | `jest.mocked(useParams).mockReturnValue({ id: "1" })`。URL から取りたいテストは、`mockImplementation(jest.requireActual("react-router").useParams)` で本物に戻す（実例: `SS.test.tsx` の「画面に入る」） |
| `useLocation()` | ルート（`pathname: "/"`） | `jest.mocked(useLocation).mockReturnValue({ pathname: "/x", search: "", hash: "", state: null, key: "k" })`。`initialEntries` の URL を見たいテストは、`mockImplementation(jest.requireActual("react-router").useLocation)` で本物に戻す（実例: `Header.test.tsx`、`TabsBar.test.tsx`） |
| `useOutletContext()` | `{}` | `jest.mocked(useOutletContext).mockReturnValue({ k: 1 })` |
| `useSearchParams()` | `[空の URLSearchParams, jest.fn()]` | `jest.mocked(useSearchParams).mockReturnValue([new URLSearchParams("a=1"), jest.fn()])` |

`react-router` から、ふつうに `import` します。`jest.mocked` で包むと、渡す値に型が付きます。

```ts
import { jest } from "@jest/globals";
import { useNavigate, useParams } from "react-router";

const navigate = jest.fn();
beforeEach(() => {
  navigate.mockClear();
  jest.mocked(useNavigate).mockReturnValue(navigate as never);
});
// ... expect(navigate).toHaveBeenCalledWith("/a")
```

値は、各テストの前に、自動で初期値に戻ります（`test/jest.setup.ts`）。

**ルーターの動きそのものを確かめたいテストは、偽物が効いていると意味がありません。** ファイルの先頭に `jest.unmock("react-router")` を書いて、本物にします（実例: `SideMenu.routing.test.tsx`）。

**Router が要るテスト**（`NavLink`、`Navigate`、`useLocation` を使う画面）は、本物の `MemoryRouter` で包みます。

```ts
setupWithStore(<CenterManage />, {
  reducers,
  router: { initialEntries: ["/manage/Center"] },    // 最初の URL。省略（router なし）だと、包まない
});
// query や state も渡すときは、{ pathname, search, state } で書く
// router: { initialEntries: [{ pathname: "/manage/Center", state: { deletedCenterCd: "c001" } }] }
```

`Router` を自分で組むとき（`setupWithStore` を使わないとき）は、`MemoryRouter initialEntries={[path]}` で包みます。

**遷移を確かめる**

- `useNavigate` で遷移する → 自分で用意した `navigate`（上の例）の呼び出しを確かめる。
- `Navigate`（リダイレクト）で遷移する → 本物の `Routes` で包み、**遷移先の目印の画面が出る**ことを確かめる（実例: `SS.test.tsx`）。
- `NavLink` の選択中の表示 → 本物なので、`aria-current="page"` で確かめる（実例: `SideMenu.routing.test.tsx`）。

### 4.6 `__mocks__` ファイルを作る

1. **本物と同じフォルダの `__mocks__/` に、同じファイル名**で置く（`ui/select.tsx` → `ui/__mocks__/select.tsx`）。
2. テストに `jest.mock("@/components/ui/select");` と書く。
3. **本物と同じ名前で export** し、**同じ props を受け取る**。
4. 見た目だけの部品は `() => null`、中身を通すだけの部品は `({ children }) => <>{children}</>` にする。

一部だけ偽物にするときは、`jest.requireActual` で本物を取り出します（手本: `src/redux/slices/__mocks__/userSlice.ts`）。

```ts
const actual = jest.requireActual("../userSlice");   // from "../userSlice" と書くと、自分自身を読んで無限ループになる

export const userSelector = actual.userSelector;      // 読むだけのものは本物
export const getUserList = jest.fn((arg) => ({ type: "getUserList", payload: arg }));  // 通信する処理は偽物
```

本体に thunk を足して、そのスライスを偽物にしているテストがあれば、`__mocks__` にも足します。

> **最低限これだけ**: **本物で動くなら、偽物にしない。** 使うときは、テストの先頭に `jest.mock` を明示する。
> 依存を前もって全部偽物にしようとすると、キリがありません。**動かなかったものだけ**で十分です。

### 4.7 モックは、いつ、何が、リセットされるか

**考え方**

1 つのテストファイルは、1 つの部屋です。部屋に置いたモックは、全部のテストで**共有**です。あるテストがモックをいじると、**次のテストにも、そのまま残ります**。ファイルが変われば、別の部屋になります。

**決まりは、1 つです。**

> **使うモックの「返す値」の既定は、`beforeEach` で、全部、決める。**

テストの中では、変えたいものだけを変えます。次のテストの前に、`beforeEach` が、全部、既定に戻します。

```ts
beforeEach(() => {
  // このファイルで使うモックの既定を、全部、ここで決める
  jest.mocked(useFolderNavigation).mockReturnValue(makeBoxExplorerMock());
  jest.spyOn(BoxApi.prototype, "getFolderCollaborations").mockResolvedValue({ data: [] });
});
```

**`describe` の中で、値を上書きするとき**

`describe` の `beforeEach` で決めた値は、**その `describe` が終わっても、消えません**。モック自身に書き込まれるので、後ろの `describe` のテストにも、そのまま残ります。

だから、そのモックを使うなら、**ファイル直下の `beforeEach` に、既定の値を必ず置きます**。ファイル直下の `beforeEach` は、全テストの前に、先に動きます。`describe` の `beforeEach` は、その後に動いて、必要なところだけ上書きします。

```ts
beforeEach(() => {                                   // ファイル直下: 全テストの前。これが実質のリセット
  jest.mocked(useFoo).mockReturnValue("既定の値");
});

describe("A", () => {
  beforeEach(() => {                                 // A のテストだけ、上書き
    jest.mocked(useFoo).mockReturnValue("A の値");
  });
  // ...
});
describe("B", () => {
  // B は、何も書かなくても、ファイル直下の「既定の値」になる
});
```

ファイル直下の `beforeEach` が戻すのは、**そこに書いたモックだけ**です。書いていないモックは、前のテストの値が残ります。

あとは、自動です。

| 自動でやってくれること | 誰が |
|---|---|
| 呼び出しの記録を、毎回、消す | `jest.config.ts` の `clearMocks: true` |
| `spyOn` を、毎回、本物に戻す | `jest.config.ts` の `restoreMocks: true` |
| `react-router` の 5 つのフックを、毎回、既定に戻す | `test/jest.setup.ts` の `resetRouterMock()` |

**例外が 1 つ: `…Once`**
`mockReturnValueOnce` は、**使い切らないと、次のテストに残ります**(自動では消えません)。使わないか、使い切ります。

**迷ったとき**
下の ①〜⑤ は、「なぜ、そうなるのか」の裏づけです。ふつうに書くときは、読まなくて構いません。落ちたときだけ、見てください。

**① どんな状態があるか**

| 状態 | 例 |
|---|---|
| ① 返す値・実装 | `mockReturnValue("a")`、`mockImplementation(fn)`、`jest.fn(() => "init")` の `() => "init"` |
| ② 呼び出しの記録 | `mock.calls`、`toHaveBeenCalledTimes(…)` が見ているもの |
| ③ `…Once` の待ち行列 | `mockReturnValueOnce("x")`。**使い切らないと残る** |
| ④ `spyOn` の差し替え | 本物のメソッドが、偽物に置き換わっている状態 |

**② 操作ごとに、何が消えるか(実測)**

Jest 30 で、実際に動かして確かめた結果です(○ = 消える/戻る、× = 残る)。

| 操作 | ① 返す値・実装 | ② 呼び出しの記録 | ③ Once | ④ `spyOn` の差し替え |
|---|---|---|---|---|
| `mockClear()` / `jest.clearAllMocks()` | × 残る | ○ 消える | × 残る | × 差し替えたまま |
| `mockReset()` / `jest.resetAllMocks()` | ○ 消える（`undefined` を返す）**`jest.fn(実装)` の初期実装も消える** | ○ 消える | ○ 消える | × **差し替えたまま。返す値が `undefined` になる**（本物には戻らない） |
| `jest.restoreAllMocks()` | × 残る（`jest.fn` には効かない） | × 残る | × 残る | ○ 本物に戻る |
| `mockRestore()`（`spyOn` の戻り値に付ける） | — | ○ 消える | — | ○ 本物に戻る |
| `beforeEach` で `mockReturnValue(v)` を入れ直す | ○ 上書きされる | × 残る | × **残る** | × 変わらない |

**ここが、つまずきやすい点です。**

- `restoreAllMocks()` は、`jest.fn()` の**返す値も記録も、消しません**。`spyOn` だけを元に戻します。
- `mockReset()` を `spyOn` に付けても、**本物には戻りません**。`undefined` を返す偽物になります。本物に戻すのは、`restoreAllMocks` か `mockRestore` です。
- `mockReset()` は、`jest.fn(() => "init")` の `"init"` も消します。`jest.mock` の中の既定の実装（`useAreaAdminGate` の `"allowed"` など）も、消えます。
- `mockClear()` は、`mockReturnValue` で決めた値を**消しません**。「記録を消した」だけです。

**③ 設定で自動にできるもの(`jest.config.ts`)**

実測した結果です。このリポは、**`clearMocks` と `restoreMocks` を入れています**（`resetMocks` は入れていません）。

| 設定 | 毎テストの前に、自動で起きること | 注意 |
|---|---|---|
| `clearMocks: true` | ② 呼び出しの記録が消える | ①③④は残る |
| `restoreMocks: true` | ④ `spyOn` が本物に戻る | `jest.fn` の ①②③ は残る |
| `resetMocks: true` | ①②③が消える。`spyOn` は `undefined` を返す偽物になる | **`jest.fn(実装)` や `__mocks__` の既定の実装も消える**ので、既存のテストの前提が崩れる |

**④ このリポで、どこで、何がリセットされるか**

| 範囲 | 場所 | 何をする |
|---|---|---|
| 全テスト(自動) | `jest.config.ts` の `clearMocks: true`、`restoreMocks: true` | ② 呼び出しの記録が消え、④ `spyOn` が本物に戻る。**①と③は戻らない** |
| 全テスト(自動) | `test/jest.setup.ts` の `beforeEach` → `resetRouterMock()` | `react-router` の 5 つのフックを `mockReset()` して、既定の動きを入れ直す。**①②③が全部、毎回戻る** |
| そのファイルの全テスト | ファイル直下の `beforeEach` | 既定の値を入れる。例: `SS.test.tsx` の `useFolderNavigation`、`getFolderCollaborations` |
| ある `describe` だけ | その `describe` の `beforeEach` / `afterEach` | 例: 「画面に入る」の `useParams` を本物に戻す `beforeEach`、`mockGate("allowed")` の `afterEach` |
| 1 つのテスト | テストの中 | `mockReturnValue` などで、そのテストだけ変える。**戻す処理は、上のどれかが担う** |

下の階層ほど、後に動くので、上の既定を上書きできます(全テスト → ファイル → `describe` → テスト)。

**⑤ 漏れていないことを、確かめる方法**

```bash
yarn jest --randomize --seed=1   # テストの順番を、ランダムに入れ替えて流す
```

順番を入れ替えて、落ちるテストがあれば、前のテストの状態を引き継いでいます。`--seed` を変えて、何回か流します。落ちたときは、同じ `--seed` で再現できます。

---

## 5. 非同期のテスト

### 5.1 なぜ待つのか

ボタンを押した直後には、通信の結果も、画面の更新も、まだ起きていません。

```
クリック → 処理の開始 → （ここから先はあとで起きる） → 結果が返る → 画面の更新・トースト
```

押した直後に `expect` すると失敗します。**起きるまで待つ**必要があります。

### 5.2 使うのは 4 つ

| 書き方 | していること | 段階 |
|---|---|---|
| `.mockResolvedValueOnce(x)` / `.mockRejectedValueOnce(e)` | 通信の成功 / 失敗を作る（本物は呼ばない） | ① 準備 |
| `await user.click(…)` | 操作と、その直後の再描画を待つ | ② 操作 |
| `await act(async () => { … })` | 手動で呼んだ処理の再描画を待つ（まれ） | ② 操作 |
| `await waitFor(() => expect(…))` | `expect` が通るまで、繰り返し確かめる | ③ 確認 |

### 5.3 例: 通信が失敗したら、トーストを出す

`src/pages/UserEdit.test.tsx` の形です（`makeStore` は、そのファイルの中で画面を描画する関数です）。

```tsx
// ① 準備: API を「失敗する Promise」にする
const spy = jest.spyOn(SearchSetApi.prototype, "clearSearchSet")
  .mockRejectedValueOnce(new Error("APIタイムアウト"));
const { user } = makeStore();

// ② 操作
await user.click(screen.getByText("リセット"));

// ③ 確認: 失敗が返って、トーストが出るまで待つ
await waitFor(() => {
  expect(toast.error).toHaveBeenCalledWith(
    "検索条件のリセットに失敗しました",
    expect.objectContaining({ description: "APIタイムアウト" }),
  );
});

spy.mockRestore();   // 後片付け
```

### 5.4 よくある間違い

| 間違い | 起きること |
|---|---|
| `user.click` の `await` を忘れる | `act(...)` の警告が出る、結果が不安定になる |
| 待たずに `expect` する | まだ起きていないので失敗する |
| `waitFor` の中に `expect` が無い | 何も待たずに通る |
| `waitFor` で「呼ばれて**いない**こと」を確かめる | 待つ前に通ってしまう。先に、起きるはずの別の変化を待つ |

> **最低限これだけ**: **成功と失敗の 2 件**を書き、結果は `await waitFor` で待つ。
> 通信のタイミングの組み合わせは、キリがありません。**古い返事が新しい表示を上書きすると困る箇所**だけ追加します（実例 9.8）。

### 5.5 「状態を渡す」と「API の戻り値を決める」の使い分け

画面に出したい値(一覧など)を決めるには、**2 つの方法**があります。

| 方法 | やること | 例 |
|---|---|---|
| A. 状態を渡す | `makeStore({ ss: { collaborationsByFolderId: … } })` のように、ストアの初期状態に、値を入れる | `preloadedState` |
| B. API の戻り値を決める | `jest.spyOn(BoxApi.prototype, "getFolderCollaborations").mockResolvedValue({ data: […] })` | 通信を偽物にする |

**どちらを使うかは、「描画のあとに、状態を書き換えるものがあるか」で決めます。**

**① テストの値は、「`expect` の行に来たとき」に評価される**

- テストは、上から順に実行されるだけです。「描画や副作用が終わるまで、自動で待つ」ことは、ありません。待つには、`await` か `waitFor` を、自分で書きます。
- `render()`(`setup`、`setupWithStore`、`makeStore` の中)が戻った時点で終わっているのは、**最初の描画と、`useEffect` の実行まで**です。`useEffect` の中で始めた通信の**結果は、まだ反映されていません**(Promise は、次の `await` で解決します)。
- `waitFor` は、**条件を満たした最初の瞬間**に終わります。「すべて終わったとき」ではありません。1 回目の確認は、すぐ行われます。

**② 描画のあとに状態を書き換えるものがあると、渡した状態は、上書きされる**

実例は、`SS` の一覧です。`SS` は、マウントすると、`useEffect` で `getFolderCollaborations` を dispatch します。取得が成功すると、一覧は、API の戻り値で置き換わります。

`SS.test.tsx` で、実際に確かめた結果です(状態に「行 A」を渡し、API は空の一覧を返す設定)。

| 確認した場所 | API の呼び出し回数 | 画面の行 |
|---|---|---|
| `makeStore()` の直後(同期) | 1 回 | **行 A が出ている** |
| `await waitFor(…)` を 1 つ挟んだ後 | 1 回 | **空になっている** |
| `waitFor(行 A がある)` | — | **通ってしまう**(1 回目の確認が、上書きの前に走るため) |

- 取得は、`await` 1 つで済みます。上書きは、思ったより早く起きます。
- 「行 A が出ている」ことを確かめるテストが、**たまたま通る**ことがあります。上書きの前に確認したからです。そのあとで操作(`user.click`)をすると、行 A は、もうありません。

**③ 使い分け**

| 状況 | 使う方法 |
|---|---|
| 描画のあとに、状態を書き換えるものが**ない**(`useEffect` で取得しない、`dispatch` しない) | **A. 状態を渡す**。いちばん簡単です |
| 描画のあとに、**取得が成功して**、状態を書き換える | **B. API の戻り値を決める**。確認するタイミングに、左右されません |
| 取得を**失敗させたい** | `mockRejectedValue`。取得が失敗すると、状態は書き換わらないので、**状態を渡して、「前の一覧が残る」ことを確かめられる**(`SS.test.tsx` の CL-06) |
| 取得を**終わらせたくない**(一覧が未取得の状態を保ちたい) | `mockReturnValue(new Promise(() => {}))`(`SS.test.tsx` の AD-03) |

迷ったら、**コンポーネントの `useEffect` を読み**ます。マウントのときに `dispatch` や取得をしているなら、B を使います。

> **最低限これだけ**: 描画のあとに状態を書き換えるものが無ければ、状態を渡す。あれば、API の戻り値を決める。
> 「`expect` が通った」だけでは、安心できません。**確認した時点が、上書きの前ではないか**を疑います。

---

# 第 3 部 自分で設計する

## 6. 何をテストするか

テストは、**仕様の規則を 1 つずつ確かめるもの**です。次の順に進めます。

```
① 仕様を、機能ごとに区切り、要素・操作・状態を 1 行ずつ書く（ID を付ける）
        ↓
② 仕様の 1 行ごとに、コードの言葉（分岐、境目、成功と失敗）を当てて、テストの項目を出す
        ↓
③ テストを書く。describe は仕様の機能の名前、it の先頭は仕様の ID
```

仕様の 1 行に、テストは複数付きます（分岐や境目ごとに 1 件）。**どのテストも、仕様のどの行を確かめているかが分かる**ようにします。

### 6.1 仕様を書く（または探す）

すでに仕様書があれば、ここから探します（上から順）。

1. `docs/` の `spec-*.md`、`design-*.md`、`screen-spec-*.md`
2. テスト項目表（`docs/test-cases-*.md`）
3. 本体のコメントと、コミットの記録（`git log -p -- ファイル`）
4. **どこにも無ければ、依頼した人か、そのコードの担当者に聞く**

聞けないうちに書くときは、テスト名に「（現状の動き）」と付けて、仕様と区別します。
仕様と実際の動きが違ったら、テストを実際に合わせず、**違いを報告します**。

**仕様が無い、または粗いときは、次の手順で書きます。**

1. **機能に区切る。** 利用者が「ひとかたまり」と感じる単位です（例: パスバー、一覧、追加、復元）。仕様書の節にします。部品に切り出されているかは関係ありません。ページが大きくても、機能で区切れば同じです。
2. **機能ごとに、次の 3 種類を、1 行ずつ列挙する。**

| 種類 | 問い | 例（パスバー） |
|---|---|---|
| **要素** | 何が**表示される**か | パス表示、表示の分割 |
| **操作** | 何を**押す・入力する**と、何が起きるか | 戻る / 進む、パスをコピー |
| **状態** | **どんな状況**で、表示や操作が変わるか | 戻れない（ボタンが無効）、復元中 |

3. **状態は、次の 6 つを順に確かめて、書き漏らしを防ぐ。**

| 状態 | 問い |
|---|---|
| 通常 | 普通に使えるとき |
| 読み込み中 | データを待っている間、何が出るか |
| 空 | データが 0 件のとき |
| 失敗 | 通信や処理が失敗したとき |
| 権限なし・無効 | 使えない人、押せない条件のとき |
| 入力が不正 | 入力欄があるときだけ |

4. **各行に ID を付ける。** 機能の略称と番号です（例: `PB-02`）。節の番号は、組み替えで変わるので使いません。

**1 行は、要素か操作か状態の、どれか 1 つ**にします。「表示して、押せて、失敗したら…」と 1 行に詰めると、テストとの対応が崩れます。

画面を持たない hook、スライス、純粋関数は、この 3 種類ではなく、**入力 → 出力**と、**状態の遷移**（確認中 → 許可 など）で 1 行ずつ書きます。

> **最低限これだけ**: 「要素、操作、状態（失敗・空を含む）」を、1 行 1 つで列挙する。
> 仕様の細部（分岐、境目）まで書き込むと、仕様書が膨らんで、キリがありません。**細かい分岐は、②でテストの項目として出せば足ります。**

### 6.2 仕様の 1 行から、テストの項目を出す

テストの項目は、次の形の文です。

> **「（入口）がこうなら、（出口）はこうなる」**

- **入口**: 動きを変えるもの（props、ストア、URL、操作、通信の結果）
- **出口**: 外から確かめられるもの（表示、呼ばれる関数、状態の変化）

仕様の 1 行を、コードで確かめるときは、次の言葉に印を付けます。**印 1 つから、右の項目ができます。**

**入口**

| コードの言葉 | 変えて試すもの |
|---|---|
| `props` | 渡す / 渡さない / 違う値 |
| `useSelector` | ストアの状態（読み込み前、権限なし、0 件） |
| `useParams`、`useLocation` | URL（正しい / 無い / でたらめ） |
| `useState` | 初期の状態と、変わったあと |
| 通信の結果 | 成功、失敗、空 |

**分かれ道**

| コードの言葉 | 最低限のケース |
|---|---|
| `if`、`? :`、`a && <X />` | 真と偽 |
| `\|\|`、`&&` でつないだ条件 | **条件を 1 つずつ**崩した場合と、全部そろった場合 |
| `??`、`?.`、デフォルト値 | 値が無いとき |
| `switch` | `case` ごとと `default` |
| `>`、`<`、`.length`、`.min`、`.max` | **境目の値**と、その隣 |
| `trim()` | 空白だけ、前後の空白 |
| `map`、`slice`、`join` | 0 件、1 件、2 件、3 件以上 |
| `filter`、`find`、`some` | 当てはまる、当てはまらない、混ざる |
| 正規表現 | 合う、合わない、惜しい |

**出口**

| コードの言葉 | 確かめ方 |
|---|---|
| 画面の `{値}` | `getByText`、`toHaveTextContent` |
| `return null` | `queryBy…` で無いこと |
| `disabled` | `toBeDisabled()` |
| `onXxx(…)` | `toHaveBeenCalledWith`（**引数まで**） |
| `dispatch(…)` | ストアの状態（または `dispatchSpy`） |
| `navigate(…)`、`toast.…` | 偽物の呼び出し引数 |

`await`、`.then`、`catch` があれば、**成功と失敗の 2 件**です。

**コードに書かれていないことは、次の質問で足します。**

| 自分への質問 | 見つかる不具合 |
|---|---|
| 2 回やったら？ | 二重送信 |
| 途中でやめたら？ | 取り消したのに値が残る |
| 順番が違ったら？ | 読み込み前の操作、古い返事の上書き |
| 対象が変わったら？ | 前の対象の表示が残る |
| 権限の無い人が来たら？ | 見えてはいけないものが見える |

**コードを読んで、仕様に無い規則に気づいたら、テストを足す前に、仕様に 1 行足します。** 仕様に書けない規則は、そもそも要るのかを疑います（使われない分岐は、本体から消します）。

**書かなくてよいもの**: 色や余白、ライブラリ自体の動き、型で保証されていること。

> **最低限これだけ**: 仕様の 1 行につき、**正常な 1 件と、そうでない 1 件**（境目、失敗、空のいずれか）。
> 項目は際限なく出せて、キリがありません。**「これが壊れたまま出荷されたら困るか」**で線を引き、迷うものは `it.todo` で残します。

### 6.3 どこに書くか

| 確かめたいこと | 書く場所 | 手本 |
|---|---|---|
| 計算、変換、入力チェック | 関数のテスト | `ssHelpers.test.ts` |
| 状態の変わり方（順序、操作の組み合わせ） | スライスのテスト | `impersonation.test.ts` |
| hook の動き | hook のテスト | `useAreaAdminGate.test.tsx` |
| 表示の出し分け、押すと何が起きるか | 部品・ページのテスト | `PathBar.test.tsx` |

**表の上のほうで確かめられることは、上で確かめます。** 準備が少なく、速く、原因が分かりやすいためです。同じことを 2 か所で細かく確かめません。

**規則には、確かめる場所（持ち主）を 1 つ決めます。**

持ち主は、**その規則を実装している関数・部品**です。迷ったら、「この判定を、どのコードが決めているか」を見ます。

ページの部品（`SS` のように、ストアから値を取り、整えて、子に渡す部品）は、整えるときに、ヘルパーや子を使います。ページのテストで、その規則の中身まで確かめると、ヘルパーのテストと重なります。

| 層 | 確かめること | 例（コラボレーター一覧） |
|---|---|---|
| ヘルパー（関数） | 規則の**全部の場合** | `ssHelpers.test.ts`: 継承か、編集できるか、名前なし、部署か個人か |
| 子の部品 | 渡された値を、**どう表示するか** | `CollaboratorRow.test.tsx`: 「継承」の文字、継承元のパス |
| ページ | **つなぎ**: 正しい入力を子に渡しているか。操作で、正しい処理を呼ぶか。ページ自身の責任（取得のタイミング、取得中・失敗の判定） | `SS.test.tsx`: 取得と状態、**通しの代表 1 本**、並び順 |

- ページには、「API の戻り値 → ヘルパー → 子に届く」を確かめる、**通しの代表 1 本**を置きます。規則の全部の場合は、置きません。
- 1 つの規則（たとえば「継承か」）が、ヘルパーのテストで確かめられているなら、ページのテストで、同じ入力を、もう 1 度、画面経由で確かめません。
- **例外**: 通る道の途中で、データを加工したり、ほかの状態を書き換えたりする場合です（`SS` なら、保留した変更の重ね合わせ）。そのときは、加工した結果を、ページ側でも確かめます。加工が絡まない規則は、ヘルパーに任せます。
- 仕様書の項目表（ID と、確かめるテストの対応）には、**持ち主のテスト**を書きます。同じ ID を、別の層で確かめるときは、その層が確かめる**別の側面**を、テストの名前に書き分けます。

**ページのテストを書く前に、確かめること**

1. 子や、ヘルパーのテストが、すでにあるか。あれば、その規則は、そこが持っている。
2. ページ自身の責任は、何か（取得、状態の判定、並べ替え、操作のつなぎ）。それだけを、書く。

> **最低限これだけ**: 同じ規則を、2 か所のテストで確かめない。規則を実装している関数・部品が、持ち主。ページは、つなぎと、自分の責任だけを確かめる。迷ったら、**対象のファイルの隣**に書く。あとで移せます。

### 6.4 テストの並べ方と名前

| 何を | どう付けるか |
|---|---|
| `describe`（見出し） | **仕様書の節（機能）の名前と同じ**にする。例: 仕様書が「7.8 パスバー」なら `describe("パスバー", …)` |
| `it`（テスト名） | `[ID] 〜のとき、〜になる`。先頭の ID は、**仕様の 1 行の ID**（例: `[PB-02] 経路が 3 階層以上のとき、中間も表示する`） |

次のものは使いません。

| 避けるもの | 理由 |
|---|---|
| `追加ブランチカバレッジ` のような、経緯の見出し | 何を保証しているか分からない。機能に移す |
| `（line 335 の分岐）` のような、行番号 | 本体が少し変わると、どこを指すか分からなくなる |
| `handleXxx: …` のような、関数名だけの説明 | 画面の動きで書く |

**カバレッジの穴埋めを目的に、テストを足しません。** 未通過の分岐が見つかったら、次の順で考えます。

1. その分岐に対応する、仕様の行があるか探す。あれば、その行の ID を付けたテストとして書く。
2. 仕様に無ければ、**仕様の書き漏れ**です。仕様に 1 行足してから、その ID でテストを書く（テストを消して済ませない）。
3. 使われない分岐で、仕様にも書けないものは、本体に要るのかを疑う。要らなければ、本体の分岐ごと消す。

**テストされている動きは、仕様に書かれている。** 書かれていなければ、テストではなく、仕様書の不備として直します。

> **最低限これだけ**: **見出しを読めば機能が分かり、テスト名の ID を引けば、仕様のどの行かが分かる**こと。

### 6.5 書く順番

1. 仕様の行ごとに、`it.todo("[ID] 〜のとき、〜になる")` を書き出す（中身が無くても実行でき、一覧に出ます）。
2. **壊れたら困る順**に並べる: 権限 > データの更新・削除 > 表示。
3. 上から中身を書く。期待値は、**仕様から**書く（実行結果のコピーで決めない）。

---

## 7. 1 ファイルを書き切る

テストの無い部品を渡されたつもりで、最後まで通します。
題材は、`src/components/common/Impersonation/Impersonation.tsx` の `ImpersonationBanner`（擬似ログイン中に出る帯）です。

### 7.1 読んで、項目を出す

```tsx
const impersonation = useSelector(userSelector.impersonationSelector());
const loginUser = useSelector(userSelector.loginUserSelector());
const { stop } = useImpersonation();

if (!impersonation) return null;
// …「擬似ログイン中: {loginUser.user_cd}（{loginUser.disp_name}）として表示 / 本人: {original.user_cd}」
<Button size="sm" variant="outline" onClick={stop}>解除</Button>
```

仕様（`docs/design-impersonation.md`）と、`if`、画面の `{値}`、`onClick` から、3 項目になります。
（この例の仕様書には ID が無いので、テスト名に ID は付けていません。ID のある仕様では、6.4 のとおり、名前の先頭に付けます。）

- 擬似ログインしていないときは、何も表示しない
- 擬似ログイン中は、誰として表示しているかと、本人を出す
- 「解除」を押すと、本人に戻り、帯が消える

### 7.2 偽物と準備を決める

対象の **`import` と、呼んでいる hook** を 1 つずつ見ます。hook は**中身も開きます**。

| 見つけたもの | 判断 |
|---|---|
| `useSelector` が 2 つ | ストアが要る → `setupWithStore`。`impersonation` と `loginUserInfo` を用意する |
| `useImpersonation` の中の `useNavigate`、`useLocation` | router は共通の偽物。何もしない |
| 同じく `dispatch(userActions.stopImpersonation())` | 通信しない reducer。**本物のまま**、ストアの変化を確かめる |
| `Button` | 本物のまま |
| `UserRoundCog`（アイコン） | 共通の偽物に無い名前（7.4） |

準備する値の形は、その値を読む selector と reducer を `userSlice.ts` で見て決めます。

### 7.3 書く

同じフォルダの `Impersonation.test.tsx` に書きます。

```tsx
import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { setupWithStore } from "@test-utils";

import type { UserInfo } from "@/api";
import { ImpersonationBanner } from "@/components/common/Impersonation/Impersonation";
import { userSliceReducer } from "@/redux/slices/userSlice";

jest.mock("lucide-react", () => ({ UserRoundCog: () => null }));

const admin: UserInfo = {
  user: { user_cd: "admin1", perm_cd: "admin" },
  user_cd: "admin1",
  disp_name: "管理者",
};
const target: UserInfo = { user_cd: "u002", disp_name: "鈴木" };

const renderBanner = ({ impersonating }: { impersonating: boolean }) =>
  setupWithStore(<ImpersonationBanner />, {
    reducers: { user: userSliceReducer },
    preloadedState: {
      user: {
        ...userSliceReducer(undefined, { type: "@@INIT" }),   // 初期状態を土台にする
        loginUserCd: impersonating ? "u002" : "admin1",
        loginUserInfo: impersonating ? target : admin,
        impersonation: impersonating
          ? { originalUserCd: "admin1", originalUserInfo: admin }
          : undefined,
      },
    },
  });

describe("ImpersonationBanner", () => {
  it("擬似ログインしていないときは、何も表示しない", () => {
    renderBanner({ impersonating: false });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("擬似ログイン中は、誰として表示しているかと、本人を出す", () => {
    renderBanner({ impersonating: true });
    expect(screen.getByRole("status")).toHaveTextContent("擬似ログイン中: u002（鈴木）");
    expect(screen.getByRole("status")).toHaveTextContent("本人: admin1");
  });

  it("解除を押すと、本人に戻り、帯が消える", async () => {
    const { user, store } = renderBanner({ impersonating: true });
    await user.click(screen.getByRole("button", { name: "解除" }));
    expect(store.getState().user.loginUserCd).toBe("admin1");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
```

### 7.4 失敗を直す

`jest.mock("lucide-react", …)` の行が無いと、次のエラーになります。

```
Element type is invalid: expected a string … but got: undefined.
Check the render method of `ImpersonationBanner`.
```

「`ImpersonationBanner` が使っている何かの部品が `undefined`」という意味です。`import` している部品を順に疑うと、偽物の lucide に `UserRoundCog` が無いと分かります。
いくつものテストで使うアイコンなら、`test/mocks/lucideReactMock.tsx` に足すほうが向いています。

### 7.5 壊して確かめる

**成功しただけでは、テストが正しいとは言えません。** 何も確かめていないテストも成功します。

1. テストが成功することを確かめる。
2. **本体をわざと壊す。**
3. 該当するテストが**失敗する**ことを確かめる。
4. 本体を元に戻し、`git diff` で戻ったことを確かめる。

| 壊し方 | 失敗するはずのテスト |
|---|---|
| `onClick={stop}` → `onClick={() => {}}` | 「解除を押すと…」（`Expected: "admin1"` / `Received: "u002"`） |
| `return null` → `return <div role="status" />` | 「何も表示しない」 |

次のようなテストは、`onClick` を壊しても**成功します**。操作しただけで、確かめていないためです。

```tsx
it("解除ボタンを押せる", async () => {
  const { user } = renderBanner({ impersonating: true });
  await user.click(screen.getByRole("button", { name: "解除" }));
  // expect が無い
});
```

壊しても成功したら、`expect` が足りないか、見ている場所が違います。

> **最低限これだけ**: 書き終えたら、**いちばん大事な項目で 1 回壊す**。
> すべての行を壊すと、キリがありません。権限と、データの更新・削除に関わる項目は、必ず壊して確かめます。

---

# 第 4 部 引いて使う

## 8. 困ったとき

### 8.1 調べ方

| 知りたいこと | 方法 |
|---|---|
| 画面に何が出ているか | 失敗する行の直前に `screen.debug()` |
| `getByRole` に何を指定するか | `logRoles(container)`（`container` は `setup` の戻り値、`logRoles` は `@testing-library/react` から） |
| ストアの中身 | `console.log(store.getState().user)` |
| 何が dispatch されたか | `console.log(dispatchSpy.mock.calls)` |
| 1 件だけ動かす | `it.only(…)` または `-t "テスト名"` |
| 出力が途中で切れる | `DEBUG_PRINT_LIMIT=30000 yarn jest ファイル名` |

調べ終わったら、`console.log`、`screen.debug()`、`it.only` は消します。

### 8.2 症状から引く

ここに無い症状や、原因の絞り込み方は、[troubleshooting.md](./troubleshooting.md) にあります。

| 症状 | 原因と対処 |
|---|---|
| `Element type is invalid … undefined` | 部品が `undefined`。偽物に export が足りない（アイコン、`__mocks__`） |
| `xxx is not a function` | `__mocks__` に、使われている export が足りない |
| `Unable to find element [data-testid=…]` | `jest.mock` の書き忘れか、testid の違い |
| 偽物が効かない | `jest.mock` を書いたか。`__mocks__` の場所と名前が違うと、自動モックになる |
| 本物の通信が走る | `jest.mock` の書き忘れ |
| `... not wrapped in act(...)` | 非同期の更新を待っていない（5 章） |
| `<div> cannot be a child of <select>` | 偽物が `<select>` の中に要素を出している。`() => null` にする |
| `Maximum call stack size exceeded` | `__mocks__` が自分自身を読んでいる。`jest.requireActual` を使う |
| `does not provide an export named 'XxxProps'` | 型を `import type` にする |
| 単独では成功し、まとめると失敗する | 前のテストの設定が残っている（4.7、troubleshooting 第 5 章） |
| 無いことを確かめたいのに失敗する | `getBy` ではなく `queryBy` |

テストは型を検査せずに実行されます（`diagnostics: false`）。型が合わないだけでは失敗しないので、テスト内に `as never` などがある箇所もあります。本番のコードでは使いません。

> **最低限これだけ**: エラーの **1 行目**を読み、`screen.debug()` で**実際の画面を見る**。推測で直し続けない。
> スタックトレースの `node_modules` の行は、読み切ろうとするとキリがありません。
> **30 分進まなければ人に聞きます。** 伝えるのは、エラーの 1 行目、対象のファイル、試したことの 3 つです。

---

## 9. 実例集

7 章のほかに、よく出る形をまとめます。**似たコードを書くときに、該当するものだけ読んでください。**

| # | 形 | 学べること |
|---|---|---|
| 9.1 | 押せないボタン | 「呼ばれないはずのとき」も項目になる |
| 9.2 | 文字の組み立て | 境目の件数と、テストで不具合を見つける例 |
| 9.3 | 出し分け | `&&` は片方だけ満たす場合 |
| 9.4 | 確認してから実行 | 取り消した場合 |
| 9.5 | 連打 | 終わらない処理の作り方 |
| 9.6 | 入力チェック | 画面なしで、ルールを 1 つずつ |
| 9.7 | 入力ダイアログ | 成功と失敗の違い |
| 9.8 | 非同期と対象の切り替え | 権限に関わる項目 |

### 9.1 押せないボタン（`PathBar`）

```tsx
<Button onClick={onGoBack} disabled={!canGoBack} aria-label="戻る">
```

項目: 押すと呼ばれる／戻れないときは無効／**戻れないときは押しても呼ばれない**。

```tsx
import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { setup } from "@test-utils";
import { PathBar } from "@/components/ss/PathBar";

jest.mock("@/components/ui/tooltip");

const props = {
  relativePath: "", canGoBack: true, canGoForward: true,
  onGoBack: jest.fn(), onGoForward: jest.fn(), onCopyPath: jest.fn(),
  onOpenBox: jest.fn(), onOpenExplorer: jest.fn(),
};

it("戻れないときは、押しても onGoBack が呼ばれない", async () => {
  const onGoBack = jest.fn();
  const { user } = setup(<PathBar {...props} canGoBack={false} onGoBack={onGoBack} />);

  expect(screen.getByLabelText("戻る")).toBeDisabled();
  await user.click(screen.getByLabelText("戻る"));
  expect(onGoBack).not.toHaveBeenCalled();
});
```

### 9.2 文字の組み立てと、不具合の見つけ方（`PathBar`）

```ts
const pathSegments = relativePath.split("\\").filter(Boolean);
const hasSplitPath = pathSegments.length > 1;                      // 境目は 1 と 2
const middlePathDisplay = pathSegments.length > 2 ? … : "";         // 境目は 2 と 3
```

`> 1` と `> 2` があるので、**0、1、2、3 階層**の 4 件です。期待する表示は `\share\` のあとにパスをつないだものです。

> **この例は、このガイドを書いた時点では失敗します。テストの書き間違いではなく、本体の不具合です。**
> `\share\` の末尾に、もう 1 つ `\` が足されて表示されます。本体が直れば成功するようになります。

```tsx
import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { setup } from "@test-utils";
import { PathBar } from "@/components/ss/PathBar";

jest.mock("@/components/ui/tooltip");

const props = {
  relativePath: "", canGoBack: true, canGoForward: true,
  onGoBack: jest.fn(), onGoForward: jest.fn(), onCopyPath: jest.fn(),
  onOpenBox: jest.fn(), onOpenExplorer: jest.fn(),
};

it("3 階層のパスを、そのまま表示する", () => {
  setup(<PathBar {...props} relativePath={"a\\b\\c"} />);
  expect(screen.getByTitle("\\share\\a\\b\\c").textContent).toBe("\\share\\a\\b\\c");
});
```

実行結果の `\share\\a\b\c` を期待値にコピーすると、**不具合を正しい動きとして固定してしまいます**。

### 9.3 出し分け（`CollaboratorRow`）

```tsx
{isInherited && <CornerDownRight />}
{collaborator.type === "department" ? <Building2 /> : <User />}
{!canRemove ? <EyeOff /> : <ConfirmButton disabled={isBusy} … />}
{canRemove ? <Select disabled={isBusy} … /> : <Badge>{ロール名}</Badge>}
{isInherited && sourcePath && <TooltipText>{sourcePath}</TooltipText>}
```

| 項目 | もとの条件 |
|---|---|
| 削除できないとき、削除ボタンと選択欄が無く、ロール名が出る | `canRemove` が偽 |
| 削除できるとき、削除ボタンと選択欄がある | `canRemove` が真 |
| 処理中は、削除ボタンと選択欄が無効 | `disabled={isBusy}` |
| 継承でパスがあれば表示する | 両方が真 |
| 継承でなければ、パスがあっても表示しない | 片方だけ真 |
| 継承でも、パスが無ければ表示しない | 片方だけ真 |
| 部署と個人で、アイコンが違う | `? :` |

手本は `src/components/ss/CollaboratorRow.test.tsx` です。

### 9.4 確認してから実行（`CollaboratorRow`）

```tsx
if (nextRole === collaborator.role) return;       // 同じなら何もしない
open();                                           // 違えば確認ダイアログ
…
if (!nextOpen) setPendingRole(collaborator.role);  // 閉じたら元に戻す
```

項目: 同じロールではダイアログが出ない／違えば出る／**取り消すと元に戻り、更新しない**／OK なら新しいロールで更新する。

```tsx
import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { setup } from "@test-utils";
import { CollaboratorRow } from "@/components/ss/CollaboratorRow";

jest.mock("@/components/ui/select");
jest.mock("@/components/ui/tooltip");
jest.mock("@/components/ui/dialog");

const item = {
  collaborator: {
    id: "c1", type: "user" as const, name: "Alice", role: "viewer" as const,
    canEdit: true, sourceFolderId: "f1",
  },
  isInherited: false,
  canRemove: true,
};

it("キャンセルすると元のロールに戻り、更新しない", async () => {
  const onUpdateRole = jest.fn();
  const { user } = setup(
    <CollaboratorRow item={item} isBusy={false} onUpdateRole={onUpdateRole} onRemove={jest.fn()} />,
  );

  await user.selectOptions(screen.getByTestId("select"), "editor");
  await user.click(screen.getByRole("button", { name: "キャンセル" }));

  expect(screen.getByTestId("select")).toHaveValue("viewer");
  expect(onUpdateRole).not.toHaveBeenCalled();
});
```

「対象が変わったら？」を当てると: この部品はロールを `useState` に写しているため、`item` のロールだけ差し替えても選択欄は古いままです。実際の画面では、親の `CollaborationPanel` がロール入りの `key` で行を作り直すので問題になりません。**親の `key` にロールが入っていること**が、守るべき項目になります。

### 9.5 連打（`ConfirmDialog`）

```tsx
const handleOk = async () => {
  await onHandle?.();        // 時間がかかる
  onOpenChange?.(false);     // 終わってから閉じる
};
```

項目: 成功すると閉じる／失敗すると閉じない／**処理中にもう一度押すと？**

3 つ目は、このガイドを書いた時点では **2 回実行されます**（二重送信を防ぐ処理がありません）。次は現状の動きを書いたものです。直すと決めたら、期待値を `1` にしてから本体を直します。

```tsx
import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { setup } from "@test-utils";
import { ConfirmDialog } from "@/components/common/Confirm/ConfirmDialog";

jest.mock("@/components/ui/dialog");

it("処理中に OK を 2 回押すと、2 回実行される（現状の動き）", async () => {
  const onHandle = jest.fn(() => new Promise<void>(() => {}));   // 終わらない処理
  const { user } = setup(<ConfirmDialog open onOpenChange={jest.fn()} onHandle={onHandle} />);

  await user.click(screen.getByRole("button", { name: "OK" }));
  await user.click(screen.getByRole("button", { name: "OK" }));

  expect(onHandle).toHaveBeenCalledTimes(2);
});
```

**終わらない Promise** は、処理中の状態を調べる定番の方法です。

### 9.6 入力チェック（`userEditSchema`）

画面を描画せず、スキーマだけで確かめます。**ルール 1 つにつき、はじかれる値を 1 つ**と、通る値を用意します。上限は「ちょうど」と「1 つ超え」の 2 件です。

| ルール | 入力 | 期待 |
|---|---|---|
| `min(1)` | `""` | 必須のエラー |
| `trim()` | `"   "` | 必須のエラー |
| 1 バイト文字だけ | `"あいう"` | 1 バイト文字のエラー |
| 記号だけは不可 | `"---"` | 記号だけのエラー |

```ts
import { userIdSchema, userUpdateSchema } from "@/pages/userEditSchema";

const message = (value: string) => userIdSchema.safeParse(value).error?.issues[0].message;

it("空白だけは、必須エラーになる", () => {
  expect(message("   ")).toBe("ユーザーIDは必須です");
});

it("表示名は 100 文字まで", () => {
  const dispName = userUpdateSchema.shape.dispName;
  expect(dispName.safeParse("あ".repeat(100)).success).toBe(true);
  expect(dispName.safeParse("あ".repeat(101)).success).toBe(false);
});
```

### 9.7 入力ダイアログ（`ImpersonationDialog`）

```tsx
<Button type="submit" disabled={busy || !userCd.trim()}>
…
const ok = await startByCd(userCd);
if (ok) { setUserCd(""); onOpenChange(false); }
```

項目: 空欄や空白だけでは押せない／成功すると閉じる／**失敗すると閉じず、入力が残る**。

```tsx
import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { setupWithStore } from "@test-utils";
import { ImpersonationDialog } from "@/components/common/Impersonation/Impersonation";
import { userSliceReducer } from "@/redux/slices/userSlice";

jest.mock("@/components/ui/dialog");
jest.mock("@/components/ui/sonner");

const open = () => {
  const onOpenChange = jest.fn();
  const view = setupWithStore(<ImpersonationDialog open onOpenChange={onOpenChange} />, {
    reducers: { user: userSliceReducer },
    preloadedState: {
      user: {
        ...userSliceReducer(undefined, { type: "@@INIT" }),
        loginUserCd: "admin1",
        loginUserInfo: { user: { user_cd: "admin1", perm_cd: "admin" }, user_cd: "admin1" },
      },
    },
  });
  return { ...view, onOpenChange };
};

it("空白だけでは、開始できない", async () => {
  const { user } = open();
  await user.type(screen.getByLabelText("ユーザーコード"), "   ");
  expect(screen.getByRole("button", { name: "開始" })).toBeDisabled();
});

it("存在しないユーザーなら、閉じずに入力が残る", async () => {
  const { user, onOpenChange } = open();
  const input = screen.getByLabelText("ユーザーコード");

  await user.type(input, "no-such-user");
  await user.click(screen.getByRole("button", { name: "開始" }));

  expect(input).toHaveValue("no-such-user");
  expect(onOpenChange).not.toHaveBeenCalled();
});
```

### 9.8 非同期と対象の切り替え（`useAreaAdminGate`）

SS 画面に入れるかを判定する hook です。

```ts
if (!rootFolderId || !userCd) return;               // そろうまで呼ばない
let cancelled = false;
dispatch(getMyCenterAreas(userCd)).unwrap()
  .then(…)      // 管理者なら "allowed"、違えば "denied"
  .catch(…)     // 失敗は "denied"
return () => { cancelled = true; };                 // 古い返事は捨てる
```

| 項目 | もと |
|---|---|
| 値がそろわなければ、通信せず確認中 | `\|\|` |
| 返事の前は確認中 | 非同期 |
| 管理者なら許可、違えば拒否 | `.then` |
| 一覧にその領域が無ければ拒否 | `.some` |
| 取得に失敗したら拒否 | `.catch` |
| 領域を切り替えた直後は、前の結果を使わない | 対象が変わったら？ |
| 前の領域の返事が後から届いても上書きしない | `cancelled` |

最後の 2 つは**権限の事故に直結する**ので、優先して書きます。手本は `src/hooks/useAreaAdminGate.test.tsx` です。

---

## 付録

### 提出前のチェックリスト

- [ ] 項目の期待値は、仕様から決めた
- [ ] いちばん大事な項目は、本体を壊して失敗することを確かめた（本体は元に戻した）
- [ ] 1 つの `it` は 1 つのことを確かめ、名前で保証の内容が分かる
- [ ] 偽物は、テストの先頭の `jest.mock` で分かる（`react-router` は、直下の `__mocks__` が自動で効く）
- [ ] 使うモックの返す値の既定は、ファイル直下の `beforeEach` で決めてある（記録と `spyOn` は、設定が自動で戻す。4.7）
- [ ] 非同期は `await` で待っている
- [ ] `yarn jest ファイル名` が成功し、`console.error` や警告が出ていない
- [ ] `console.log`、`screen.debug()`、`it.only` を消した
- [ ] thunk を足したなら、`__mocks__` にも足した

### 参考ファイル

| 見たいもの | ファイル |
|---|---|
| 関数のテスト | `src/pages/ssHelpers.test.ts`、`src/pages/userEditSchema.test.ts` |
| スライスのテスト | `src/redux/slices/impersonation.test.ts` |
| props だけの部品 | `src/components/ss/PathBar.test.tsx` |
| 確認ダイアログを含む部品 | `src/components/ss/CollaboratorRow.test.tsx`、`src/components/ss/CollaborationPanel.test.tsx` |
| ストアと router を使うページ | `src/pages/UserEdit.test.tsx`、`src/pages/SS.test.tsx` |
| ストアと router を自分で組む | `src/components/layout/Header.test.tsx` |
| `__mocks__` の書き方 | `src/redux/slices/__mocks__/userSlice.ts`、`src/components/ui/__mocks__/select.tsx` |
| テストの道具 | `test/test-utils/setup.tsx`、`test/test-utils/setupWithStore.tsx` |

### 使っている道具

| 道具 | 役割 |
|---|---|
| Jest | テストの実行（`describe`、`it`、`expect`、`jest.fn`、`jest.mock`） |
| ts-jest | TypeScript のまま Jest を動かす |
| jsdom | 擬似ブラウザ |
| React Testing Library | 描画と、要素の検索（`screen`、`waitFor`） |
| user-event | 人の操作の再現（`user.click`） |

### 既存のテストを読むとき

1. 先頭の `jest.mock` を見る → 何が偽物か分かる。
2. 描画している関数を見る → 対象に必要なストアや URL が分かる。
3. `it` を 1 つずつ「準備 → 操作 → 確認」で読む。
