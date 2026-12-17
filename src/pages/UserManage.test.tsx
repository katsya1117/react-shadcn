import { jest } from "@jest/globals";
import type { UserInfo } from "@/api";
import { toast } from "@/components/ui/sonner";
import { autoCompleteSliceReducer } from "@/redux/slices/autoCompleteSlice";
import { getUserList, userSliceReducer } from "@/redux/slices/userSlice";
import { configureStore } from "@reduxjs/toolkit";
import { screen, waitFor } from "@testing-library/react";
import { createMockPagination, setup, setupWithStore as baseSetupWithStore } from "@test-utils";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import UserManage from "./UserManage";

// URL（initialEntries）を見るテストなので、useLocation は本物にする
beforeEach(() => {
  jest
    .mocked(useLocation)
    .mockImplementation(
      jest.requireActual<typeof import("react-router")>("react-router").useLocation,
    );
});

// このファイルの画面は NavLink / useLocation を使うので、本物の MemoryRouter で包む（最初の URL は true）
const setupWithStore: typeof baseSetupWithStore = (ui, options) =>
  baseSetupWithStore(ui, { router: true, ...options });

const mockedGetUserList = getUserList as unknown as jest.MockedFunction<
  typeof getUserList
>;

const reducers = {
  user: userSliceReducer,
  autoComplete: autoCompleteSliceReducer,
};
const baseUserState = userSliceReducer(undefined, { type: "@@INIT" });
const baseAutoCompleteState = autoCompleteSliceReducer(undefined, {
  type: "@@INIT",
});
const basePreloadedState = {
  user: baseUserState,
  autoComplete: baseAutoCompleteState,
};

// 非同期テストの読み方は test/README.md「7. 非同期テスト」を参照（① 準備 → ② 操作 → ③ 待つ）。
// ここでは getUserList thunk を「アクションを返すだけの jest.fn」に差し替える（実 API は叩かない）。
// → 検索操作で getUserList が「どんな引数で」dispatch されたかを mockedGetUserList で検証できる。
jest.mock("@/redux/slices/userSlice", () => {
  const actual = jest.requireActual("@/redux/slices/userSlice");
  return {
    ...actual,
    userSelector: {
      ...actual.userSelector,
      searchConditionSelector: actual.userSelector.userSearchConditionSelector,
    },
    getUserList: jest.fn((arg: unknown) => ({
      type: "getUserList",
      payload: arg,
    })),
  };
});

jest.mock("@/components/ui/sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

// AutoCompleteMulti / Pagination は共有モックを使う。
jest.mock("@/components/common/AutoComplete/AutoCompleteMulti");
jest.mock("@/components/common/Pagination/Pagination");

const setupUserManageWithRouterState = (routerState: unknown) => {
  const store = configureStore({
    reducer: reducers,
    preloadedState: basePreloadedState,
  });

  return setup(
    <Provider store={store}>
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/manage/User",
            state: routerState,
          },
        ]}
      >
        <UserManage />
      </MemoryRouter>
    </Provider>,
  );
};

describe("UserManage", () => {
  it("初期表示（未検索）のときは、検索結果やメッセージが表示されない", () => {
    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          list: { ...baseUserState.list, searchCondition: undefined, data: undefined },
          adList: {
            ...baseUserState.adList,
            searchCondition: undefined,
            data: undefined,
          },
        },
      },
    });

    // 「該当するユーザー...」も「検索結果」テーブルも出ていないことを確認
    expect(screen.queryByText("検索結果")).not.toBeInTheDocument();
    expect(
      screen.queryByText("該当するユーザーが見つかりませんでした。"),
    ).not.toBeInTheDocument();
  });

  it("削除完了stateがあるときはtoastを表示し、stateをクリアする", async () => {
    const navigate = jest.fn();
    jest.mocked(useNavigate).mockReturnValue(navigate as never);
    setupUserManageWithRouterState({ deletedUserCd: "u123" });

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        "ユーザーu123を削除しました",
      );
    });
    expect(navigate).toHaveBeenCalledWith(".", { replace: true, state: null });
  });

  it("検索ボタンで getUserList を dispatch する", async () => {
    const { user, dispatchSpy } = setupWithStore(<UserManage />, {
      reducers,
      preloadedState: basePreloadedState,
    });
    await user.type(screen.getByLabelText("表示名"), "disp");
    await user.type(screen.getByLabelText("ユーザーID"), "uid");
    await user.type(screen.getByLabelText("メールアドレス"), "mail");

    await user.click(screen.getByText("検索"));

    expect(getUserList).toHaveBeenCalledWith(
      expect.objectContaining({
        user_name: "disp",
        user_account: "uid",
        user_email: "mail",
      }),
    );
    expect(dispatchSpy).toHaveBeenCalled();
  });

  it("検索結果なしのメッセージを表示する", () => {
    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          searchResultDisp: { ...baseUserState.searchResultDisp, settingSearched: true },
          list: { ...baseUserState.list, searchCondition: {}, data: undefined },
          adList: {
            ...baseUserState.adList,
            searchCondition: undefined,
            data: undefined,
          },
        },
      },
    });
    expect(
      screen.getByText("該当するユーザーが見つかりませんでした。"),
    ).toBeInTheDocument();
  });

  it("items が undefined のときは検索結果なしメッセージを表示する", () => {
    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          searchResultDisp: { ...baseUserState.searchResultDisp, settingSearched: true },
          list: {
            ...baseUserState.list,
            searchCondition: {},
            data: { items: undefined as any, pagination: createMockPagination() } as any,
          },
        },
      },
    });
    expect(
      screen.getByText("該当するユーザーが見つかりませんでした。"),
    ).toBeInTheDocument();
  });

  it("検索結果を表示し、一覧にデータが出ることを確認する", () => {
    const mockUser = {
      user_cd: "u001",
      disp_name: "User 1",
      email: "u1@example.com",
    } as unknown as UserInfo;

    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          searchResultDisp: { ...baseUserState.searchResultDisp, settingSearched: true },
          list: {
            ...baseUserState.list,
            searchCondition: {},
            data: {
              items: [mockUser],
              data: [mockUser],
              pagination: createMockPagination(),
            },
          },
          adList: {
            ...baseUserState.adList,
            searchCondition: undefined,
            data: undefined,
          },
        },
      },
    });

    expect(screen.getByText("User 1")).toBeInTheDocument();
    const selectLink = screen.getByRole("link", { name: "選択" });
    expect(selectLink).toBeInTheDocument();
    expect(selectLink).toHaveAttribute(
      "href",
      expect.stringContaining("/manage/User/u001"),
    );
  });

  it("box_user_id があるときはマークを表示する", () => {
    const mockUser = {
      user_cd: "u002",
      disp_name: "User 2",
      email: "u2@example.com",
      box_user_id: "box-1",
    } as unknown as UserInfo;

    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          searchResultDisp: {
            ...baseUserState.searchResultDisp,
            settingSearched: true,
          },
          list: {
            ...baseUserState.list,
            searchCondition: {},
            data: {
              items: [mockUser],
              data: [mockUser],
              pagination: createMockPagination(),
            },
          },
        },
      },
    });

    expect(screen.getByText(/&#x3007;|○/)).toBeInTheDocument();
  });

  it("センター選択の AutoCompleteMulti が payload.auto_complete に反映される", async () => {
    const { user, dispatchSpy } = setupWithStore(<UserManage />, {
      reducers,
      preloadedState: basePreloadedState,
    });

    // ② 操作: center を選択 → 検索ボタン
    const centerSelect = screen.getByTestId(
      "auto-complete-multi",
    ) as HTMLSelectElement;
    await user.selectOptions(centerSelect, "center1");

    await user.click(screen.getByText("検索"));

    // ③ 検証: getUserList が呼ばれた「1回目の第1引数」を取り出して中身を確認する。
    //    mock.calls[呼び出し回数][引数の位置] でモックに渡された実引数を見られる。
    //    （getUserList は jest.fn 化済みで同期に呼ばれるため、ここは waitFor 不要）
    const dispatchedPayload = mockedGetUserList.mock.calls[0][0];
    expect(dispatchedPayload.auto_complete).toEqual([
      { value: "center1", label: "center1" },
    ]);
    expect(dispatchSpy).toHaveBeenCalled();
  });

  it("クリアボタンで入力がリセットされる", async () => {
    const { user } = setupWithStore(<UserManage />, {
      reducers,
      preloadedState: basePreloadedState,
    });

    const nameInput = screen.getByLabelText("表示名") as HTMLInputElement;
    const userIdInput = screen.getByLabelText("ユーザーID") as HTMLInputElement;

    await user.type(nameInput, "test user");
    await user.type(userIdInput, "test-id");

    await user.click(screen.getByText("クリア"));

    expect(nameInput.value).toBe("");
    expect(userIdInput.value).toBe("");
  });

  it("ページネーション操作時に getUserList が dispatch される", async () => {
    const { user } = setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          searchResultDisp: { ...baseUserState.searchResultDisp, settingSearched: true },
          list: {
            ...baseUserState.list,
            searchCondition: { user_name: "taro" },
            data: {
              items: [
                {
                  user: { user_cd: "u001" },
                  user_cd: "u001",
                  disp_name: "User 1",
                } as UserInfo,
              ],
              data: [
                {
                  user: { user_cd: "u001" },
                  user_cd: "u001",
                  disp_name: "User 1",
                } as UserInfo,
              ],
              pagination: createMockPagination({
                total: 100,
                last_page: 10,
                current_page: 1,
              }),
            },
          },
          adList: {
            ...baseUserState.adList,
            searchCondition: undefined,
            data: undefined,
          },
        },
      },
    });

    const paginateButton = screen.getByTestId("pagination-mock");
    await user.click(paginateButton);

    // ページネーションURLは page のみのため、保存済みの検索条件を引き継ぐ
    expect(mockedGetUserList).toHaveBeenCalledWith(
      expect.objectContaining({ page: 2, user_name: "taro" }),
    );
  });

  it("検索済みで戻ってきたときは、保存済みの検索条件で一覧を再取得する", () => {
    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          searchResultDisp: { ...baseUserState.searchResultDisp, settingSearched: true },
          list: { ...baseUserState.list, searchCondition: { user_name: "taro" }, data: undefined },
        },
      },
    });

    expect(getUserList).toHaveBeenCalledWith({ user_name: "taro" });
  });

  it("未検索のときはマウント時に一覧を再取得しない", () => {
    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: basePreloadedState,
    });

    expect(getUserList).not.toHaveBeenCalled();
  });

  // 実API確認後に仕様が変わる可能性あり（UserManage.tsx の TODO を参照）
  it("再取得結果が0件で page > 1 のときは 1 ページ目で取り直す", async () => {
    mockedGetUserList.mockImplementationOnce((() => () =>
      Promise.resolve({
        meta: { requestStatus: "fulfilled" },
        payload: { items: [] },
      })) as any);
    setupWithStore(<UserManage />, {
      reducers,
      preloadedState: {
        ...basePreloadedState,
        user: {
          ...baseUserState,
          searchResultDisp: { ...baseUserState.searchResultDisp, settingSearched: true },
          list: {
            ...baseUserState.list,
            searchCondition: { user_name: "taro", page: 3 },
            data: undefined,
          },
        },
      },
    });

    await waitFor(() => {
      expect(getUserList).toHaveBeenNthCalledWith(2, {
        user_name: "taro",
        page: 1,
      });
    });
  });
});
