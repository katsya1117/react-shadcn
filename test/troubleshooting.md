# テストが落ちたときの手順書

テストが失敗したら、この順に進めてください。書き方そのものは [README.md](./README.md) にあります。
ここは「落ちた後に、何をするか」だけを書いた手順書です。

---

## 0. 最初の 3 分（どの失敗でも同じ）

### 手順 1. 落ちたテストを 1 本だけ流す

```bash
yarn jest src/pages/SS.test.tsx -t "EN-01"
```

- `-t` の後ろは、テスト名の一部です。`[EN-01]` のような ID が付いていれば、ID だけで絞れます。
- 出力が多くて読めないときは、必ず 1 本に絞ります。

### 手順 2. 出力から、3 つを読む

```
● 画面に入る（入口の判定） › [EN-01] …        ← ① どのテストか

  expect(received).toBe(expected)

  Expected: "\share\a\b"                        ← ② 期待（テストに書いてある値）
  Received: "\share\\a\b"                       ← ③ 実際（コードが返した値）

  > 52 |     expect(wrapper.textContent).toBe(…  ← 落ちた行（> が付く）
```

- ②と③の**差**を、声に出して言ってみます。「`\` が 1 本多い」のように。
- 差が分かれば、原因が分かることもあります。分からなければ手順 3 へ。

### 手順 3. エラーの種類で、下の表から引く

| 出力の特徴 | 行き先 |
|---|---|
| `Expected` と `Received` が出ている | 第 1 章 |
| `Unable to find …` | 第 2 章 |
| `Found multiple elements` | 第 2.4 |
| `... may be used only in the context of a <Router>` | 第 3.1 |
| `Cannot read properties of undefined` | 第 3.2 |
| `Element type is invalid` | 第 3.3 |
| `Maximum call stack size exceeded` | 第 3.4 |
| `is not a function` | 第 3.5 |
| `Cannot find module` | 第 3.6 |
| `TextEncoder is not defined` | 第 3.7 |
| `not wrapped in act(...)` | 第 4.1 |
| `Exceeded timeout` / `Timed out in waitFor` | 第 4.2 |
| 1 本だと通る。まとめると落ちる | 第 5 章 |
| モックが何を返すか分からない | 第 5.4 |
| 通るけれど、怪しい | 第 6 章 |

---

## 1. 値が違う（`Expected` と `Received`）

### 1.1 まず、何が「実際」になったかを見る

落ちる行の**直前**に、見たい値を出します。

```ts
console.log(JSON.stringify(wrapper.textContent));   // 文字列の中身（空白や \ も見える）
console.log(store.getState().ss);                   // Redux の中身
console.log(mockFn.mock.calls);                     // モックが、何で呼ばれたか
```

次に、**期待が正しいか**を考えます。

| 状況 | 直す場所 |
|---|---|
| 期待（テストの値）が、仕様どおり。実際が違う | **コード**にバグ。コードを直す |
| 実際が、仕様どおり。期待が古い | **テスト**を直す（仕様書も合わせる） |
| どちらが正しいか分からない | 仕様書（`docs/`）を見る。それでも分からなければ、人に聞く |

テストを通すためだけに、期待を実際に合わせるのはやめます。バグを隠すことになります。

### 1.2 回数が違う（`Expected number of calls: 1`、`Received number of calls: 3`）

| 疑うこと | 確かめ方 |
|---|---|
| 前のテストの呼び出しが残っている | `console.log(mockFn.mock.calls.length)` を、テストの先頭で出す。0 でなければ残っている。第 5.1 へ |
| 描画のたびに呼ばれている | `mock.calls` の中身（引数）を見る。同じ引数が並んでいれば、再描画で呼ばれている。回数でなく `toHaveBeenLastCalledWith` で見る |
| 1 回のはずが 0 回 | 呼ばれていない。そのテストの条件が、呼ぶ条件を満たしているか（ボタンが無効、権限が無い、など）を `screen.debug()` で見る |

### 1.3 引数が違う（`toHaveBeenCalledWith`）

出力に `Received` が出るので、**1 文字ずつ**見比べます。よくある原因は次のとおりです。

- オブジェクトの、余計なキー、足りないキー
- `undefined` と、キー自体が無いこと
- 文字列の前後の空白
- ID の型違い(`1` と `"1"`)

一部だけ確かめたいときは、`expect.objectContaining({ … })` を使います。

---

## 2. 要素が見つからない（`Unable to find …`）

### 2.1 まず、画面に何が出ているかを見る

```ts
screen.debug();
```

落ちる行の**直前**に置きます。出力された DOM を見て、次のどれかを決めます。

| 画面の状態 | 原因 | 次にすること |
|---|---|---|
| 何も出ていない（空） | 描画で例外が出た、または非同期でまだ出ていない | 第 2.2 |
| 別の画面が出ている | リダイレクトや条件分岐で、別の場所に行っている | 第 2.3 |
| 要素は出ている。でも見つからない | 探し方（role、文字、`testid`）が違う | 第 2.5 |

### 2.2 空のとき

1. **非同期かどうか**を考えます。通信や `useEffect` のあとに出る要素は、`findBy…` か `await waitFor(...)` で待ちます(第 4.2)。
2. テストの先頭で、コンポーネントが例外を出していないかを見ます。エラーは、出力の上のほうに出ます。
3. `ui` に渡したものが正しいかを見ます。`setupWithStore` に、必要なスライスの `reducers` を渡し忘れていないかを見ます(第 3.2)。
4. **渡した状態(`preloadedState`、`makeStore({ ss: … })`)の値が、消えていないか**を見ます。マウントの `useEffect` が取得して、上書きしている可能性があります。`await` 1 つで、上書きされます。API の戻り値で、値を決めます(README 5.5)。

### 2.3 別の画面が出ているとき

- URL に応じて出る画面が変わるコンポーネントは、**開いている URL**を確かめます。
- `jest.mocked(useParams).mockReturnValue(...)` を使っているなら、渡した値を見ます。`url` と両方渡すと、`mockReturnValue` が勝ちます。
- 本物の `Navigate` は、`useNavigate` が返す関数を呼びません。リダイレクトは、飛び先の画面が出たかで確かめます。

### 2.4 `Found multiple elements`

同じ文字や role の要素が、複数あります。

```ts
screen.getAllByRole("button");   // 全部取って、中身を見る
```

- 1 つに絞れる探し方に変えます。`getByRole("button", { name: "削除" })` のように、`name` を付けます。
- 範囲を絞るなら、`within(screen.getByTestId("panel")).getByText(...)` を使います。

### 2.5 要素はあるのに見つからない

| 探し方 | 見つからない原因 |
|---|---|
| `getByText("追加")` | 文字が、複数の要素に分かれている。または前後の空白が違う。`{ exact: false }` や正規表現で試す |
| `getByRole("button", { name: "追加" })` | アイコンだけのボタンは、`aria-label` が無いと名前が無い。`logRoles(container)` で、role と名前を一覧する |
| `getByTestId("x")` | `testid` の綴り違い。偽物のコンポーネントは、本物と `testid` が違う場合がある |
| `getByLabelText("名前")` | `<label>` と入力欄が、`htmlFor` と `id` で結ばれていない |

「出ていないこと」を確かめたいときは、`getBy` でなく `queryBy` を使います(`getBy` は無いと例外になります)。

---

## 3. エラーメッセージ別の対処

### 3.1 `useXxx() may be used only in the context of a <Router>`

**意味**: `Router` の外で、本物の `useLocation`、`NavLink`、`Navigate` などを使いました。

**対処**: `router` オプションで、`MemoryRouter` で包みます。

```ts
setupWithStore(<Comp />, { reducers, router: true });
// 開く URL を決めるなら
setupWithStore(<Comp />, { reducers, router: { initialEntries: ["/manage/User"] } });
```

`useNavigate` と `useParams` は偽物なので、`Router` が無くても動きます。

### 3.2 `Cannot read properties of undefined`

出力の、`at` の行を見て、**自分のコード**(`src/`)の行を探します。

| よくある原因 | 確かめ方 |
|---|---|
| 必要なスライスを、`reducers` に渡していない | `console.log(store.getState())`。キーが足りない |
| `preloadedState` が足りない | 渡した値の、入れ子の途中が無い |
| 偽物が、本物と違う形の値を返している | `mockResolvedValue({ data: [] })` の形が、コードの期待と合っているか |
| 非同期の値が、まだ入っていない | 第 4.2 |

### 3.3 `Element type is invalid: expected a string … but got: undefined`

**意味**: 使っている部品のどれかが、`undefined` です。

**調べ方**:
1. エラーに出ている、コンポーネント名を見ます(`Check the render method of …`)。
2. そのコンポーネントが `import` している部品を、順に疑います。
3. 多くは、**偽物に `export` が足りない**ことが原因です。特にアイコンは、`test/mocks/lucideReactMock.tsx` に足します。

### 3.4 `Maximum call stack size exceeded`

**意味**: 関数が、自分自身を呼び続けています。

| 原因 | 見つけ方 |
|---|---|
| `__mocks__` のファイルが、自分自身を `import` している | `jest.requireActual` で、本物を取っているか |
| ヘルパー関数が、自分を呼んでいる | 一括置換で、中の呼び出しまで書き換えていないか |
| 偽物が、本物を呼び、本物が偽物を呼ぶ | モックの対象が、循環していないか |

### 3.5 `xxx is not a function`

`__mocks__` や `jest.mock` の偽物に、**使われている関数が足りません**。コードが呼んでいる名前を、偽物に足します。

### 3.6 `Cannot find module '@mocks/…'`、`Cannot find module '@/…'`

パスのエイリアスが、解決できていません。次の 2 か所を見ます。

- `jest.config.ts` の `moduleNameMapper`
- `tsconfig.test.json` の `paths`

### 3.7 `TextEncoder is not defined`

`test/jest.setup.ts` の、補完より先に、本物の `react-router` が読み込まれています。`jest.setup.ts` では、`react-router` に触るものを、`import` で読まず、`beforeEach` の中で `await import(...)` します。

---

## 4. 非同期のトラブル

### 4.1 `not wrapped in act(...)` の警告

| 原因 | 直し方 |
|---|---|
| `await user.click(...)` の `await` を忘れた | `await` を付ける |
| 非同期の更新を、待たずにテストが終わった | `await waitFor(() => expect(...))` で、結果を待つ |

### 4.2 `Exceeded timeout` / `Timed out in waitFor`

**意味**: 待っていた条件が、いつまでも満たされませんでした。

1. `waitFor` の直前に、`screen.debug()` を置きます。**何が足りなくて待ち続けたか**が、画面で分かります。
2. 待っている条件の、**逆**を考えます。
   - 「出る」を待っているなら、そもそも出ない条件になっていないか
   - 呼ばれるのを待っているなら、呼ぶ操作ができているか(ボタンが無効ではないか)
3. 非同期の API を偽物にしているなら、`mockResolvedValue` が、そのテストの**前**に設定されているかを見ます。

「呼ばれて**いない**こと」は、`waitFor` では確かめられません。待つ前に通ってしまいます。先に、起きるはずの別の変化を待ちます。

---

## 5. 1 本だと通る。まとめると落ちる

**原因はほぼ、前のテストの影響です。**

### 5.1 自動で戻るものと、戻らないもの

`jest.config.ts` に `clearMocks: true` と `restoreMocks: true` が入っていて、各テストの前に、**呼び出しの記録は消え、`spyOn` は本物に戻ります**。ただし、`mockReturnValue` で決めた値と、使い切らなかった `…Once` は、**残ります**。

戻らないものは、`beforeEach` で、既定を入れ直します(README 4.7)。使い切らなかった `…Once` は、`mockReset()` で消します。`react-router` の 5 つのフック(`useNavigate`、`useParams` など)は、各テストの前に、自動で戻ります。

### 5.2 見つけ方(二分探索)

1. 落ちたテストを、`it.only` にして、通るか見ます。通るなら、前のテストが原因です。
2. 同じ `describe` の、前のテストを、半分ずつ `it.skip` にします。
3. 通る組み合わせが見つかったら、**どのテストが、何を残したか**を見ます。残るものは、次のどれかです。
   - `mockReturnValue` で決めた値、使い切らなかった `…Once`
   - `localStorage`、`document` に足した要素

### 5.3 対処

| 残るもの | 戻し方 |
|---|---|
| `jest.fn()` の記録、`jest.spyOn` | 自動で戻る(`jest.config.ts` の `clearMocks`、`restoreMocks`)。戻らないなら、設定が効いているかを見る |
| `mockReturnValue` で決めた値 | `beforeEach` で、既定を入れ直す |
| 使い切らなかった `…Once` | `mockReset()` |
| `localStorage` | `afterEach` で `localStorage.clear()` |
| `window` に足したもの | `afterEach` で `delete` する |

### 5.4 いまのモックが、何を返すか調べる

「どの設定が効いていて、何を返すのか」が分からないときの調べ方です。

**調べる道具**

| 知りたいこと | 書き方 | 出るもの |
|---|---|---|
| 何を返すように設定されているか(呼ばずに) | `console.log(f.getMockImplementation()?.(引数))` | `mockReturnValue("A")` なら `A`。何も設定していなければ `undefined`。呼び出しの記録は、増えません |
| 実際に、何回、何で呼ばれて、何を返したか | `console.log(f.mock.calls, f.mock.results)` | `calls = [[1],[2]]`、`results = [{ type: "return", value: "ONCE" }, …]` |
| そもそも、偽物になっているか | `jest.isMockFunction(x)` | `true` / `false`。`spyOn` が本物に戻されていると `false` |
| 失敗メッセージで、どのモックか分かるように | `jest.fn().mockName("useFolderNavigation")` | 失敗したときに、名前で表示される |

**どこで決まった値かを、突き止める**

設定は、次の順に動き、**後のものが、前のものを上書き**します。

```
jest.setup.ts の beforeEach → ファイル直下の beforeEach → describe の beforeEach → it の中
```

各所に、目印の `console.log` を入れます。`it.only` で 1 本に絞ると、読みやすくなります。

```ts
beforeEach(() => { console.log("① ファイル直下"); /* … */ });
describe("A", () => {
  beforeEach(() => { console.log("② describe A"); /* … */ });
  it("…", () => {
    console.log("③ it の中。いま:", f.getMockImplementation()?.());
  });
});
```

最後に出た目印が、最後に値を決めた場所です。

**何が返ったかを、毎回、見たいとき**(実装を包む)

```ts
const original = f.getMockImplementation();
f.mockImplementation((...args) => {
  const result = original?.(...args);
  console.log("呼ばれた:", args, "→ 返した:", result);
  return result;
});
```

**症状から見る**

| 症状 | 見るもの |
|---|---|
| 思っていない値が返る | `getMockImplementation()?.()` の値。前の `describe` で決めた値が、残っていないか(ファイル直下の `beforeEach` に、既定を置く。README 4.7) |
| 1 回目だけ違う値が返る | `results` の最初の値。使い切らなかった `…Once` が、残っていないか |
| 偽物が効いていない | `jest.isMockFunction(x)`。`false` なら、ファイル直下の `spyOn` が、最初のお掃除で戻された可能性 |
| 呼ばれたはずなのに、記録がない | `calls`。テストの途中で `mockClear` していないか |

調べ終わったら、`console.log` と、包んだ実装は、消します。

---

## 6. 通るけれど、怪しいとき

テストが通っても、**バグを見つけられるテスト**とは限りません。

### 6.1 確かめ方(必ずやる)

1. テスト対象のコードを、**わざと壊します**(条件を逆にする、1 文字足す、など)。
2. テストを流します。
3. **落ちれば、そのテストは、役に立っています。** 通るなら、そのテストは、何も見ていません。
4. コードを、**元に戻します**。

### 6.2 見逃しやすい書き方

| 書き方 | 問題 |
|---|---|
| `expect(text).toContain("a")` | 余計な文字が付いても通る。`toBe` で、全体を見る |
| `await waitFor(() => { … })` の中に `expect` が無い | 何も待たずに通る |
| `expect(fn).not.toHaveBeenCalled()` を、待たずに書く | 待つ前に通る |
| 偽物を、本物と同じ動きにしていない | 偽物の中で、通っているだけ |
| `toBeInTheDocument()` だけで、中身を見ない | 空の要素でも通る |

---

## 7. 人に聞くとき

**30 分進まなければ、聞きます。** 次の 4 つを伝えると、早く済みます。

1. 落ちたテストの名前(ID)
2. エラーの 1 行目と、`Expected` と `Received`
3. 試したこと(「第 5 章をやった。1 本だと通る」など)
4. 流したコマンド

---

## 8. 後片づけ

調べ終わったら、次を消します。

- `console.log`、`screen.debug()`
- `it.only`、`it.skip`
- わざと壊したコードの修正(**元に戻したか**を、`git diff` で確認)
