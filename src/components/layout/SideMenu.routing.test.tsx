import { jest } from "@jest/globals";
import { screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router";
import { configureStore } from "@reduxjs/toolkit";

import { SideMenu } from "./SideMenu";
import { setup } from "@test-utils";
import { uiSliceReducer } from "@/redux/slices/uiSlice";

// URL（initialEntries）を見るテストなので、useLocation は本物にする
beforeEach(() => {
  jest
    .mocked(useLocation)
    .mockImplementation(
      jest.requireActual<typeof import("react-router")>("react-router").useLocation,
    );
});

// react-router は、偽物（useNavigate と useParams だけ。__mocks__/react-router.tsx）以外は本物。NavLink と MemoryRouter も本物。
// 「リンクを押すと、本当に遷移して、選択中の表示が切り替わる」を、本物の MemoryRouter と NavLink で確かめる。

const renderAt = (path: string) => {
  const store = configureStore({ reducer: { ui: uiSliceReducer } });
  return setup(<SideMenu collapsed={false} onHandle={jest.fn()} />, {
    wrapper: ({ children }) => (
      <Provider store={store}>
        <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
      </Provider>
    ),
  });
};

// 本物の NavLink は、選択中のリンクに aria-current="page" を付ける
const currentLink = () =>
  screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page");

describe("SideMenu（本物の react-router）", () => {
  it("今の URL に合うメニューだけが、選択中になる", () => {
    renderAt("/manage/User");

    expect(currentLink()).toHaveLength(1);
    expect(currentLink()[0].getAttribute("href")).toContain("/manage");
  });

  it("別のメニューを押すと、選択中の表示が、押したメニューに移る", async () => {
    const { user } = renderAt("/manage/User");
    const before = currentLink()[0];
    const other = screen
      .getAllByRole("link")
      .find((link) => link !== before)!;

    await user.click(other);

    expect(currentLink()).toHaveLength(1);
    expect(currentLink()[0]).toBe(other);
    expect(before).not.toHaveAttribute("aria-current");
  });
});
