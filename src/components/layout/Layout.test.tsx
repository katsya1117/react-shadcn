import { jest } from "@jest/globals";
import { useLocation } from "react-router";
import { screen } from "@testing-library/react";
import { setupWithStore as baseSetupWithStore } from "@test-utils";
import { userSliceReducer } from "@/redux/slices/userSlice";
import { uiSliceReducer, uiActions } from "@/redux/slices/uiSlice";
import { Layout } from "./Layout";

// URL（initialEntries）を見るテストなので、useLocation は本物にする
beforeEach(() => {
  jest
    .mocked(useLocation)
    .mockImplementation(
      jest.requireActual<typeof import("react-router")>("react-router").useLocation,
    );
});

// このファイルの画面は NavLink / useLocation を使うので、本物の MemoryRouter で包む（最初の URL は { initialEntries: ["/manage/User"] }）
const setupWithStore: typeof baseSetupWithStore = (ui, options) =>
  baseSetupWithStore(ui, { router: { initialEntries: ["/manage/User"] }, ...options });

// SideMenu, Header, TabsBar render as real components:
// - SideMenu has data-testid="side-menu" on its root element
// - Header has data-testid="header" on its <header> element
// - TabsBar has data-testid="tabs-bar" on its root div (only when path matches /manage/ or /OA/)

// 非同期は await user.click（操作の反映待ち）のみ。考え方は test/README.md「7. 非同期テスト」を参照。

describe("Layout", () => {
  const baseUserState = userSliceReducer(undefined, { type: "@@INIT" });
  const baseUiState = uiSliceReducer(undefined, { type: "@@INIT" });
  const reducers = { user: userSliceReducer, ui: uiSliceReducer };



  it("デフォルトで SideMenu/Header/TabsBar/children を表示する", () => {
    setupWithStore(
      <Layout>
        <div data-testid="child" />
      </Layout>,
      {
        reducers,
        preloadedState: {
          user: baseUserState,
          ui: baseUiState,
        },
      },
    );

    expect(screen.getByTestId("side-menu")).toBeInTheDocument();
    expect(screen.getByTestId("header")).toBeInTheDocument();
    expect(screen.getByTestId("tabs-bar")).toBeInTheDocument();
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("hideSideMenu=true の場合は SideMenu を表示しない", () => {
    setupWithStore(
      <Layout hideSideMenu>
        <div data-testid="child" />
      </Layout>,
      {
        reducers,
        preloadedState: { user: baseUserState, ui: baseUiState },
      },
    );

    expect(screen.queryByTestId("side-menu")).not.toBeInTheDocument();
    expect(screen.getByTestId("header")).toBeInTheDocument();
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("hideHeader=true の場合は Header を表示しない", () => {
    setupWithStore(
      <Layout hideHeader>
        <div data-testid="child" />
      </Layout>,
      {
        reducers,
        preloadedState: { user: baseUserState, ui: baseUiState },
      },
    );

    expect(screen.queryByTestId("header")).not.toBeInTheDocument();
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("hideTabs=true の場合は TabsBar を表示しない", () => {
    setupWithStore(
      <Layout hideTabs>
        <div data-testid="child" />
      </Layout>,
      {
        reducers,
        preloadedState: { user: baseUserState, ui: baseUiState },
      },
    );

    expect(screen.queryByTestId("tabs-bar")).not.toBeInTheDocument();
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("fluid=true のとき children を表示する", () => {
    setupWithStore(
      <Layout fluid>
        <div data-testid="child" />
      </Layout>,
      {
        reducers,
        preloadedState: { user: baseUserState, ui: baseUiState },
      },
    );

    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("サイドメニューのトグル操作で dispatch される", async () => {
    const { user, dispatchSpy } = setupWithStore(
      <Layout>
        <div data-testid="child" />
      </Layout>,
      {
        reducers,
        preloadedState: {
          user: baseUserState,
          ui: baseUiState,
        },
      },
    );

    await user.click(screen.getByRole("button", { name: "Collapse menu" }));

    expect(dispatchSpy).toHaveBeenCalledWith(uiActions.toggleSideMenu());
  });
});
