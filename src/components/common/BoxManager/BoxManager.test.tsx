import { jest } from "@jest/globals";
import type { ReactNode } from "react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { act, render } from "@testing-library/react";

import { BoxApi } from "@/api";
import { userSliceReducer } from "@/redux/slices/userSlice";
import { BoxManager } from "./BoxManager";

// Box のアクセストークンの管理（BoxManager。仕様書 7.10）の検証。
// BoxManager は、画面には何も出さない。Box の API（アカウント ID・アクセストークンの取得）を、
// いつ呼ぶかだけを確かめる。時間は、偽物の時計（jest.useFakeTimers）で進める。

const MINUTE = 60 * 1000;
/** 取得から、この秒数を超えたら、再取得する（49 分） */
const REFRESH_AFTER_SEC = 2940;

type UserOverrides = {
  isLogin?: boolean;
  loginUserCd?: string;
  box?: { boxAccountId?: string; token?: unknown; tokenDt?: number };
};

const renderManager = (overrides: UserOverrides = {}) => {
  const base = userSliceReducer(undefined, { type: "@@INIT" });
  const store = configureStore({
    reducer: { user: userSliceReducer },
    preloadedState: {
      user: {
        ...base,
        ...overrides,
        box: { ...base.box, ...overrides.box },
      } as never,
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  return render(<BoxManager />, { wrapper });
};

const accountIdSpy = () => BoxApi.prototype.getBoxAccountId as unknown as jest.Mock;
const tokenSpy = () => BoxApi.prototype.getContentsPickerToken as unknown as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  jest
    .spyOn(BoxApi.prototype, "getBoxAccountId")
    .mockResolvedValue({ data: "acc1" } as never);
  jest
    .spyOn(BoxApi.prototype, "getContentsPickerToken")
    .mockResolvedValue({ data: { accessToken: "t" } } as never);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("BoxManager: 最初の取得", () => {
  it("[BM-01] ログイン済みで、アカウント ID が未取得なら、ログインユーザーの ID で、アカウント ID を取得する", () => {
    renderManager({ isLogin: true, loginUserCd: "u001" });

    expect(accountIdSpy()).toHaveBeenCalledTimes(1);
    expect(accountIdSpy()).toHaveBeenCalledWith("u001", expect.anything());
    expect(tokenSpy()).not.toHaveBeenCalled();
  });

  it("[BM-01] 未ログインなら、何も取得しない", () => {
    renderManager({ isLogin: false, loginUserCd: "u001" });

    expect(accountIdSpy()).not.toHaveBeenCalled();
    expect(tokenSpy()).not.toHaveBeenCalled();
  });

  it("[BM-01] ログインユーザーの ID が、まだ無いときは、アカウント ID を取得しない", () => {
    renderManager({ isLogin: true, loginUserCd: "" });

    expect(accountIdSpy()).not.toHaveBeenCalled();
  });

  it("[BM-02] アカウント ID があり、トークンが無ければ、そのアカウント ID で、アクセストークンを取得する", () => {
    renderManager({ isLogin: true, loginUserCd: "u001", box: { boxAccountId: "acc1" } });

    expect(tokenSpy()).toHaveBeenCalledTimes(1);
    expect(tokenSpy()).toHaveBeenCalledWith("acc1", expect.anything());
    expect(accountIdSpy()).not.toHaveBeenCalled();
  });

  it("[BM-02] トークンが既にあれば、取得しない", () => {
    renderManager({
      isLogin: true,
      loginUserCd: "u001",
      box: { boxAccountId: "acc1", token: { accessToken: "t" }, tokenDt: Date.now() },
    });

    expect(accountIdSpy()).not.toHaveBeenCalled();
    expect(tokenSpy()).not.toHaveBeenCalled();
  });
});

describe("BoxManager: 5 分ごとの確認", () => {
  const withToken = (ageSec: number) => ({
    isLogin: true,
    loginUserCd: "u001",
    box: {
      boxAccountId: "acc1",
      token: { accessToken: "t" },
      tokenDt: Date.now() - ageSec * 1000,
    },
  });

  it("[BM-03] 5 分たつまでは、確認しない（取得から 49 分を超えていても、すぐには再取得しない）", () => {
    renderManager(withToken(REFRESH_AFTER_SEC + 600));

    act(() => {
      jest.advanceTimersByTime(5 * MINUTE - 1);
    });

    expect(tokenSpy()).not.toHaveBeenCalled();
  });

  it("[BM-03] 5 分たって、取得から 49 分を超えていれば、アクセストークンを再取得する", () => {
    // 5 分後には、取得から 2940 + 60 秒たつ
    renderManager(withToken(REFRESH_AFTER_SEC - 240));

    act(() => {
      jest.advanceTimersByTime(5 * MINUTE);
    });

    expect(tokenSpy()).toHaveBeenCalledTimes(1);
    expect(tokenSpy()).toHaveBeenCalledWith("acc1", expect.anything());
  });

  it("[BM-03] 5 分たっても、取得から 49 分を超えていなければ、再取得しない（ちょうど 49 分は、超えていない）", () => {
    // 5 分後に、取得からちょうど 2940 秒
    renderManager(withToken(REFRESH_AFTER_SEC - 300));

    act(() => {
      jest.advanceTimersByTime(5 * MINUTE);
    });

    expect(tokenSpy()).not.toHaveBeenCalled();
  });

  it("[BM-03] 確認は、5 分ごとに繰り返す（1 回目は 49 分以内、2 回目で超えたら、再取得する）", () => {
    // 5 分後は 2700 秒（以内）、10 分後は 3000 秒（超える）
    renderManager(withToken(REFRESH_AFTER_SEC - 540));

    act(() => {
      jest.advanceTimersByTime(5 * MINUTE);
    });
    expect(tokenSpy()).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(5 * MINUTE);
    });
    expect(tokenSpy()).toHaveBeenCalledTimes(1);
  });
});
