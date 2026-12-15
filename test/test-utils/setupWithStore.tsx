import { type ReactElement, type ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import {
  configureStore,
  combineReducers,
  type Reducer,
  type ReducersMapObject,
  type UnknownAction,
} from "@reduxjs/toolkit";
import { jest } from "@jest/globals";

import { setup } from "./setup";

type RouterEntry = string | { pathname: string; search?: string; state?: unknown };

type Options<S> = {
  /** スライス名 → reducer の対応表。テスト対象が読むスライスだけ渡せばよい。 */
  reducers: ReducersMapObject<S, UnknownAction>;
  /** スライスごとの初期状態。渡したスライスだけ上書きできる。 */
  preloadedState?: Partial<S>;
  /**
   * MemoryRouter で包むか。省略すると、包まない（Router が要らないテストが、余計な物を持たないように）。
   * true なら包む。最初の URL を決めたいときは、{ initialEntries: ["/manage/User"] } を渡す。
   * query や state も渡すときは、{ pathname, search, state } で書く。
   */
  router?: boolean | { initialEntries: RouterEntry[] };
};

/**
 * Redux ストアと Router を備えた状態で UI をレンダリングするヘルパー。
 * - 渡した reducers から本物のストアを組み立てる（reducer はモックしない）
 * - router を渡したときだけ、MemoryRouter で包む
 * - dispatch を spy 化し、呼ばれた action を検証できるようにする
 *
 * 戻り値は setup() の結果（user / screen クエリ）に { store, dispatchSpy } を足したもの。
 *
 * @example
 * const { user, dispatchSpy } = setupWithStore(<UserEdit />, {
 *   reducers: { user: userSliceReducer },
 *   preloadedState: { user: { isLogin: true } },
 * });
 */
export const setupWithStore = <S extends Record<string, unknown>>(
  ui: ReactElement,
  { reducers, preloadedState, router }: Options<S>,
) => {
  // combineReducers の戻り値は configureStore が要求する厳密な型と一致しないため、
  // 「preloadedState に Partial<S> を渡せる Reducer<S>」として型を合わせる。
  const rootReducer = combineReducers(reducers) as unknown as Reducer<
    S,
    UnknownAction,
    Partial<S>
  >;

  const store = configureStore({ reducer: rootReducer, preloadedState });
  const dispatchSpy = jest.spyOn(store, "dispatch");

  const initialEntries = typeof router === "object" ? router.initialEntries : undefined;
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      {router ? (
        <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
      ) : (
        children
      )}
    </Provider>
  );

  return { ...setup(ui, { wrapper: Wrapper }), store, dispatchSpy };
};
