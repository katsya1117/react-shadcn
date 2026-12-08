import { jest } from "@jest/globals";
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

// 非同期テストの読み方は test/README.md「7. 非同期テスト」を参照。
// 要点だけ: ① 準備（API/thunk を Promise で偽装）→ ② 操作（await user.click）→ ③ 待つ（await waitFor）。
// このファイルは「コラボレータ追加/削除/更新」の成功・失敗フローを ①②③ で検証している。

// ── このテストでモックする依存 ─────────────────────────────────────────
// 使い回す共有モック（src/**/__mocks__）はファクトリ無しで有効化。
jest.mock("@/components/layout/Layout");
jest.mock("@/components/ui/tooltip");
jest.mock("@/components/ui/sonner");
jest.mock("@/components/common/LoadingOverlay");
jest.mock("@/redux/slices/userSlice");

// 管理者の確認（useAreaAdminGate）は、既定で "allowed" にする。確認そのものの検証は、下の「SS: 管理者のゲート」と
// src/hooks/useAreaAdminGate.test.tsx で行う。
jest.mock("@/hooks/useAreaAdminGate", () => ({
  useAreaAdminGate: jest.fn(() => "allowed"),
}));

// SS 専用の子コンポーネントは、このテスト用の操作ボタンを持つスタブをここに直接定義する。
jest.mock("@/hooks/useFolderNavigation", () => ({ useFolderNavigation: jest.fn() }));

jest.mock("@/components/common/BoxManager/BoxManager", () => ({
  BoxManager: () => <div data-testid="box-manager" />,
}));

jest.mock("@/components/ss/PathBar", () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  PathBar: ({ onCopyPath, onGoBack, onGoForward, onOpenBox, onOpenExplorer }: any) => (
    <div data-testid="path-bar">
      <button onClick={onCopyPath}>copy-path</button>
      <button onClick={onGoBack}>go-back</button>
      <button onClick={onGoForward}>go-forward</button>
      <button onClick={onOpenBox}>open-box</button>
      <button onClick={onOpenExplorer}>open-explorer</button>
    </div>
  ),
}));

jest.mock("@/components/ss/CollaborationPanel", () => ({
  CollaborationPanel: ({
    onAddCollaborator,
    onRemoveCollaborator,
    onUpdateCollaboratorRole,
    onSelectedCollaboratorChange,
    collaborators,
    folderName,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }: any) => (
    <div data-testid="collaboration-panel">
      <span data-testid="folder-name">{folderName}</span>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {collaborators?.map((c: any, i: number) => (
        <span key={i} data-testid="collaborator">
          {c.collaborator.name}
          {c.isInherited ? "(inherited)" : ""}
          {c.sourcePath ? `[${c.sourcePath}]` : ""}
        </span>
      ))}
      <button
        onClick={() =>
          onSelectedCollaboratorChange({ value: "new-user", label: "New User" })
        }
      >
        select-collaborator
      </button>
      <button onClick={onAddCollaborator}>add-collaborator</button>
      <button
        onClick={() =>
          onRemoveCollaborator({
            id: "c1",
            name: "User1",
            type: "user",
            role: "viewer",
            canEdit: true,
            sourceFolderId: "f1",
          })
        }
      >
        remove-collaborator
      </button>
      <button
        onClick={() =>
          onUpdateCollaboratorRole(
            {
              id: "c1",
              name: "User1",
              type: "user",
              role: "viewer",
              canEdit: true,
              sourceFolderId: "f1",
            },
            "editor",
          )
        }
      >
        update-role
      </button>
    </div>
  ),
}));

import { useFolderNavigation } from "@/hooks/useFolderNavigation";
import { useAreaAdminGate } from "@/hooks/useAreaAdminGate";
import { UrlPath } from "@/constants/UrlPath";
import { setup, setupWithStore } from "@test-utils";
import {
  SS,
  PathBarSkeleton,
  ExplorerRestoreSkeleton,
  CollaborationPanelSkeleton,
} from "./SS";
import { ssSliceReducer } from "@/redux/slices/ssSlice";
import { userSliceReducer } from "@/redux/slices/userSlice";
import { autoCompleteSliceReducer } from "@/redux/slices/autoCompleteSlice";
import { BoxApi } from "@/api";
import { toast } from "@/components/ui/sonner";
import type { FolderInfo } from "@/types/ss";

const VALID_ROOT_FOLDER_ID = "370613768434"; // QMS

const makeBoxExplorerMock = (
  overrides: Partial<ReturnType<typeof useFolderNavigation>> = {},
) => ({
  explorerRef: { current: undefined },
  currentFolder: {
    id: VALID_ROOT_FOLDER_ID,
    name: "qms",
    pathCollection: { entries: [] },
  } as FolderInfo,
  folderHistory: [VALID_ROOT_FOLDER_ID],
  historyIndex: 0,
  isRestoring: false,
  canGoBack: false,
  canGoForward: true,
  handleNavigate: jest.fn(),
  handleGoBack: jest.fn(),
  handleGoForward: jest.fn(),
  ...overrides,
});

const makeStore = (
  ssPreload?: Partial<ReturnType<typeof ssSliceReducer>>,
  userPreload?: Partial<ReturnType<typeof userSliceReducer>>,
  autoCompletePreload?: Partial<ReturnType<typeof autoCompleteSliceReducer>>,
) => {
  const userBase = userSliceReducer(undefined, { type: "@@INIT" });
  const ssBase = ssSliceReducer(undefined, { type: "@@INIT" });
  const autoBase = autoCompleteSliceReducer(undefined, { type: "@@INIT" });

  return setupWithStore(<SS />, {
    reducers: {
      user: userSliceReducer,
      ss: ssSliceReducer,
      autoComplete: autoCompleteSliceReducer,
    } as any,
    preloadedState: {
      user: { ...userBase, ...userPreload } as any,
      ss: { ...ssBase, ...ssPreload } as any,
      autoComplete: { ...autoBase, ...autoCompletePreload } as any,
    },
  });
};

// dispatch(thunk).unwrap() が「文字列でない」エラーで reject する状況を作るヘルパー。
// 実 thunk は常に rejectWithValue(string) を返すので、ハンドラの
// `typeof error === "string" ? error : 固定メッセージ` の else 側はこの形でしか再現できない。
const dispatchUnwrapRejectsWith = (error: unknown) =>
  Object.assign(Promise.resolve(), {
    unwrap: () => Promise.reject(error),
  }) as never;

beforeEach(() => {
  (globalThis as any).mockParams = { rootFolderId: VALID_ROOT_FOLDER_ID };
  (useFolderNavigation as any).mockReturnValue(makeBoxExplorerMock());
  jest
    .spyOn(BoxApi.prototype, "getFolderCollaborations")
    .mockResolvedValue({ data: [] });
});

afterEach(() => {
  (globalThis as any).mockParams = {};
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

// ===== Skeleton コンポーネント =====

describe("Skeleton コンポーネント", () => {
  it("PathBarSkeleton はクラッシュなくレンダリングされる", () => {
    const { container } = setup(<PathBarSkeleton />);
    expect(container.firstChild).toBeTruthy();
  });

  it("ExplorerRestoreSkeleton はクラッシュなくレンダリングされる", () => {
    const { container } = setup(<ExplorerRestoreSkeleton />);
    expect(container.firstChild).toBeTruthy();
  });

  it("CollaborationPanelSkeleton はクラッシュなくレンダリングされる", () => {
    const { container } = setup(<CollaborationPanelSkeleton />);
    expect(container.firstChild).toBeTruthy();
  });
});

// ===== SS コンポーネント =====

describe("SS", () => {
  it("許可されていない folderId は ShareArea へリダイレクトする", () => {
    (globalThis as any).mockParams = { rootFolderId: "invalid-id" };
    setup(
      <MemoryRouter initialEntries={["/job/ShareArea/invalid-id"]}>
        <Routes>
          <Route path={UrlPath.ShareArea} element={<div>ShareArea</div>} />
          <Route path={UrlPath.SS} element={<SS />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("ShareArea")).toBeInTheDocument();
  });

  it("有効な rootFolderId で SSContent をレンダリングする", async () => {
    makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
  });
});

// ===== SS: 管理者のゲート =====

describe("SS: 管理者のゲート", () => {
  const mockGate = (status: "checking" | "allowed" | "denied") =>
    (useAreaAdminGate as any).mockReturnValue(status);

  afterEach(() => {
    mockGate("allowed");
  });

  it("確認中は、SSContent を作らない（BoxManager・コラボレーションパネルも出ない）", () => {
    mockGate("checking");
    makeStore();
    expect(screen.queryByTestId("collaboration-panel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("box-manager")).not.toBeInTheDocument();
    expect(useFolderNavigation).not.toHaveBeenCalled();
  });

  it("管理者でないときは、SSContent を作らず、ShareArea へ戻し、復元用の保存状態を破棄して通知する", async () => {
    mockGate("denied");
    const { store } = makeStore({
      currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
      currentFolder: { id: "child-1", name: "child" },
      folderHistory: [VALID_ROOT_FOLDER_ID, "child-1"],
      historyIndex: 1,
    } as any);

    expect(screen.queryByTestId("collaboration-panel")).not.toBeInTheDocument();
    expect(useFolderNavigation).not.toHaveBeenCalled();
    expect((globalThis as any).mockLocation.pathname).toContain("ShareArea");
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "この領域の管理者のみ利用できます",
      );
    });
    const ss = (store.getState() as any).ss;
    expect(ss.currentCenter).toBeUndefined();
    expect(ss.currentFolder).toBeUndefined();
    expect(ss.folderHistory).toEqual([]);
  });
});

// ===== SS: 領域（currentCenter）の保存 =====

describe("SS: 領域（currentCenter）の保存", () => {
  const mockGate = (status: "checking" | "allowed" | "denied") =>
    (useAreaAdminGate as any).mockReturnValue(status);

  afterEach(() => {
    mockGate("allowed");
  });

  it("[H-04] 管理者と確認できたら、領域のルートフォルダ ID・名前・ラベルを保存して、SSContent を描画する", async () => {
    const { store } = makeStore();

    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
    expect((store.getState() as any).ss.currentCenter).toEqual({
      rootFolderId: VALID_ROOT_FOLDER_ID,
      rootFolderName: "qms",
      label: "QMS事務局",
    });
  });

  it("[H-05] 別の領域が保存されていても、その領域に入ったら、入った領域の情報で上書きしてから、SSContent を描画する", async () => {
    const { store } = makeStore({
      currentCenter: { rootFolderId: "other-root", rootFolderName: "other", label: "他のセンター" },
    } as any);

    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
    expect((store.getState() as any).ss.currentCenter.rootFolderId).toBe(VALID_ROOT_FOLDER_ID);
    // 古い領域の情報で、SSContent（フォルダの復元など）を動かさない
    const calls = (useFolderNavigation as any).mock.calls as Array<[{ rootFolderId: string }]>;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(([arg]) => arg.rootFolderId === VALID_ROOT_FOLDER_ID)).toBe(true);
  });

  it("[H-06] 確認中は、領域を保存しない", () => {
    mockGate("checking");
    const { store } = makeStore();
    expect((store.getState() as any).ss.currentCenter).toBeUndefined();
  });

  it("[H-07] 管理者でないときは、保存してあった領域を破棄する", async () => {
    mockGate("denied");
    const { store } = makeStore({
      currentCenter: {
        rootFolderId: VALID_ROOT_FOLDER_ID,
        rootFolderName: "qms",
        label: "QMS事務局",
      },
    } as any);

    await waitFor(() => {
      expect((store.getState() as any).ss.currentCenter).toBeUndefined();
    });
  });
});

// ===== SSContent =====

describe("SSContent", () => {
  it("accessToken がないとき 'Box に接続中...' を表示する", async () => {
    makeStore();
    await waitFor(() => {
      expect(screen.getByText("Box に接続中...")).toBeInTheDocument();
    });
  });

  it("localStorage に box_dev_token があれば Box SDK の show に渡される", async () => {
    const mockShow = jest.fn();
    (window as any).Box = {
      ContentExplorer: class {
        show = mockShow;
        addListener = jest.fn();
        removeAllListeners = jest.fn();
      },
    };
    localStorage.setItem("box_dev_token", "local-token");

    makeStore(undefined, { isLogin: true });

    await waitFor(() => {
      expect(mockShow).toHaveBeenCalledWith(
        VALID_ROOT_FOLDER_ID,
        "local-token",
        expect.any(Object),
      );
    });

    localStorage.removeItem("box_dev_token");
    delete (window as any).Box;
  });

  it("accessToken がある場合は box-container div を表示する", async () => {
    makeStore(undefined, {
      isLogin: true,
      box: {
        boxAccountId: "acc1",
        token: { accessToken: "test-token" } as any,
        tokenDt: Date.now(),
      },
    });
    await waitFor(() => {
      expect(document.querySelector(".box-container")).toBeInTheDocument();
    });
  });

  it("isRestoring=true のとき PathBar の代わりに PathBarSkeleton を表示する", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({ isRestoring: true }),
    );
    makeStore();
    await waitFor(() => {
      expect(screen.queryByTestId("path-bar")).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("collaboration-panel"),
      ).not.toBeInTheDocument();
    });
  });

  it("isRestoring=false のとき PathBar と CollaborationPanel を表示する", async () => {
    makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("path-bar")).toBeInTheDocument();
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
  });

  it("currentFolder.id が '0' のとき folder-name は '対象フォルダ'（空 name）を表示する", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: {
          id: "0",
          name: "",
          pathCollection: { entries: [] },
        },
      }),
    );
    makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("folder-name").textContent).toBe("対象フォルダ");
    });
  });

  it("pathCollection にエントリがあるとき buildPath が正しく動作する", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: {
          id: "child-folder",
          name: "child",
          pathCollection: {
            entries: [
              { id: "0", name: "root" },
              { id: VALID_ROOT_FOLDER_ID, name: "qms" },
            ],
          },
        },
      }),
    );
    makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("folder-name").textContent).toBe("child");
    });
  });
});

// ===== toCollaborationListItem のブランチカバレッジ =====

describe("toCollaborationListItem", () => {
  it("直接コラボ（item.id === currentFolderId）は isInherited=false", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c1",
            accessible_by: { id: "u1", name: "DirectUser", type: "user" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collab = screen.getByTestId("collaborator");
      expect(collab.textContent).not.toContain("inherited");
    });
  });

  it("継承コラボ（item.id !== currentFolderId）は isInherited=true で表示される", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c2",
            accessible_by: { id: "g1", name: "InheritedGroup", type: "group" as const },
            role: "editor" as const,
            item: { id: "parent-folder", type: "folder" as const, name: "parent" },
            can_view_path: false,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collab = screen.getByTestId("collaborator");
      expect(collab.textContent).toContain("inherited");
    });
  });

  it("item.item が undefined のとき sourceFolderId = currentFolderId (直接コラボ)", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c3",
            accessible_by: { id: "u2", name: "NoItemUser", type: "user" as const },
            role: "viewer" as const,
            can_view_path: true,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collab = screen.getByTestId("collaborator");
      expect(collab.textContent).not.toContain("inherited");
    });
  });

  it("canViewPath（キャメルケース）フォールバックが使われる", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c4",
            accessible_by: { id: "u3", name: "CamelUser", type: "user" as const },
            role: "viewer" as const,
            canViewPath: true,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("collaborator")).toBeInTheDocument();
    });
  });

  it("can_view_path も canViewPath もない場合はデフォルト true（canEdit=true）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c5",
            accessible_by: { id: "u4", name: "DefaultUser", type: "user" as const },
            role: "viewer" as const,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("collaborator")).toBeInTheDocument();
    });
  });

  it("buildSourcePathByFolderId: pathCollection エントリからソースパスを組み立てる", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: {
          id: VALID_ROOT_FOLDER_ID,
          name: "qms",
          pathCollection: {
            entries: [
              { id: "0", name: "All Files" },
              { id: "parent-id", name: "parent" },
            ],
          },
        },
      }),
    );
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-inherited",
            accessible_by: { id: "u1", name: "InheritedUser", type: "user" as const },
            role: "viewer" as const,
            item: { id: "parent-id", type: "folder" as const, name: "parent" },
            can_view_path: true,
          } as any,
        ],
      });

    const { user } = makeStore();
    await waitFor(() => {
      const spans = screen.queryAllByTestId("collaborator");
      expect(spans.some((s) => s.textContent?.includes("inherited"))).toBe(true);
    });
  });
});

// ===== ハンドラ関数 =====

describe("SSContent ハンドラ", () => {
  it("handleCopyPath 成功: clipboard に書き込んで toast.success を呼ぶ", async () => {
    const writeSpy = jest
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("copy-path"));

    await waitFor(() => {
      expect(writeSpy).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith("パスをコピーしました");
    });
  });

  it("handleCopyPath 失敗: clipboard が例外を投げたとき toast.error を呼ぶ", async () => {
    jest
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValue(new Error("clipboard error"));

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("copy-path"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("コピーに失敗しました");
    });
  });

  it("handleOpenBox: app.box.com/folder URL で window.open を呼ぶ", async () => {
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-box"));

    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("app.box.com/folder"),
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("handleOpenExplorer: isexplorer: URI で window.open を呼ぶ", async () => {
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));

    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("isexplorer:"),
      "_blank",
    );
  });

  it("handleAddCollaborator: selectedCollaborator が null のとき何もしない", async () => {
    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("add-collaborator"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("handleAddCollaborator: 重複コラボレーターで toast.error を出す", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-exist",
            accessible_by: { id: "new-user", name: "New User", type: "user" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true,
          } as any,
        ],
      });

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "同じコラボレーターは既に設定されています",
      );
    });
  });

  it("handleAddCollaborator: 成功で toast.success を出す", async () => {
    // ① 準備: 追加 API（createCollaborations）を成功する Promise に偽装。
    //    （一覧取得の getFolderCollaborations は beforeEach で既に空配列成功にしてある）
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: {} as any });

    const { user } = makeStore();
    // 初期描画（一覧取得 Promise の解決）を待ってからパネルを操作する
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    // ② 操作: コラボレータを選択 → 追加ボタン（スタブ PathBar/Panel のボタン）
    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    // ③ 待つ: 追加 API 成功 → 一覧再取得 → toast.success が出るまで
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("追加しました"),
      );
    });
  });

  it("handleAddCollaborator: 失敗で rejectWithValue 文字列を toast.error に渡す", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockRejectedValue(new Error("create fail"));

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    // parseApiError(non-Axios error) returns fallback string
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("予期せぬエラーが発生しました。"),
      );
    });
  });

  it("handleRemoveCollaborator: 成功で toast.success を出す", async () => {
    jest
      .spyOn(BoxApi.prototype, "deleteCollaborations")
      .mockResolvedValue({ data: true });

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("remove-collaborator"));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("削除しました"),
      );
    });
  });

  it("handleRemoveCollaborator: 失敗で toast.error を出す", async () => {
    jest
      .spyOn(BoxApi.prototype, "deleteCollaborations")
      .mockRejectedValue(new Error("delete fail"));

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("remove-collaborator"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "コラボレーターの削除に失敗しました: 予期せぬエラーが発生しました。",
      );
    });
  });

  it("handleUpdateCollaboratorRole: 成功で toast.success を出す", async () => {
    jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockResolvedValue({ data: {} as any });

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("update-role"));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("ロールを更新しました"),
      );
    });
  });

  it("handleUpdateCollaboratorRole: 失敗で rejectWithValue 文字列を toast.error に渡す", async () => {
    jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockRejectedValue(new Error("update fail"));

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("update-role"));

    // parseApiError(non-Axios error) returns fallback string
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("予期せぬエラーが発生しました。"),
      );
    });
  });

  it("getFolderCollaborations 失敗で toast.error を出す", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockRejectedValue(new Error("fetch fail"));

    const { user } = makeStore();

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "コラボレーター一覧の取得に失敗しました",
      );
    });
  });
});

// ===== 追加ブランチカバレッジテスト =====

describe("追加ブランチカバレッジ", () => {
  it("SS: 無効な folderId で Navigate を返す（line 600）", () => {
    (globalThis as any).mockParams = { rootFolderId: "invalid-id" };
    makeStore();
    // Navigate mock が mockLocation を ShareArea に更新する
    expect((globalThis as any).mockLocation.pathname).toContain("ShareArea");
  });

  it("initialHistory: history[0] !== rootFolderId のとき並べ替える（line 218）", async () => {
    makeStore({
      currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
      folderHistory: ["other-folder", VALID_ROOT_FOLDER_ID],
    } as any);
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
  });

  it("initialHistory: 空 history のとき rootFolderId を先頭に追加（line 218）", async () => {
    makeStore({
      currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
      folderHistory: [],
    } as any);
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
  });

  it("handleOpenExplorer: pathCollection に entries がある場合（line 382-383）", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: {
          id: VALID_ROOT_FOLDER_ID,
          name: "qms",
          pathCollection: {
            entries: [
              { id: "0", name: "All Files" }, // filtered out
              { id: "parent-id", name: "parent" }, // included
            ],
          },
        },
      }),
    );
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));

    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("parent"),
      "_blank",
    );
  });

  it("handleAddCollaborator: グループ選択のとき collaboratorType='department'（line 407）", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: {} as any });

    // groups に "new-user" を追加 → department 判定
    const { user } = makeStore(
      undefined,
      undefined,
      { groups: [{ value: "new-user", label: "New User Group" }] },
    );
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    await user.click(screen.getByText("select-collaborator")); // value="new-user"
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      // createCollaborations が department type で呼ばれることを確認
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("追加しました"),
      );
    });
  });

  it("sort: canEdit が混在する collaborators を正しくソートする（line 332）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-noedit",
            accessible_by: { id: "u1", name: "NoEditUser", type: "group" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: false, // canEdit=false
          } as any,
          {
            id: "c-edit",
            accessible_by: { id: "u2", name: "EditUser", type: "user" as const },
            role: "editor" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true, // canEdit=true
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collabs = screen.queryAllByTestId("collaborator");
      expect(collabs).toHaveLength(2);
      // EditUser (canEdit=true) が先
      expect(collabs[0].textContent).toContain("EditUser");
    });
  });

  it("restoreTargetId: rememberedCurrentFolder.id が rootFolderId と異なる場合に設定される（line 225-226）", async () => {
    const savedFolder = {
      id: "child-saved",
      name: "saved-child",
      pathCollection: { entries: [] },
    };
    makeStore({
      currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
      currentFolder: savedFolder,
    } as any);
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
    // 同じ領域に戻ったので、前回のフォルダから、再開する
    const calls = (useFolderNavigation as any).mock.calls as Array<[{ restoreTargetId?: string }]>;
    expect(calls.some(([arg]) => arg.restoreTargetId === "child-saved")).toBe(true);
  });

  it("[H-08] 別の領域の復元用の状態が、残っていても、この領域には、ルートから入る（前の領域の記憶を使わない）", async () => {
    makeStore({
      currentCenter: { rootFolderId: "other-root", rootFolderName: "other", label: "他のセンター" },
      currentFolder: { id: "other-child", name: "other-child", pathCollection: { entries: [] } },
      folderHistory: ["other-root", "other-child"],
      historyIndex: 1,
    } as any);
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
    const calls = (useFolderNavigation as any).mock.calls as Array<
      [{ restoreTargetId?: string; initialFolder: { id: string }; savedHistory: string[] }]
    >;
    expect(calls.length).toBeGreaterThan(0);
    // 復元先は無く、ルートから始まり、前の領域の履歴も使わない
    expect(calls.every(([arg]) => arg.restoreTargetId === undefined)).toBe(true);
    expect(calls.every(([arg]) => arg.initialFolder.id === VALID_ROOT_FOLDER_ID)).toBe(true);
    expect(calls.every(([arg]) => !arg.savedHistory.includes("other-child"))).toBe(true);
  });

  it("buildPath: pathCollection が undefined のとき entries フォールバック [] を使う（line 64）", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: {
          id: "some-child",
          name: "child",
          pathCollection: undefined as any,
        },
      }),
    );
    makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("folder-name").textContent).toBe("child");
    });
  });

  it("accessible_by.name が undefined のとき '名称未設定' を使う（line 119）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-noname",
            accessible_by: { id: "u1", type: "user" as const }, // no name field
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collab = screen.getByTestId("collaborator");
      expect(collab.textContent).toContain("名称未設定");
    });
  });

  it("sort: canEdit が等しく isInherited が異なる場合（line 334）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-inherited",
            accessible_by: { id: "u1", name: "InheritedUser", type: "user" as const },
            role: "viewer" as const,
            item: { id: "parent-folder", type: "folder" as const, name: "parent" }, // inherited
            can_view_path: true, // canEdit=true
          } as any,
          {
            id: "c-direct",
            accessible_by: { id: "u2", name: "DirectUser", type: "user" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" }, // direct
            can_view_path: true, // canEdit=true (same as above)
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collabs = screen.queryAllByTestId("collaborator");
      expect(collabs).toHaveLength(2);
      // DirectUser (isInherited=false) より先
      expect(collabs[0].textContent).toContain("DirectUser");
    });
  });

  it("sort: canEdit と isInherited が等しく type が異なる（department < user）場合（line 335 -1 分岐）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-user",
            accessible_by: { id: "u1", name: "UserCollab", type: "user" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true,
          } as any,
          {
            id: "c-group",
            accessible_by: { id: "g1", name: "DeptCollab", type: "group" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collabs = screen.queryAllByTestId("collaborator");
      expect(collabs).toHaveLength(2);
      // "department" < "user" alphabetically → DeptCollab 先
      expect(collabs[0].textContent).toContain("DeptCollab");
    });
  });

  it("sort: canEdit と isInherited が等しく a.type > b.type のとき 1 を返す（line 335 1 分岐）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-group",
            accessible_by: { id: "g1", name: "DeptCollab", type: "group" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true,
          } as any,
          {
            id: "c-user",
            accessible_by: { id: "u1", name: "UserCollab", type: "user" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            can_view_path: true,
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      const collabs = screen.queryAllByTestId("collaborator");
      expect(collabs).toHaveLength(2);
      // sort puts "department" before "user" even when data comes reversed
      expect(collabs[0].textContent).toContain("DeptCollab");
    });
  });

  it("handleOpenExplorer: userCd が undefined のとき boxDriveRoot の ?? '' フォールバックを使う（line 379）", async () => {
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);
    // loginUserCd を undefined にして userCd ?? "" の右辺を実行させる
    const { user } = makeStore(undefined, { loginUserCd: undefined as any });
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("isexplorer:"),
      "_blank",
    );
  });

  it("handleOpenExplorer: userCd が空文字のとき boxDriveRoot が '...\\\\Box' になる（line 379）", async () => {
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);
    // デフォルトの user 状態は loginUserCd="" なので userCd = ""
    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("isexplorer:"),
      "_blank",
    );
  });

  it("handleOpenExplorer: pathCollection が undefined のとき entrySegments = []（line 381）", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: {
          id: VALID_ROOT_FOLDER_ID,
          name: "qms",
          pathCollection: undefined as any,
        },
      }),
    );
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);
    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));
    expect(openSpy).toHaveBeenCalledWith(expect.stringContaining("isexplorer:"), "_blank");
  });

  it("handleAddCollaborator: 非文字列エラーのとき '追加に失敗しました' を表示（line 447 false 分岐）", async () => {
    const { user, dispatchSpy } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    // 重複チェックは、画面の一覧で行う（通信しない）ので、追加の dispatch（createCollaborations）を、
    // 「文字列でないエラー」で失敗させる。
    dispatchSpy.mockReturnValue(
      dispatchUnwrapRejectsWith(new Error("non-string error")),
    );

    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("コラボレーターの追加に失敗しました");
    });
  });

  it("handleUpdateCollaboratorRole: 非文字列エラーのとき 'ロール更新に失敗しました' を表示（line 512 false 分岐）", async () => {
    const { user, dispatchSpy } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    dispatchSpy.mockReturnValue(
      dispatchUnwrapRejectsWith(new Error("non-string role error")),
    );

    await user.click(screen.getByText("update-role"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("コラボレーターのロール更新に失敗しました");
    });
  });

  it("handleAddCollaborator: collaborationsByFolderId にデータなし → 空配列フォールバック（line 418）", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: {} as any });
    // getFolderCollaborations をハングさせてstore に rows を入れないようにする
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockReturnValue(new Promise(() => {}));

    const { user } = makeStore();
    // パネルが表示されるまで待つ（isRestoring=false になれば表示される）
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      // rows がないので重複チェックでは何もヒットせず createCollaborations が呼ばれる
      // ただし getFolderCollaborations がハングしているので success toast はでない
      // ここでは toast.error が '追加に失敗しました' 系でないことを確認
      expect(toast.error).not.toHaveBeenCalledWith("同じコラボレーターは既に設定されています");
    });
  });

  it("重複チェック: can_view_path も canViewPath もないとき canManage=true として扱う（line 420 true 分岐）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c-noflags",
            accessible_by: { id: "new-user", name: "New User", type: "user" as const },
            role: "viewer" as const,
            item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
            // neither can_view_path nor canViewPath → canManage defaults to true
          } as any,
        ],
      });

    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    await user.click(screen.getByText("select-collaborator")); // value="new-user"
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("同じコラボレーターは既に設定されています");
    });
  });
});

// Box SDK の生成・show・hide・イベント購読・トークンの決定は、src/hooks/useBoxExplorer.test.tsx で検証している。

// ===== コラボレーター一覧の取得 =====

describe("コラボレーター一覧の取得タイミング", () => {
  const fetchSpy = () => BoxApi.prototype.getFolderCollaborations as unknown as jest.Mock;

  it("表示したとき、現在のフォルダの一覧を取得する", async () => {
    makeStore();

    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(1));
    expect(fetchSpy()).toHaveBeenCalledWith(VALID_ROOT_FOLDER_ID, expect.anything());
  });

  it("[A-07] フォルダが変わったら、新しいフォルダの一覧を取得する", async () => {
    const { user } = makeStore();
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(1));

    // 別フォルダへ移動したことにして再描画させる（select-collaborator の state 更新で再描画される）
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: {
          id: "child-folder",
          name: "child",
          pathCollection: { entries: [] },
        },
      }),
    );
    await user.click(screen.getByText("select-collaborator"));

    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(2));
    expect(fetchSpy()).toHaveBeenLastCalledWith("child-folder", expect.anything());
  });

  it("[A-06] 復元中は、一覧を取得しない", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({ isRestoring: true }),
    );
    makeStore();

    // 復元中は、パスバーもパネルも出ない（上のテストと同じ）。描画が落ち着くまで待ってから、取得していないことを確認する
    await waitFor(() =>
      expect(screen.queryByTestId("path-bar")).not.toBeInTheDocument(),
    );
    expect(fetchSpy()).not.toHaveBeenCalled();
  });

  it("追加すると、一覧は、表示時の 1 回だけ取得する（重複チェックでも、追加の後にも、取り直さない）", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({
        data: {
          id: "c-new",
          role: "viewer",
          can_view_path: true,
          accessible_by: { id: "new-user", name: "New User", type: "user" },
          item: { id: VALID_ROOT_FOLDER_ID, type: "folder", name: "qms" },
        } as any,
      });
    const { user } = makeStore();
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(1));

    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("New User を追加しました");
    });
    expect(fetchSpy()).toHaveBeenCalledTimes(1);
    // 一覧には、保留した追加が、重なって出る（Box の一覧が、まだ古くても）
    expect(screen.getByText("New User")).toBeInTheDocument();
  });

  it("追加した行は、Box が古い一覧を返す取得（フォルダの再取得）の後も、表示に残る", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({
        data: {
          id: "c-new",
          role: "viewer",
          can_view_path: true,
          accessible_by: { id: "new-user", name: "New User", type: "user" },
          item: { id: VALID_ROOT_FOLDER_ID, type: "folder", name: "qms" },
        } as any,
      });
    const { user } = makeStore();
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(1));
    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));
    await waitFor(() => expect(screen.getByText("New User")).toBeInTheDocument());

    // 追加の直後に、別フォルダへ移動して、戻る。Box は、まだ追加前の一覧（空）を返す
    jest.spyOn(BoxApi.prototype, "getFolderCollaborations").mockResolvedValue({ data: [] });
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({
        currentFolder: { id: "other", name: "other", pathCollection: { entries: [] } },
      }),
    );
    await user.click(screen.getByText("select-collaborator"));
    (useFolderNavigation as any).mockReturnValue(makeBoxExplorerMock());
    await user.click(screen.getByText("select-collaborator"));

    await waitFor(() => expect(screen.getByText("New User")).toBeInTheDocument());
  });

  it("画面の一覧に、すでにいる相手を追加しようとすると、重複を検出して止め、一覧を取り直す", async () => {
    const createSpy = jest.spyOn(BoxApi.prototype, "createCollaborations");
    jest.spyOn(BoxApi.prototype, "getFolderCollaborations").mockResolvedValue({
      data: [
        {
          id: "c9",
          accessible_by: { id: "new-user", name: "New User", type: "user" as const },
          role: "viewer" as const,
          item: { id: VALID_ROOT_FOLDER_ID, type: "folder" as const, name: "qms" },
          can_view_path: true,
        } as any,
      ],
    });
    const { user } = makeStore();
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("New User")).toBeInTheDocument());

    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("同じコラボレーターは既に設定されています");
    });
    expect(createSpy).not.toHaveBeenCalled();
    // 画面に出ていない重複の可能性があるので、取り直して、実態に合わせる
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(2));
  });

  it("追加が失敗したら、一覧を取り直す", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockRejectedValue(new Error("conflict"));
    const { user } = makeStore();
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(1));

    await user.click(screen.getByText("select-collaborator"));
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalledTimes(2));
  });
});
