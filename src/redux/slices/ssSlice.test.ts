import type { FolderInfo } from "@/types/ss";
import { initialSliceError } from "@/redux/common/error";

import { configureStore } from "@reduxjs/toolkit";
import { jest } from "@jest/globals";
import { BoxApi } from "@/api";
import {
  ssActions,
  ssSelector,
  ssSliceReducer,
  getFolderCollaborations,
  ensureFolderCollaborations,
  COLLABORATION_STALE_MS,
  isConditionError,
  createCollaborations,
  deleteCollaborations,
  updateCollaborations,
} from "./ssSlice";

describe("ssSlice", () => {
  it("rootFolderId ごとに currentFolder と履歴状態を保持できる", () => {
    const folder: FolderInfo = {
      id: "child-folder",
      name: "child",
      pathCollection: {
        entries: [
          { id: "root-folder", name: "root" },
          { id: "parent-folder", name: "parent" },
        ],
      },
    };

    const next = ssSliceReducer(
      ssSliceReducer(
        undefined,
        ssActions.setCurrentFolder({ rootFolderId: "root-folder", folder }),
      ),
      ssActions.setFolderHistory({
        rootFolderId: "root-folder",
        history: ["root-folder", "parent-folder", "child-folder"],
        index: 2,
      }),
    );

    expect(next.currentFolderByRootId["root-folder"]).toEqual(folder);
    expect(next.folderHistoryByRootId["root-folder"]).toEqual([
      "root-folder",
      "parent-folder",
      "child-folder",
    ]);
    expect(next.historyIndexByRootId["root-folder"]).toBe(2);
  });

  it("selectors で root ごとの復元 state を取得できる", () => {
    const folder: FolderInfo = {
      id: "root-folder",
      name: "root",
      pathCollection: { entries: [] },
    };
    const sliceState = ssSliceReducer(
      ssSliceReducer(
        undefined,
        ssActions.setCurrentFolder({ rootFolderId: "root-folder", folder }),
      ),
      ssActions.setFolderHistory({
        rootFolderId: "root-folder",
        history: ["root-folder"],
        index: 0,
      }),
    );
    const rootState = { ss: sliceState } as Parameters<
      ReturnType<typeof ssSelector.currentFolderSelector>
    >[0];

    expect(ssSelector.currentFolderSelector("root-folder")(rootState)).toEqual(
      folder,
    );
    expect(ssSelector.folderHistorySelector("root-folder")(rootState)).toEqual([
      "root-folder",
    ]);
    expect(ssSelector.historyIndexSelector("root-folder")(rootState)).toBe(0);
  });
});

describe("ssSlice reducers", () => {
  it("clearCurrentFolder: 指定 root のフォルダ情報を削除する", () => {
    const folder: FolderInfo = {
      id: "f1",
      name: "folder",
      pathCollection: { entries: [] },
    };
    const withFolder = ssSliceReducer(
      undefined,
      ssActions.setCurrentFolder({ rootFolderId: "root", folder }),
    );
    expect(withFolder.currentFolderByRootId["root"]).toEqual(folder);

    const cleared = ssSliceReducer(
      withFolder,
      ssActions.clearCurrentFolder("root"),
    );
    expect(cleared.currentFolderByRootId["root"]).toBeUndefined();
  });

  it("clearFolderHistory: 指定 root の履歴と index を削除する", () => {
    const withHistory = ssSliceReducer(
      undefined,
      ssActions.setFolderHistory({
        rootFolderId: "root",
        history: ["f1", "f2"],
        index: 1,
      }),
    );
    expect(withHistory.folderHistoryByRootId["root"]).toEqual(["f1", "f2"]);

    const cleared = ssSliceReducer(
      withHistory,
      ssActions.clearFolderHistory("root"),
    );
    expect(cleared.folderHistoryByRootId["root"]).toBeUndefined();
    expect(cleared.historyIndexByRootId["root"]).toBeUndefined();
  });
});

describe("getFolderCollaborations extraReducers", () => {
  it("pending: isLoading=true, error リセット, status=loading", () => {
    const action = getFolderCollaborations.pending("req1", { folderId: "folder1" });
    const state = ssSliceReducer(undefined, action);

    expect(state.isLoading).toBe(true);
    expect(state.error).toEqual(initialSliceError);
    expect(state.collaborationStatusByFolderId["folder1"]).toBe("loading");
  });

  it("fulfilled: データ保存, isLoading=false, status=succeeded", () => {
    const data = [{ id: "c1", role: "viewer" as const }] as any[];
    const action = getFolderCollaborations.fulfilled(
      { folderId: "folder1", data },
      "req1",
      { folderId: "folder1" },
    );
    const state = ssSliceReducer(undefined, action);

    expect(state.collaborationsByFolderId["folder1"]).toEqual(data);
    expect(state.isLoading).toBe(false);
    expect(state.collaborationStatusByFolderId["folder1"]).toBe("succeeded");
  });

  it("fulfilled with null payload: エラーをセット, isLoading=false", () => {
    const action = getFolderCollaborations.fulfilled(
      null as any,
      "req1",
      { folderId: "folder1" },
    );
    const state = ssSliceReducer(undefined, action);

    expect(state.isLoading).toBe(false);
    expect(state.error.isError).toBe(true);
    expect(state.error.messages).toBeTruthy();
  });

  it("rejected: エラーをセット, isLoading=false, status=failed", () => {
    const action = getFolderCollaborations.rejected(
      new Error("network error"),
      "req1",
      { folderId: "folder1" },
    );
    const state = ssSliceReducer(undefined, action);

    expect(state.isLoading).toBe(false);
    expect(state.error.isError).toBe(true);
    expect(state.collaborationStatusByFolderId["folder1"]).toBe("failed");
  });
});

describe("createCollaborations / deleteCollaborations / updateCollaborations extraReducers", () => {
  it("createCollaborations pending/fulfilled/rejected で state は変わらない", () => {
    const base = ssSliceReducer(undefined, { type: "@@INIT" });

    const afterPending = ssSliceReducer(
      base,
      createCollaborations.pending("req", { folderId: "f", collaboratorId: "u", collaboratorType: "user", collaboratorName: "U", role: "viewer", can_view_path: true }),
    );
    expect(afterPending).toEqual(base);

    const afterFulfilled = ssSliceReducer(
      base,
      createCollaborations.fulfilled(undefined, "req", { folderId: "f", collaboratorId: "u", collaboratorType: "user", collaboratorName: "U", role: "viewer", can_view_path: true }),
    );
    expect(afterFulfilled).toEqual(base);

    const afterRejected = ssSliceReducer(
      base,
      createCollaborations.rejected(null, "req", { folderId: "f", collaboratorId: "u", collaboratorType: "user", collaboratorName: "U", role: "viewer", can_view_path: true }),
    );
    expect(afterRejected).toEqual(base);
  });

  it("deleteCollaborations pending/fulfilled/rejected で state は変わらない", () => {
    const base = ssSliceReducer(undefined, { type: "@@INIT" });

    const afterPending = ssSliceReducer(
      base,
      deleteCollaborations.pending("req", { collaborationId: "c1" }),
    );
    expect(afterPending).toEqual(base);

    const afterFulfilled = ssSliceReducer(
      base,
      deleteCollaborations.fulfilled(undefined, "req", { collaborationId: "c1" }),
    );
    expect(afterFulfilled).toEqual(base);

    const afterRejected = ssSliceReducer(
      base,
      deleteCollaborations.rejected(null, "req", { collaborationId: "c1" }),
    );
    expect(afterRejected).toEqual(base);
  });

  it("updateCollaborations pending/fulfilled/rejected で state は変わらない", () => {
    const base = ssSliceReducer(undefined, { type: "@@INIT" });
    const param = { collaborationId: "c1", params: { role: "editor" as const } };

    const afterPending = ssSliceReducer(base, updateCollaborations.pending("req", param));
    expect(afterPending).toEqual(base);

    const afterFulfilled = ssSliceReducer(base, updateCollaborations.fulfilled(undefined, "req", param));
    expect(afterFulfilled).toEqual(base);

    const afterRejected = ssSliceReducer(base, updateCollaborations.rejected(null, "req", param));
    expect(afterRejected).toEqual(base);
  });
});

describe("ssSelector デフォルト値", () => {
  const emptyState = { ss: ssSliceReducer(undefined, { type: "@@INIT" }) } as any;

  it("collaborationStatusSelector: 未登録フォルダは 'idle'", () => {
    expect(ssSelector.collaborationStatusSelector("unknown")(emptyState)).toBe("idle");
  });

  it("folderHistorySelector: 未登録フォルダは [rootFolderId]", () => {
    expect(ssSelector.folderHistorySelector("my-root")(emptyState)).toEqual([
      "my-root",
    ]);
  });

  it("historyIndexSelector: 未登録フォルダは 0", () => {
    expect(ssSelector.historyIndexSelector("my-root")(emptyState)).toBe(0);
  });

  it("isLoadingSelector: isLoading を返す", () => {
    const loadingState = {
      ss: ssSliceReducer(undefined, getFolderCollaborations.pending("r", { folderId: "f" })),
    } as any;
    expect(ssSelector.isLoadingSelector()(loadingState)).toBe(true);
    expect(ssSelector.isLoadingSelector()(emptyState)).toBe(false);
  });

  it("collaborationsByFolderIdSelector は、フォルダごとの一覧を返す", () => {
    const data = [{ id: "c1" }] as any[];
    const state = {
      ss: ssSliceReducer(
        undefined,
        getFolderCollaborations.fulfilled({ folderId: "f1", data }, "r", { folderId: "f1" }),
      ),
    } as any;

    expect(ssSelector.collaborationsByFolderIdSelector()(state)).toEqual({ f1: data });
  });
});

describe("変更の応答で、一覧を更新する（変更の後に、一覧を取り直さない）", () => {
  const row = (id: string, role: "editor" | "viewer" = "viewer") =>
    ({
      id,
      role,
      can_view_path: true,
      accessible_by: { id: `u-${id}`, name: `User ${id}`, type: "user" },
      item: { id: "f1", type: "folder", name: "f1" },
    }) as never;

  /** f1 と f2 の一覧を、取得済みにしたストア（c-inherited は、両方の一覧に出る継承の行） */
  const makeStore = () => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f1", data: [row("c1"), row("c-inherited")] },
        "r",
        { folderId: "f1" },
      ),
    );
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f2", data: [row("c-inherited")] },
        "r",
        { folderId: "f2" },
      ),
    );
    return store;
  };
  const rowsOf = (store: ReturnType<typeof makeStore>, folderId: string) =>
    store.getState().ss.collaborationsByFolderId[folderId];

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("追加: 応答の内容が、そのフォルダの一覧に足される", async () => {
    const created = row("c-new", "editor");
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: created } as never);
    const store = makeStore();

    await store.dispatch(createCollaborations({ folderId: "f1", role: "editor" }));

    expect(rowsOf(store, "f1").map((r) => r.id)).toEqual(["c1", "c-inherited", "c-new"]);
    expect(rowsOf(store, "f2").map((r) => r.id)).toEqual(["c-inherited"]);
  });

  it("追加: 一覧が未取得のフォルダには、足さない（一部だけの一覧を、全部のように見せない）", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: row("c-new") } as never);
    const store = makeStore();

    await store.dispatch(createCollaborations({ folderId: "f-unloaded", role: "viewer" }));

    expect(store.getState().ss.collaborationsByFolderId["f-unloaded"]).toBeUndefined();
  });

  it("追加が失敗したら、一覧は変わらない", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockRejectedValue(new Error("fail"));
    const store = makeStore();

    await store.dispatch(createCollaborations({ folderId: "f1", role: "viewer" }));

    expect(rowsOf(store, "f1").map((r) => r.id)).toEqual(["c1", "c-inherited"]);
  });

  it("削除: 継承の行は、保持している全フォルダの一覧から外れる", async () => {
    jest
      .spyOn(BoxApi.prototype, "deleteCollaborations")
      .mockResolvedValue({ data: true });
    const store = makeStore();

    await store.dispatch(deleteCollaborations({ collaborationId: "c-inherited" }));

    expect(rowsOf(store, "f1").map((r) => r.id)).toEqual(["c1"]);
    expect(rowsOf(store, "f2")).toEqual([]);
  });

  it("ロール変更: 応答のロールが、保持している全フォルダの一覧に反映される", async () => {
    jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockResolvedValue({ data: row("c-inherited", "editor") } as never);
    const store = makeStore();

    await store.dispatch(
      updateCollaborations({ collaborationId: "c-inherited", params: { role: "editor" } }),
    );

    expect(rowsOf(store, "f1").find((r) => r.id === "c-inherited")?.role).toBe("editor");
    expect(rowsOf(store, "f2")[0].role).toBe("editor");
    expect(rowsOf(store, "f1").find((r) => r.id === "c1")?.role).toBe("viewer");
  });

  it("ロール変更: 応答が空（null）のときは、送ったロールで書き換える", async () => {
    jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockResolvedValue({ data: null } as never);
    const store = makeStore();

    await store.dispatch(
      updateCollaborations({ collaborationId: "c1", params: { role: "editor" } }),
    );

    expect(rowsOf(store, "f1").find((r) => r.id === "c1")?.role).toBe("editor");
  });

});

describe("取得の見送り（condition）と更新時刻", () => {
  const row = (id: string) =>
    ({
      id,
      role: "viewer",
      can_view_path: true,
      accessible_by: { id: `u-${id}`, name: `User ${id}`, type: "user" },
      item: { id: "f1", type: "folder", name: "f1" },
    }) as never;

  const NOW = new Date("2026-12-04T00:00:00Z").getTime();
  let spy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    spy = jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({ data: [row("remote")] } as never);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const makeStore = () => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f1", data: [row("c1")] },
        "r",
        { folderId: "f1" },
      ),
    );
    return store;
  };

  it("一覧が無ければ、取得する", async () => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    await store.dispatch(getFolderCollaborations({ folderId: "f1" })).unwrap();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("閾値以内は、取得を見送る（ConditionError）", async () => {
    const store = makeStore();
    jest.setSystemTime(NOW + COLLABORATION_STALE_MS - 1);

    const error = await store
      .dispatch(getFolderCollaborations({ folderId: "f1" }))
      .unwrap()
      .catch((e) => e);

    expect(isConditionError(error)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it("閾値を過ぎたら、取得する", async () => {
    const store = makeStore();
    jest.setSystemTime(NOW + COLLABORATION_STALE_MS + 1);

    await store.dispatch(getFolderCollaborations({ folderId: "f1" })).unwrap();

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("取得中は、重複して取得しない", async () => {
    const store = makeStore();
    store.dispatch(
      getFolderCollaborations.pending("r2", { folderId: "f1" }),
    );
    jest.setSystemTime(NOW + COLLABORATION_STALE_MS + 1);

    await store.dispatch(getFolderCollaborations({ folderId: "f1" }));

    expect(spy).not.toHaveBeenCalled();
  });

  it("force なら、閾値以内でも取得する", async () => {
    const store = makeStore();

    await store
      .dispatch(getFolderCollaborations({ folderId: "f1", force: true }))
      .unwrap();

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("変更の応答で更新した一覧も、閾値の間は取り直さない（古い一覧で上書きしない）", async () => {
    const store = makeStore();
    jest.setSystemTime(NOW + COLLABORATION_STALE_MS + 1);
    jest
      .spyOn(BoxApi.prototype, "deleteCollaborations")
      .mockResolvedValue(undefined as never);

    await store.dispatch(deleteCollaborations({ collaborationId: "c1" }));
    const error = await store
      .dispatch(getFolderCollaborations({ folderId: "f1" }))
      .unwrap()
      .catch((e) => e);

    expect(isConditionError(error)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    expect(store.getState().ss.collaborationsByFolderId.f1).toEqual([]);
  });

  it("変更の成功では、一覧が無いフォルダの更新時刻は付けない（最初の取得を妨げない）", async () => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: row("new") } as never);

    await store.dispatch(
      createCollaborations({ folderId: "f9" } as never),
    );

    expect(store.getState().ss.collaborationFetchedAtByFolderId.f9).toBeUndefined();
    await store.dispatch(getFolderCollaborations({ folderId: "f9" })).unwrap();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("ロール変更は、その行を含む一覧の更新時刻だけを更新する", async () => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f1", data: [row("c1")] },
        "r",
        { folderId: "f1" },
      ),
    );
    jest.setSystemTime(NOW + 10_000);
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f2", data: [row("c2")] },
        "r",
        { folderId: "f2" },
      ),
    );
    jest.setSystemTime(NOW + 20_000);
    jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockResolvedValue({ data: null } as never);

    await store.dispatch(
      updateCollaborations({ collaborationId: "c1", params: { role: "editor" } }),
    );

    const at = store.getState().ss.collaborationFetchedAtByFolderId;
    expect(at.f1).toBe(NOW + 20_000);
    expect(at.f2).toBe(NOW + 10_000);
  });

  it("ensureFolderCollaborations: 新鮮なら取得せず、いまの一覧を返す", async () => {
    const store = makeStore();

    const rows = await store.dispatch(ensureFolderCollaborations("f1")).unwrap();

    expect(spy).not.toHaveBeenCalled();
    expect(rows).toEqual([row("c1")]);
  });

  it("ensureFolderCollaborations: 古ければ取得して、取得後の一覧を返す", async () => {
    const store = makeStore();
    jest.setSystemTime(NOW + COLLABORATION_STALE_MS + 1);

    const rows = await store.dispatch(ensureFolderCollaborations("f1")).unwrap();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(rows).toEqual([row("remote")]);
  });

  it("ensureFolderCollaborations: 取得に失敗したら、reject する", async () => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    spy.mockRejectedValue(new Error("network"));

    await expect(
      store.dispatch(ensureFolderCollaborations("f1")).unwrap(),
    ).rejects.toBeDefined();
  });
});
