import { jest } from "@jest/globals";
import { UrlPath } from "@/constants/UrlPath";
import { screen } from "@testing-library/react";
import { setup } from "@test-utils";
import { MemoryRouter, useNavigate } from "react-router";
import { UserTabsShell } from "./UserTabsShell";

// useNavigate が返す関数。呼ばれた引数を確かめる
const navigate = jest.fn();
beforeEach(() => {
  navigate.mockClear();
  jest.mocked(useNavigate).mockReturnValue(navigate as never);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any

// 非同期は await user.click（タブ押下）のみ。押下で navigate される引数を検証する。
// クリックで navigate は同期的に呼ばれるため waitFor 不要。考え方は test/README.md「7」を参照。

describe("UserTabsShell", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("編集タブをクリックすると UserManage へナビゲートし、onTabChangeも呼ばれる", async () => {
    const onTabChangeMock = jest.fn();
    const { user } = setup(
      <MemoryRouter>
        <UserTabsShell active="add" onTabChange={onTabChangeMock}>
          <div data-testid="child">child</div>
        </UserTabsShell>
      </MemoryRouter>,
    );

    await user.click(screen.getByText("編集"));

    expect(navigate).toHaveBeenCalledWith(UrlPath.UserManage);
    expect(onTabChangeMock).toHaveBeenCalledWith("setting");
  });

  it("登録タブをクリックすると UserCreate へナビゲートする", async () => {
    const { user } = setup(
      <MemoryRouter>
        <UserTabsShell active="setting">
          <div>child</div>
        </UserTabsShell>
      </MemoryRouter>,
    );

    await user.click(screen.getByText("登録（AD連携）"));
    expect(navigate).toHaveBeenCalledWith(UrlPath.UserCreate);
  });
});
