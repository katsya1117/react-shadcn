import { configureStore } from "@reduxjs/toolkit";

import type { UserInfo } from "@/api";
import {
  startImpersonation,
  userActions,
  userSelector,
  userSliceReducer,
} from "./userSlice";

// 擬似ログイン: システム管理者だけが開始でき、解除で本人に戻る。
// getUser は、ユーザー DB のモックを使う（u001 = 山田 太郎、perm_cd なし = standard）。

const admin: UserInfo = {
  user: { user_cd: "admin1", user_name: "管理者", perm_cd: "admin" },
  user_cd: "admin1",
  disp_name: "管理者",
};
const standard: UserInfo = {
  user: { user_cd: "std1", user_name: "一般", perm_cd: "standard" },
  user_cd: "std1",
  disp_name: "一般",
};

const makeStore = (loginUserInfo: UserInfo) => {
  const init = userSliceReducer(undefined, { type: "@@INIT" });
  return configureStore({
    reducer: { user: userSliceReducer },
    preloadedState: {
      user: {
        ...init,
        isLogin: true,
        loginUserCd: loginUserInfo.user_cd ?? "",
        loginUserInfo,
      },
    },
  });
};

describe("擬似ログイン", () => {
  it("管理者は開始でき、ログインユーザーが入れ替わる", async () => {
    const store = makeStore(admin);
    await store.dispatch(startImpersonation("u001"));

    const state = store.getState();
    expect(state.user.loginUserCd).toBe("u001");
    expect(state.user.loginUserInfo?.disp_name).toBe("山田 太郎");
    expect(state.user.impersonation?.originalUserCd).toBe("admin1");
  });

  it("解除すると、本人に戻る", async () => {
    const store = makeStore(admin);
    await store.dispatch(startImpersonation("u001"));
    store.dispatch(userActions.stopImpersonation());

    const state = store.getState();
    expect(state.user.loginUserCd).toBe("admin1");
    expect(state.user.loginUserInfo).toEqual(admin);
    expect(state.user.impersonation).toBeUndefined();
  });

  it("擬似ログイン中に別ユーザーへ入れ替えても、戻る先は本人のまま", async () => {
    const store = makeStore(admin);
    await store.dispatch(startImpersonation("u001"));
    const result = await store.dispatch(startImpersonation("u002"));

    expect(result.type).toMatch(/fulfilled/);
    expect(store.getState().user.loginUserCd).toBe("u002");
    expect(store.getState().user.impersonation?.originalUserCd).toBe("admin1");
  });

  it("管理者でないときは開始できず、状態は変わらない", async () => {
    const store = makeStore(standard);
    const result = await store.dispatch(startImpersonation("u001"));

    expect(result.type).toMatch(/rejected/);
    expect(store.getState().user.loginUserCd).toBe("std1");
    expect(store.getState().user.impersonation).toBeUndefined();
  });

  it("存在しないユーザーは失敗し、状態は変わらない", async () => {
    const store = makeStore(admin);
    const result = await store.dispatch(startImpersonation("no-such-user"));

    expect(result.type).toMatch(/rejected/);
    expect(store.getState().user.loginUserCd).toBe("admin1");
    expect(store.getState().user.impersonation).toBeUndefined();
  });

  it("canImpersonate: 擬似ログイン中も、本人で判定する", async () => {
    const store = makeStore(admin);
    const selector = userSelector.canImpersonateSelector();
    expect(selector(store.getState() as never)).toBe(true);

    await store.dispatch(startImpersonation("u001"));
    expect(selector(store.getState() as never)).toBe(true);
  });
});
