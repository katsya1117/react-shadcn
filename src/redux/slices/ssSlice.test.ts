import type { FolderInfo } from "@/types/ss";
import { initialSliceError } from "@/redux/common/error";

import { configureStore } from "@reduxjs/toolkit";
import { jest } from "@jest/globals";
import { BoxApi } from "@/api";
import { PENDING_TTL_MS } from "./ssPendingChanges";
import {
  ssActions,
  ssSelector,
  ssSliceReducer,
  getFolderCollaborations,
  createCollaborations,
  deleteCollaborations,
  updateCollaborations,
} from "./ssSlice";

describe("ssSlice: 復元用の状態（現在のフォルダ、履歴）", () => {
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

  it("現在のフォルダと履歴を、現在の領域の分だけ、保持できる", () => {
    const next = ssSliceReducer(
      ssSliceReducer(undefined, ssActions.setCurrentFolder(folder)),
      ssActions.setFolderHistory({
        history: ["root-folder", "parent-folder", "child-folder"],
        index: 2,
      }),
    );

    expect(next.currentFolder).toEqual(folder);
    expect(next.folderHistory).toEqual(["root-folder", "parent-folder", "child-folder"]);
    expect(next.historyIndex).toBe(2);
  });

  it("selectors で、復元用の state を取得できる", () => {
    const sliceState = ssSliceReducer(
      ssSliceReducer(undefined, ssActions.setCurrentFolder(folder)),
      ssActions.setFolderHistory({ history: ["root-folder"], index: 0 }),
    );
    const rootState = { ss: sliceState } as never;

    expect(ssSelector.currentFolderSelector()(rootState)).toEqual(folder);
    expect(ssSelector.folderHistorySelector()(rootState)).toEqual(["root-folder"]);
    expect(ssSelector.historyIndexSelector()(rootState)).toBe(0);
  });

  it("最初は、現在のフォルダなし、履歴は空、位置は 0", () => {
    const rootState = { ss: ssSliceReducer(undefined, { type: "@@INIT" }) } as never;
    expect(ssSelector.currentFolderSelector()(rootState)).toBeUndefined();
    expect(ssSelector.folderHistorySelector()(rootState)).toEqual([]);
    expect(ssSelector.historyIndexSelector()(rootState)).toBe(0);
  });

  it("clearRestoreState: 現在のフォルダと履歴を破棄する。領域（currentCenter）は、そのまま", () => {
    let state = ssSliceReducer(
      undefined,
      ssActions.setCurrentCenter({ rootFolderId: "root-folder", rootFolderName: "qms", label: "QMS事務局" }),
    );
    state = ssSliceReducer(state, ssActions.setCurrentFolder(folder));
    state = ssSliceReducer(state, ssActions.setFolderHistory({ history: ["f1", "f2"], index: 1 }));

    const cleared = ssSliceReducer(state, ssActions.clearRestoreState());

    expect(cleared.currentFolder).toBeUndefined();
    expect(cleared.folderHistory).toEqual([]);
    expect(cleared.historyIndex).toBe(0);
    expect(cleared.currentCenter?.rootFolderId).toBe("root-folder");
  });
});

describe("getFolderCollaborations extraReducers", () => {
  const data = [{ id: "c1", role: "viewer" as const }] as any[];

  it("pending: そのフォルダの status=loading。一覧は、まだ無い", () => {
    const state = ssSliceReducer(
      undefined,
      getFolderCollaborations.pending("req1", "folder1"),
    );

    expect(state.isLoading).toBe(true);
    expect(state.error).toEqual(initialSliceError);
    expect(state.collaborationsByFolderId["folder1"]).toEqual({
      items: undefined,
      status: "loading",
    });
  });

  it("pending: 再取得中は、前の一覧を残す", () => {
    let state = ssSliceReducer(
      undefined,
      getFolderCollaborations.fulfilled({ folderId: "folder1", data, fetchedAt: Date.now() }, "r1", "folder1"),
    );
    state = ssSliceReducer(state, getFolderCollaborations.rejected(new Error("x"), "r2", "folder1"));
    expect(state.collaborationsByFolderId["folder1"].status).toBe("failed");

    state = ssSliceReducer(state, getFolderCollaborations.pending("r3", "folder1"));

    expect(state.collaborationsByFolderId["folder1"]).toEqual({ items: data, status: "loading" });
  });

  it("fulfilled: 一覧を、そのまま保存し、status=succeeded", () => {
    const state = ssSliceReducer(
      undefined,
      getFolderCollaborations.fulfilled({ folderId: "folder1", data, fetchedAt: Date.now() }, "req1", "folder1"),
    );

    expect(state.isLoading).toBe(false);
    expect(state.collaborationsByFolderId["folder1"]).toEqual({
      items: data,
      status: "succeeded",
    });
  });

  it("fulfilled: 別のフォルダの状態は、変えない", () => {
    let state = ssSliceReducer(undefined, getFolderCollaborations.pending("r1", "other"));
    state = ssSliceReducer(
      state,
      getFolderCollaborations.fulfilled({ folderId: "folder1", data, fetchedAt: Date.now() }, "r2", "folder1"),
    );

    expect(state.collaborationsByFolderId["other"].status).toBe("loading");
  });

  it("fulfilled with null payload: そのフォルダを failed にして、slice 共通のエラーをセットする", () => {
    const state = ssSliceReducer(
      undefined,
      getFolderCollaborations.fulfilled(null as any, "req1", "folder1"),
    );

    expect(state.isLoading).toBe(false);
    expect(state.error.isError).toBe(true);
    expect(state.error.messages).toBeTruthy();
    expect(state.collaborationsByFolderId["folder1"].status).toBe("failed");
  });

  it("rejected: そのフォルダを failed にして、slice 共通のエラーをセットする。前の一覧は残す", () => {
    let state = ssSliceReducer(
      undefined,
      getFolderCollaborations.fulfilled({ folderId: "folder1", data, fetchedAt: Date.now() }, "r1", "folder1"),
    );
    state = ssSliceReducer(
      state,
      getFolderCollaborations.rejected(new Error("network error"), "r2", "folder1"),
    );

    expect(state.isLoading).toBe(false);
    expect(state.error.isError).toBe(true);
    const entry = state.collaborationsByFolderId["folder1"];
    expect(entry.status).toBe("failed");
    expect(entry.items).toEqual(data);
  });

  it("フォルダごとに、独立して、状態を持つ（一方の失敗が、他方の取得中の表示を消さない）", () => {
    let state = ssSliceReducer(undefined, getFolderCollaborations.pending("r1", "A"));
    state = ssSliceReducer(state, getFolderCollaborations.pending("r2", "B"));
    state = ssSliceReducer(state, getFolderCollaborations.rejected(new Error("x"), "r1", "A"));

    expect(state.collaborationsByFolderId["A"].status).toBe("failed");
    expect(state.collaborationsByFolderId["B"].status).toBe("loading");
  });
});

describe("createCollaborations / deleteCollaborations / updateCollaborations extraReducers", () => {
  const createArg = {
    folderId: "f",
    collaboratorId: "u",
    collaboratorType: "user" as const,
    collaboratorName: "U",
    role: "viewer" as const,
    can_view_path: true,
  };
  const deleteArg = { collaborationId: "c1" };
  const updateArg = { collaborationId: "c1", params: { role: "editor" as const } };

  // 3 つの変更は、同じ形で、slice 共通の isLoading と error を扱う
  const cases = [
    {
      name: "createCollaborations",
      pending: () => createCollaborations.pending("req", createArg),
      fulfilled: () => createCollaborations.fulfilled(undefined, "req", createArg),
      rejected: (payload?: unknown) =>
        createCollaborations.rejected(null, "req", createArg, payload as never),
    },
    {
      name: "deleteCollaborations",
      pending: () => deleteCollaborations.pending("req", deleteArg),
      fulfilled: () => deleteCollaborations.fulfilled(undefined, "req", deleteArg),
      rejected: (payload?: unknown) =>
        deleteCollaborations.rejected(null, "req", deleteArg, payload as never),
    },
    {
      name: "updateCollaborations",
      pending: () => updateCollaborations.pending("req", updateArg),
      fulfilled: () => updateCollaborations.fulfilled(undefined as never, "req", updateArg),
      rejected: (payload?: unknown) =>
        updateCollaborations.rejected(null, "req", updateArg, payload as never),
    },
  ];

  describe.each(cases)("$name", ({ pending, fulfilled, rejected }) => {
    const base = ssSliceReducer(undefined, { type: "@@INIT" });

    it("pending: isLoading=true、前のエラーを消す", () => {
      const failed = ssSliceReducer(base, rejected("前の失敗"));
      const state = ssSliceReducer(failed, pending());

      expect(state.isLoading).toBe(true);
      expect(state.error).toEqual(initialSliceError);
    });

    it("fulfilled: isLoading=false", () => {
      const state = ssSliceReducer(ssSliceReducer(base, pending()), fulfilled());

      expect(state.isLoading).toBe(false);
    });

    it("rejected: isLoading=false、サーバーのエラー文（文字列）を error に入れる", () => {
      const state = ssSliceReducer(ssSliceReducer(base, pending()), rejected("権限がありません"));

      expect(state.isLoading).toBe(false);
      expect(state.error.isError).toBe(true);
      expect(state.error.messages).toBe("権限がありません");
    });

    it("rejected: 文字列でないときは、共通の文言を error に入れる", () => {
      const state = ssSliceReducer(base, rejected(undefined));

      expect(state.error.isError).toBe(true);
      expect(state.error.messages).toBe("予期せぬエラーが発生しました。");
    });

    it("フォルダごとの一覧の状態（status）は、変えない（一覧の取得の結果を表すため）", () => {
      const withEntry = ssSliceReducer(
        base,
        getFolderCollaborations.fulfilled(
          { folderId: "f", data: [], fetchedAt: Date.now() },
          "r",
          "f",
        ),
      );
      const state = ssSliceReducer(withEntry, rejected("失敗"));

      expect(state.collaborationsByFolderId["f"]).toEqual(withEntry.collaborationsByFolderId["f"]);
    });
  });
});

describe("ssSelector デフォルト値", () => {
  const emptyState = { ss: ssSliceReducer(undefined, { type: "@@INIT" }) } as any;

  it("collaborationStatusSelector: 未登録フォルダは 'idle'", () => {
    expect(ssSelector.collaborationStatusSelector("unknown")(emptyState)).toBe("idle");
  });

  it("isLoadingSelector: isLoading を返す", () => {
    const loadingState = {
      ss: ssSliceReducer(undefined, getFolderCollaborations.pending("r", "f")),
    } as any;
    expect(ssSelector.isLoadingSelector()(loadingState)).toBe(true);
    expect(ssSelector.isLoadingSelector()(emptyState)).toBe(false);
  });

  it("collaborationStatusSelector: 取得中は 'loading'、失敗は 'failed'、未取得は 'idle'", () => {
    let state = ssSliceReducer(undefined, getFolderCollaborations.pending("r", "f"));
    expect(ssSelector.collaborationStatusSelector("f")({ ss: state } as any)).toBe("loading");

    state = ssSliceReducer(state, getFolderCollaborations.rejected(new Error("x"), "r", "f"));
    expect(ssSelector.collaborationStatusSelector("f")({ ss: state } as any)).toBe("failed");
    expect(ssSelector.collaborationStatusSelector("none")({ ss: state } as any)).toBe("idle");
  });

  it("collaborationRowsSelector: 一覧が未取得なら undefined", () => {
    expect(ssSelector.collaborationRowsSelector("f1")(emptyState)).toBeUndefined();
  });
});

describe("currentCenter（いま操作している領域）", () => {
  const center = { rootFolderId: "root", rootFolderName: "qms", label: "QMS事務局" };

  it("最初は、未設定", () => {
    const state = ssSliceReducer(undefined, { type: "@@INIT" });
    expect(state.currentCenter).toBeUndefined();
    expect(ssSelector.currentCenterSelector()({ ss: state } as any)).toBeUndefined();
  });

  it("setCurrentCenter: ルートフォルダ ID、名前、ラベルを保存する。selector で読める", () => {
    const state = ssSliceReducer(undefined, ssActions.setCurrentCenter(center));
    expect(state.currentCenter).toEqual(center);
    expect(ssSelector.currentCenterSelector()({ ss: state } as any)).toEqual(center);
  });

  it("setCurrentCenter: 別の領域に入ったら、上書きする", () => {
    let state = ssSliceReducer(undefined, ssActions.setCurrentCenter(center));
    state = ssSliceReducer(
      state,
      ssActions.setCurrentCenter({ rootFolderId: "root2", rootFolderName: "ems", label: "EMS事務局" }),
    );
    expect(state.currentCenter?.rootFolderId).toBe("root2");
  });

  describe("復元用の状態（現在のフォルダ、履歴）との関係", () => {
    const folder: FolderInfo = { id: "q3", name: "q3", pathCollection: { entries: [] } };
    const withRestoreState = () => {
      let state = ssSliceReducer(undefined, ssActions.setCurrentCenter(center));
      state = ssSliceReducer(state, ssActions.setCurrentFolder(folder));
      state = ssSliceReducer(
        state,
        ssActions.setFolderHistory({ history: ["root", "q3"], index: 1 }),
      );
      return state;
    };

    it("別の領域に切り替わると、前の領域の、現在のフォルダと履歴を破棄する（新しい領域は、ルートから始める）", () => {
      const state = ssSliceReducer(
        withRestoreState(),
        ssActions.setCurrentCenter({ rootFolderId: "root2", rootFolderName: "ems", label: "EMS事務局" }),
      );
      expect(state.currentCenter?.rootFolderId).toBe("root2");
      expect(state.currentFolder).toBeUndefined();
      expect(state.folderHistory).toEqual([]);
      expect(state.historyIndex).toBe(0);
    });

    it("同じ領域に入り直したときは、復元用の状態を残す（戻ったとき、前回の場所から再開できる）", () => {
      const state = ssSliceReducer(withRestoreState(), ssActions.setCurrentCenter(center));
      expect(state.currentFolder).toEqual(folder);
      expect(state.folderHistory).toEqual(["root", "q3"]);
      expect(state.historyIndex).toBe(1);
    });

    it("clearCurrentCenter: その領域が、いま操作している領域なら、領域と、復元用の状態を、すべて破棄する", () => {
      const state = ssSliceReducer(withRestoreState(), ssActions.clearCurrentCenter("root"));
      expect(state.currentCenter).toBeUndefined();
      expect(state.currentFolder).toBeUndefined();
      expect(state.folderHistory).toEqual([]);
    });

    it("clearCurrentCenter: 別の領域のものなら、何もしない", () => {
      const before = withRestoreState();
      const state = ssSliceReducer(before, ssActions.clearCurrentCenter("other-root"));
      expect(state).toEqual(before);
    });
  });
});

describe("変更は、保留した変更に記録し、表示のとき（selector）に、本物へ重ねる", () => {
  const row = (id: string, role: "editor" | "viewer" = "viewer", originId = "f1") =>
    ({
      id,
      role,
      can_view_path: true,
      accessible_by: { id: `u-${id}`, name: `User ${id}`, type: "user" },
      item: { id: originId, type: "folder", name: originId },
    }) as never;

  /**
   * 親 f1 と、その子 f2 の一覧を、取得済みにしたストア。
   * c1 は f1 の直接の行、c-inherited は、f1 の設定が、子 f2 の一覧にも継承で出ている行。
   */
  const makeStore = () => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    // 領域に入った（SS 画面の入口が保存する）
    store.dispatch(
      ssActions.setCurrentCenter({ rootFolderId: "root", rootFolderName: "root", label: "ルート" }),
    );
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f1", data: [row("c1"), row("c-inherited")], fetchedAt: Date.now() },
        "r",
        "f1",
      ),
    );
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f2", data: [row("c-inherited", "viewer", "f1")], fetchedAt: Date.now() },
        "r",
        "f2",
      ),
    );
    return store;
  };
  type TestStore = ReturnType<typeof makeStore>;
  const rawOf = (store: TestStore, folderId: string) =>
    store.getState().ss.collaborationsByFolderId[folderId]?.items;
  /**
   * 画面に出る一覧。folderId のフォルダを開いた状態（現在のフォルダを、祖先 ancestorIds つきで保存）で、
   * selector を読む（実際の画面と同じ順。祖先は、selector が、現在のフォルダから作る）。
   */
  const viewOf = (store: TestStore, folderId: string, ancestorIds: string[] = []) => {
    store.dispatch(
      ssActions.setCurrentFolder({
        id: folderId,
        name: folderId,
        pathCollection: { entries: ancestorIds.map((id) => ({ id, name: id })) },
      }),
    );
    return ssSelector.collaborationRowsSelector(folderId)(store.getState() as never);
  };
  const pendingOf = (store: TestStore) => store.getState().ss.pendingChanges;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("追加", () => {
    it("本物の一覧は書き換えず、メモを記録し、表示に足される", async () => {
      jest
        .spyOn(BoxApi.prototype, "createCollaborations")
        .mockResolvedValue({ data: row("c-new", "editor") } as never);
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f1", role: "editor" }));

      expect(rawOf(store, "f1").map((r) => r.id)).toEqual(["c1", "c-inherited"]);
      expect(pendingOf(store)).toMatchObject([{ type: "create", folderId: "f1" }]);
      expect(viewOf(store, "f1")?.map((r) => r.id)).toEqual(["c1", "c-inherited", "c-new"]);
    });

    it("子フォルダの一覧にも、継承行として足される（祖先に追加先が含まれるとき）", async () => {
      jest
        .spyOn(BoxApi.prototype, "createCollaborations")
        .mockResolvedValue({ data: row("c-new") } as never);
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f1", role: "viewer" }));

      expect(viewOf(store, "f2", ["f1"])?.map((r) => r.id)).toContain("c-new");
      expect(viewOf(store, "f2", [])?.map((r) => r.id)).not.toContain("c-new");
    });

    it("一覧が未取得なら、表示は undefined のまま（一部だけの一覧を、全部のように見せない）", async () => {
      jest
        .spyOn(BoxApi.prototype, "createCollaborations")
        .mockResolvedValue({ data: row("c-new") } as never);
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f-unloaded", role: "viewer" }));

      expect(viewOf(store, "f-unloaded")).toBeUndefined();
    });

    it("設定元（folderId）は、応答の行の item.id から取る（引数のフォルダと違っていても、設定が付くフォルダを使う）", async () => {
      jest
        .spyOn(BoxApi.prototype, "createCollaborations")
        .mockResolvedValue({ data: row("c-new", "viewer", "f1") } as never);
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f2", role: "viewer" }));

      expect(pendingOf(store)).toMatchObject([{ type: "create", folderId: "f1" }]);
    });

    it("応答の行に item が無ければ、追加を実行したフォルダを、設定元にする", async () => {
      jest
        .spyOn(BoxApi.prototype, "createCollaborations")
        .mockResolvedValue({ data: { id: "c-new", role: "viewer" } } as never);
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f1", role: "viewer" }));

      expect(pendingOf(store)).toMatchObject([{ type: "create", folderId: "f1" }]);
    });

    it("応答に ID が無ければ、記録しない", async () => {
      jest
        .spyOn(BoxApi.prototype, "createCollaborations")
        .mockResolvedValue({ data: {} } as never);
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f1", role: "viewer" }));

      expect(pendingOf(store)).toEqual([]);
    });

    it("失敗したら、記録しない", async () => {
      jest.spyOn(BoxApi.prototype, "createCollaborations").mockRejectedValue(new Error("fail"));
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f1", role: "viewer" }));

      expect(pendingOf(store)).toEqual([]);
    });
  });

  describe("削除", () => {
    it("継承元を folderId にして、hasAppeared=true で記録し、全フォルダの表示から外れる", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = makeStore();

      await store.dispatch(deleteCollaborations({ collaborationId: "c-inherited" }));

      expect(pendingOf(store)).toMatchObject([
        { type: "delete", folderId: "f1", collaborationId: "c-inherited", hasAppeared: true },
      ]);
      expect(rawOf(store, "f1").map((r) => r.id)).toEqual(["c1", "c-inherited"]);
      expect(viewOf(store, "f1")?.map((r) => r.id)).toEqual(["c1"]);
      expect(viewOf(store, "f2", ["f1"])?.map((r) => r.id)).toEqual([]);
    });

    it("継承元の一覧が未取得でも、子フォルダの行から、継承元と hasAppeared=true を判定できる", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = configureStore({ reducer: { ss: ssSliceReducer } });
      store.dispatch(
        getFolderCollaborations.fulfilled(
          { folderId: "f2", data: [row("c-inherited", "viewer", "f1")], fetchedAt: Date.now() },
          "r",
          "f2",
        ),
      );

      await store.dispatch(deleteCollaborations({ collaborationId: "c-inherited" }));

      expect(store.getState().ss.pendingChanges).toMatchObject([
        { type: "delete", folderId: "f1", hasAppeared: true },
      ]);
    });

    it("追加した直後（本物の一覧に、まだ出ていない行）の削除は、hasAppeared=false で記録し、表示に出ない", async () => {
      jest
        .spyOn(BoxApi.prototype, "createCollaborations")
        .mockResolvedValue({ data: row("c-new") } as never);
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = makeStore();

      await store.dispatch(createCollaborations({ folderId: "f1", role: "viewer" }));
      await store.dispatch(deleteCollaborations({ collaborationId: "c-new" }));

      expect(pendingOf(store)).toMatchObject([
        { type: "create" },
        { type: "delete", folderId: "f1", collaborationId: "c-new", hasAppeared: false },
      ]);
      expect(viewOf(store, "f1")?.map((r) => r.id)).toEqual(["c1", "c-inherited"]);
    });

    it("[C-10] 一覧の行に item.id が無く、設定元が分からないときは、一覧のフォルダで代用せず、記録しない", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = configureStore({ reducer: { ss: ssSliceReducer } });
      store.dispatch(
        getFolderCollaborations.fulfilled(
          { folderId: "f2", data: [{ id: "c-x", role: "viewer" } as never], fetchedAt: Date.now() },
          "r",
          "f2",
        ),
      );

      await store.dispatch(deleteCollaborations({ collaborationId: "c-x" }));

      expect(store.getState().ss.pendingChanges).toEqual([]);
    });

    it("[C-10] 継承元が分からない行（どの一覧にも、メモにも無い）は、記録しない", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = makeStore();

      await store.dispatch(deleteCollaborations({ collaborationId: "unknown" }));

      expect(pendingOf(store)).toEqual([]);
    });
  });

  describe("ロール変更", () => {
    it("応答のロールで記録し、全フォルダの表示に反映される", async () => {
      jest
        .spyOn(BoxApi.prototype, "updateCollaboration")
        .mockResolvedValue({ data: row("c-inherited", "editor") } as never);
      const store = makeStore();

      await store.dispatch(
        updateCollaborations({ collaborationId: "c-inherited", params: { role: "editor" } }),
      );

      expect(pendingOf(store)).toMatchObject([
        { type: "update", folderId: "f1", collaborationId: "c-inherited", role: "editor" },
      ]);
      expect(rawOf(store, "f1").find((r) => r.id === "c-inherited")?.role).toBe("viewer");
      expect(viewOf(store, "f1")?.find((r) => r.id === "c-inherited")?.role).toBe("editor");
      expect(viewOf(store, "f2", ["f1"])?.find((r) => r.id === "c-inherited")?.role).toBe("editor");
    });

    it("記録の時点で、本物の一覧にあったロール（roleBefore）を持つ。一覧に無い行は undefined", async () => {
      jest
        .spyOn(BoxApi.prototype, "updateCollaboration")
        .mockResolvedValue({ data: row("c1", "editor") } as never);
      const store = makeStore();

      await store.dispatch(
        updateCollaborations({ collaborationId: "c1", params: { role: "editor" } }),
      );

      expect(pendingOf(store)).toMatchObject([
        { type: "update", collaborationId: "c1", role: "editor", roleBefore: "viewer" },
      ]);
    });

    it("[F-03] 同じ行への、前のロール変更は、後の変更に置き換える（最後の変更だけを残す）", async () => {
      const update = jest.spyOn(BoxApi.prototype, "updateCollaboration");
      update.mockResolvedValueOnce({ data: row("c1", "editor") } as never);
      update.mockResolvedValueOnce({ data: row("c1", "viewer") } as never);
      const store = makeStore();

      await store.dispatch(
        updateCollaborations({ collaborationId: "c1", params: { role: "editor" } }),
      );
      await store.dispatch(
        updateCollaborations({ collaborationId: "c1", params: { role: "viewer" } }),
      );

      expect(pendingOf(store)).toMatchObject([
        { type: "update", collaborationId: "c1", role: "viewer", roleBefore: "viewer" },
      ]);
      expect(viewOf(store, "f1")?.find((r) => r.id === "c1")?.role).toBe("viewer");
    });

    it("別の行へのロール変更は、置き換えない", async () => {
      const update = jest.spyOn(BoxApi.prototype, "updateCollaboration");
      update.mockResolvedValueOnce({ data: row("c1", "editor") } as never);
      update.mockResolvedValueOnce({ data: row("c-inherited", "editor") } as never);
      const store = makeStore();

      await store.dispatch(
        updateCollaborations({ collaborationId: "c1", params: { role: "editor" } }),
      );
      await store.dispatch(
        updateCollaborations({ collaborationId: "c-inherited", params: { role: "editor" } }),
      );

      expect(pendingOf(store)).toHaveLength(2);
    });

    it("応答が空（対象が無いなど）のときは、記録しない", async () => {
      jest.spyOn(BoxApi.prototype, "updateCollaboration").mockResolvedValue({ data: null } as never);
      const store = makeStore();

      await store.dispatch(
        updateCollaborations({ collaborationId: "c1", params: { role: "editor" } }),
      );

      expect(pendingOf(store)).toEqual([]);
    });

    it("継承元は、応答の行の item.id から取る（一覧が未取得でも記録できる）", async () => {
      jest
        .spyOn(BoxApi.prototype, "updateCollaboration")
        .mockResolvedValue({ data: row("c-other", "editor", "f9") } as never);
      const store = makeStore();

      await store.dispatch(
        updateCollaborations({ collaborationId: "c-other", params: { role: "editor" } }),
      );

      expect(pendingOf(store)).toMatchObject([
        { type: "update", folderId: "f9", collaborationId: "c-other", role: "editor" },
      ]);
    });
  });

  describe("取得との関係", () => {
    it("取得で、古い一覧（削除した行を含む）が返っても、表示には出ない。本物は、そのまま保存される", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = makeStore();
      await store.dispatch(deleteCollaborations({ collaborationId: "c1" }));

      // 別フォルダへ移動して戻ったときの取得。Box は、まだ古い一覧を返す
      jest
        .spyOn(BoxApi.prototype, "getFolderCollaborations")
        .mockResolvedValue({ data: [row("c1"), row("c-inherited")] } as never);
      await store.dispatch(getFolderCollaborations("f1"));

      expect(rawOf(store, "f1").map((r) => r.id)).toEqual(["c1", "c-inherited"]);
      expect(viewOf(store, "f1")?.map((r) => r.id)).toEqual(["c-inherited"]);
      expect(pendingOf(store)).toHaveLength(1);
    });

    it("継承元の取得で追いついたら、メモが外れる", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = makeStore();
      await store.dispatch(deleteCollaborations({ collaborationId: "c1" }));

      jest
        .spyOn(BoxApi.prototype, "getFolderCollaborations")
        .mockResolvedValue({ data: [row("c-inherited")] } as never);
      await store.dispatch(getFolderCollaborations("f1"));

      expect(pendingOf(store)).toEqual([]);
      expect(viewOf(store, "f1")?.map((r) => r.id)).toEqual(["c-inherited"]);
    });

    it("子フォルダの取得では、メモを外さない（継承元の取得でだけ判定する）", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      const store = makeStore();
      await store.dispatch(deleteCollaborations({ collaborationId: "c-inherited" }));

      jest.spyOn(BoxApi.prototype, "getFolderCollaborations").mockResolvedValue({ data: [] } as never);
      await store.dispatch(getFolderCollaborations("f2"));

      expect(pendingOf(store)).toHaveLength(1);
    });

    it("期限切れの判定は、取得の payload に載せた時刻（fetchedAt）で行う（reducer が、時刻を取らない）", async () => {
      jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
      jest.spyOn(console, "debug").mockImplementation(() => {});
      const store = makeStore();
      await store.dispatch(deleteCollaborations({ collaborationId: "c1" }));
      const [memo] = pendingOf(store);
      const stale = [row("c1"), row("c-inherited")];

      // 期限の直前の時刻で取得が完了した: まだ保持する
      store.dispatch(
        getFolderCollaborations.fulfilled(
          { folderId: "f1", data: stale, fetchedAt: memo.at + PENDING_TTL_MS - 1 },
          "r",
          "f1",
        ),
      );
      expect(pendingOf(store)).toHaveLength(1);

      // 期限ちょうどの時刻で取得が完了した: 追いついていないので、黙って捨てる
      store.dispatch(
        getFolderCollaborations.fulfilled(
          { folderId: "f1", data: stale, fetchedAt: memo.at + PENDING_TTL_MS },
          "r",
          "f1",
        ),
      );
      expect(pendingOf(store)).toEqual([]);
    });

    it("期限（60 秒）を過ぎたメモは、取得のときに、黙って捨てられる", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-12-04T00:00:00Z"));
      try {
        jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockResolvedValue({ data: undefined } as never);
        const debug = jest.spyOn(console, "debug").mockImplementation(() => {});
        const store = makeStore();
        await store.dispatch(deleteCollaborations({ collaborationId: "c1" }));

        jest.setSystemTime(new Date("2026-12-04T00:01:01Z"));
        jest
          .spyOn(BoxApi.prototype, "getFolderCollaborations")
          .mockResolvedValue({ data: [row("c1"), row("c-inherited")] } as never);
        await store.dispatch(getFolderCollaborations("f1"));

        expect(pendingOf(store)).toEqual([]);
        expect(viewOf(store, "f1")?.map((r) => r.id)).toEqual(["c1", "c-inherited"]);
        expect(debug).toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });
  });
});

describe("表示用の一覧の selector: 祖先の ID と、関係する保留した変更の絞り込み", () => {
  const row = (id: string, originId: string) =>
    ({
      id,
      role: "viewer",
      can_view_path: true,
      accessible_by: { id: `u-${id}`, name: `User ${id}`, type: "user" },
      item: { id: originId, type: "folder", name: originId },
    }) as never;

  /** 子 f2 の一覧（c2 は f2 自身の行）を取得済み。f1 で追加した行（c-new）の、保留した追加が 1 件ある */
  const makeStore = ({ withCenter }: { withCenter: boolean }) => {
    const store = configureStore({ reducer: { ss: ssSliceReducer } });
    if (withCenter) {
      store.dispatch(
        ssActions.setCurrentCenter({ rootFolderId: "root", rootFolderName: "root", label: "ルート" }),
      );
    }
    store.dispatch(
      getFolderCollaborations.fulfilled(
        { folderId: "f2", data: [row("c2", "f2")], fetchedAt: Date.now() },
        "r",
        "f2",
      ),
    );
    store.dispatch(
      createCollaborations.fulfilled(row("c-new", "f1"), "r", {
        folderId: "f1",
        role: "viewer",
      } as never),
    );
    return store;
  };
  const openFolder = (store: ReturnType<typeof makeStore>, id: string, ancestorIds: string[]) =>
    store.dispatch(
      ssActions.setCurrentFolder({
        id,
        name: id,
        pathCollection: { entries: ancestorIds.map((a) => ({ id: a, name: a })) },
      }),
    );
  const view = (store: ReturnType<typeof makeStore>, folderId: string) =>
    ssSelector
      .collaborationRowsSelector(folderId)(store.getState() as never)
      ?.map((r) => r.id);

  it("[I-04] 現在のフォルダの祖先に、追加先がある（親で追加した）なら、子の一覧に、追加した行が出る", () => {
    const store = makeStore({ withCenter: true });
    openFolder(store, "f2", ["f1"]);
    expect(view(store, "f2")).toEqual(["c2", "c-new"]);
  });

  it("[I-05] 領域（currentCenter）が未設定なら、祖先を知らないので、親で追加した行は、子の一覧に出ない", () => {
    const store = makeStore({ withCenter: false });
    openFolder(store, "f2", ["f1"]);
    expect(view(store, "f2")).toEqual(["c2"]);
  });

  it("[I-06] 現在のフォルダが、表示するフォルダと違うとき（切り替わりの途中）は、領域のルートだけが祖先になる", () => {
    const store = makeStore({ withCenter: true });
    // 現在のフォルダは f3（祖先に f1 がある）。表示するのは f2
    openFolder(store, "f3", ["f1"]);
    expect(view(store, "f2")).toEqual(["c2"]);
  });

  it("[I-07] 設定元が、表示するフォルダ自身でも、祖先でもない（兄弟など）、保留した変更は、重ねない", () => {
    const store = makeStore({ withCenter: true });
    // 兄弟フォルダ f3 で追加した行（c-sib）。f2 の祖先は f1 なので、関係しない
    store.dispatch(
      createCollaborations.fulfilled(row("c-sib", "f3"), "r", {
        folderId: "f3",
        role: "viewer",
      } as never),
    );
    openFolder(store, "f2", ["f1"]);
    // 関係する c-new（f1 で追加）は出て、関係しない c-sib は出ない
    expect(view(store, "f2")).toEqual(["c2", "c-new"]);
  });
});
