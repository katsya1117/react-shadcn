import { jest } from "@jest/globals";
import React from "react";
import { act, screen, waitFor } from "@testing-library/react";
import { Route, Routes, useNavigate, useParams } from "react-router";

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

// 管理者の確認（useAreaAdminGate）は、既定で "allowed" にする。確認そのものの検証は、下の「画面に入る（入口の判定）」と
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
    isListLoading,
    hasListError,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }: any) => (
    <div
      data-testid="collaboration-panel"
      data-list-loading={String(isListLoading)}
      data-list-error={String(hasListError)}
    >
      <span data-testid="folder-name">{folderName}</span>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {collaborators?.map((c: any, i: number) => (
        <span
          key={i}
          data-testid="collaborator"
          data-can-edit={String(c.collaborator.canEdit)}
          data-can-remove={String(c.canRemove)}
        >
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
import { ssActions, ssSliceReducer } from "@/redux/slices/ssSlice";
import { userSliceReducer } from "@/redux/slices/userSlice";
import { autoCompleteSliceReducer } from "@/redux/slices/autoCompleteSlice";
import { BoxApi } from "@/api";
import { toast } from "@/components/ui/sonner";
import type { FolderInfo } from "@/types/ss";

// useNavigate が返す関数。呼ばれた引数を確かめる
const navigate = jest.fn();
beforeEach(() => {
  navigate.mockClear();
  jest.mocked(useNavigate).mockReturnValue(navigate as never);
});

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

const makeStore = ({
  ss: ssPreload,
  user: userPreload,
  autoComplete: autoCompletePreload,
  ui = <SS />,
  router = true,
}: {
  ss?: Partial<ReturnType<typeof ssSliceReducer>>;
  user?: Partial<ReturnType<typeof userSliceReducer>>;
  autoComplete?: Partial<ReturnType<typeof autoCompleteSliceReducer>>;
  /** 描画する画面。Route を 2 つ以上置きたいとき（URL から folderId を取る、リダイレクト先を置く）だけ、Routes で包んだものを渡す */
  ui?: React.ReactElement;
  /** MemoryRouter で包むか（true）、開く URL を渡すか（{ initialEntries }） */
  router?: boolean | { initialEntries: string[] };
} = {}) => {
  const userBase = userSliceReducer(undefined, { type: "@@INIT" });
  const ssBase = ssSliceReducer(undefined, { type: "@@INIT" });
  const autoBase = autoCompleteSliceReducer(undefined, { type: "@@INIT" });

  return setupWithStore(ui, {
    router,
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
  (useFolderNavigation as any).mockReturnValue(makeBoxExplorerMock());
  jest
    .spyOn(BoxApi.prototype, "getFolderCollaborations")
    .mockResolvedValue({ data: [] });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});


// ===== 2.3 アクセス制御・7.1 初期化 =====

describe("画面に入る（入口の判定）", () => {
  const mockGate = (status: "checking" | "allowed" | "denied") =>
    (useAreaAdminGate as any).mockReturnValue(status);

  afterEach(() => {
    mockGate("allowed");
  });

  // folderId は、本物の useParams が URL から取る。リダイレクトされたら、ShareArea の目印の画面が出る
  beforeEach(() => {
    jest
      .mocked(useParams)
      .mockImplementation(
        jest.requireActual<typeof import("react-router")>("react-router").useParams,
      );
  });
  const entryUi = (
    <Routes>
      <Route path={UrlPath.ShareArea} element={<div>ShareArea</div>} />
      <Route path={UrlPath.SS} element={<SS />} />
    </Routes>
  );
  const validUrl = `${UrlPath.ShareArea}/${VALID_ROOT_FOLDER_ID}`;



  it("[EN-01] 許可されていない（無効な）folderId は ShareArea へリダイレクトする", () => {
    makeStore({ ui: entryUi, router: { initialEntries: [`${UrlPath.ShareArea}/invalid-id`] } });
    expect(screen.getByText("ShareArea")).toBeInTheDocument();
  });

  it("[EN-01] 有効な領域のフォルダ ID なら、コラボレーションパネルを表示する", async () => {
    makeStore({ ui: entryUi, router: { initialEntries: [validUrl] } });
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
  });

  it("[EN-02] 確認中は、SSContent を作らない（BoxManager・コラボレーションパネルも出ない）", () => {
    mockGate("checking");
    makeStore({ ui: entryUi, router: { initialEntries: [validUrl] } });
    expect(screen.queryByTestId("collaboration-panel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("box-manager")).not.toBeInTheDocument();
    expect(useFolderNavigation).not.toHaveBeenCalled();
  });

  it("[EN-04] 管理者でないときは、SSContent を作らず、ShareArea へ戻し、復元用の保存状態を破棄して通知する", async () => {
    mockGate("denied");
    const { store } = makeStore({
      ui: entryUi,
      router: { initialEntries: [validUrl] },
      ss: {
        currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
        currentFolder: { id: "child-1", name: "child" },
        folderHistory: [VALID_ROOT_FOLDER_ID, "child-1"],
        historyIndex: 1,
      } as any,
    });

    expect(screen.queryByTestId("collaboration-panel")).not.toBeInTheDocument();
    expect(useFolderNavigation).not.toHaveBeenCalled();
    expect(screen.getByText("ShareArea")).toBeInTheDocument();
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

  it("[H-04] 管理者と確認できたら、領域のルートフォルダ ID・名前・ラベルを保存して、SSContent を描画する", async () => {
    const { store } = makeStore({ ui: entryUi, router: { initialEntries: [validUrl] } });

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
      ui: entryUi,
      router: { initialEntries: [validUrl] },
      ss: {
        currentCenter: { rootFolderId: "other-root", rootFolderName: "other", label: "他のセンター" },
      } as any,
    });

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
    const { store } = makeStore({ ui: entryUi, router: { initialEntries: [validUrl] } });
    expect((store.getState() as any).ss.currentCenter).toBeUndefined();
  });

  it("[H-07] 管理者でないときは、保存してあった領域を破棄する", async () => {
    mockGate("denied");
    const { store } = makeStore({
      ui: entryUi,
      router: { initialEntries: [validUrl] },
      ss: {
        currentCenter: {
          rootFolderId: VALID_ROOT_FOLDER_ID,
          rootFolderName: "qms",
          label: "QMS事務局",
        },
      } as any,
    });

    await waitFor(() => {
      expect((store.getState() as any).ss.currentCenter).toBeUndefined();
    });
  });
});

// ===== 7.2 復元 =====

describe("復元（前回の場所から再開）", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[RS-04] 復元中は、パスバーとコラボレーションパネルを出さない（スケルトンにする）", async () => {
    (useFolderNavigation as any).mockReturnValue(
      makeBoxExplorerMock({ isRestoring: true }),
    );
    makeStore();
    // 画面（SSContent）が作られてから確かめる。作られる前は、何も出ていないので、「出ない」の確認が、そもそも成り立たない
    await waitFor(() => {
      expect(useFolderNavigation).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("path-bar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("collaboration-panel")).not.toBeInTheDocument();
    // 代わりに、スケルトンが出ている
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });

  it("[RS-04] 復元が終わったら、パスバーとコラボレーションパネルを表示する", async () => {
    makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("path-bar")).toBeInTheDocument();
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
  });

  it("[IN-01] 保存された履歴の先頭が、領域のルートでないとき、ルートを先頭に並べ替えて、画面を表示する", async () => {
    makeStore({
      ss: {
        currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
        folderHistory: ["other-folder", VALID_ROOT_FOLDER_ID],
      } as any,
    });
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
    // 領域のルートを先頭に並べ替え、ほかの履歴は、そのあとに残す
    const calls = (useFolderNavigation as any).mock.calls as Array<[{ savedHistory: string[] }]>;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(([arg]) => arg.savedHistory[0] === VALID_ROOT_FOLDER_ID)).toBe(true);
    expect(calls.at(-1)![0].savedHistory).toEqual([VALID_ROOT_FOLDER_ID, "other-folder"]);
  });

  it("[IN-01] 保存された履歴が空のとき、ルートだけの履歴にして、画面を表示する", async () => {
    makeStore({
      ss: {
        currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
        folderHistory: [],
      } as any,
    });
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
    // 履歴が空なら、領域のルートだけを入れる
    const calls = (useFolderNavigation as any).mock.calls as Array<[{ savedHistory: string[] }]>;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.at(-1)![0].savedHistory).toEqual([VALID_ROOT_FOLDER_ID]);
  });

  it("[RS-01] 前回のフォルダが領域のルートと違うとき、そのフォルダを復元先にする", async () => {
    const savedFolder = {
      id: "child-saved",
      name: "saved-child",
      pathCollection: { entries: [] },
    };
    makeStore({
      ss: {
        currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
        currentFolder: savedFolder,
      } as any,
    });
    await waitFor(() => {
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument();
    });
    // 同じ領域に戻ったので、前回のフォルダから、再開する
    const calls = (useFolderNavigation as any).mock.calls as Array<[{ restoreTargetId?: string }]>;
    expect(calls.some(([arg]) => arg.restoreTargetId === "child-saved")).toBe(true);
  });

  it("[IN-02] 保存された現在フォルダがあれば、それを初期の現在フォルダにする。無ければ、領域のルート（名前は空）にする", async () => {
    makeStore();
    await waitFor(() => expect(useFolderNavigation).toHaveBeenCalled());
    const first = (useFolderNavigation as any).mock.calls[0][0];
    expect(first.initialFolder).toEqual({
      id: VALID_ROOT_FOLDER_ID,
      name: "",
      pathCollection: { entries: [] },
    });

    jest.clearAllMocks();
    const saved = { id: "child-saved", name: "saved-child", pathCollection: { entries: [] } };
    makeStore({
      ss: {
        currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
        currentFolder: saved,
      } as any,
    });
    await waitFor(() => expect(useFolderNavigation).toHaveBeenCalled());
    expect((useFolderNavigation as any).mock.calls.at(-1)[0].initialFolder).toEqual(saved);
  });

  it("[IN-03] 保存された履歴の位置を、初期の位置にする。保存が無ければ 0", async () => {
    makeStore({
      ss: {
        currentCenter: { rootFolderId: VALID_ROOT_FOLDER_ID, rootFolderName: "qms", label: "QMS事務局" },
        folderHistory: [VALID_ROOT_FOLDER_ID, "child"],
        historyIndex: 1,
      } as any,
    });
    await waitFor(() => expect(useFolderNavigation).toHaveBeenCalled());
    expect((useFolderNavigation as any).mock.calls.at(-1)[0].savedIndex).toBe(1);
  });

  it("[H-08] 別の領域の復元用の状態が、残っていても、この領域には、ルートから入る（前の領域の記憶を使わない）", async () => {
    makeStore({
      ss: {
        currentCenter: { rootFolderId: "other-root", rootFolderName: "other", label: "他のセンター" },
        currentFolder: { id: "other-child", name: "other-child", pathCollection: { entries: [] } },
        folderHistory: ["other-root", "other-child"],
        historyIndex: 1,
      } as any,
    });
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
});

// ===== 7.3 フォルダの移動 =====

describe("フォルダの移動と、右カラムのフォルダ名", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[FM-02] 現在フォルダの ID が '0'（名前が空）のとき、右カラムのフォルダ名は「対象フォルダ」と表示する", async () => {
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

  it("[FM-01] パスの経路情報があるとき、右カラムに現在フォルダの名前を表示する", async () => {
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

  it("[FM-01] パスの経路情報が無いときも、右カラムに現在フォルダの名前を表示する", async () => {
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
});

// ===== 7.4 コラボレーター一覧（表示） =====

describe("コラボレーター一覧の表示", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[CL-12] 現在のフォルダに直接設定された行は、「継承」と表示しない", async () => {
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
      expect(collab.textContent).toContain("DirectUser");
      expect(collab.textContent).not.toContain("inherited");
    });
  });

  it("[CL-12] 別のフォルダに設定された行は、「継承」と表示する", async () => {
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
      expect(collab.textContent).toContain("InheritedGroup");
      expect(collab.textContent).toContain("(inherited)");
      // can_view_path が false の行は、管理対象ではない（編集も削除もできない）
      expect(collab).toHaveAttribute("data-can-edit", "false");
      expect(collab).toHaveAttribute("data-can-remove", "false");
    });
  });

  it("[CL-12] 設定元の情報が無い行は、「継承」と表示しない（直接設定として扱う）", async () => {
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
      expect(collab.textContent).toContain("NoItemUser");
      expect(collab.textContent).not.toContain("inherited");
    });
  });

  it("[CL-14] 経路の閲覧可否が canViewPath の表記でも、その値に従う（false なら、編集できない行として表示する）", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockResolvedValue({
        data: [
          {
            id: "c4",
            accessible_by: { id: "u3", name: "CamelUser", type: "user" as const },
            role: "viewer" as const,
            canViewPath: false, // 既定値（true）と区別するため、false にする
          } as any,
        ],
      });
    const { user } = makeStore();
    await waitFor(() => {
      expect(screen.getByTestId("collaborator")).toHaveAttribute("data-can-edit", "false");
    });
  });

  it("[CL-14] 経路の閲覧可否の情報が無い行は、編集できる行として表示する", async () => {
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
      expect(screen.getByTestId("collaborator")).toHaveAttribute("data-can-edit", "true");
    });
  });

  it("[CL-13] 継承元が現在フォルダの親にあたる行は、「継承」と、継承元のパスを表示する", async () => {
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
      expect(spans).toHaveLength(1);
      expect(spans[0].textContent).toContain("(inherited)");
      // 継承元のパスは、\share\ + 継承元までの経路（ルート「All Files」は含めない）
      expect(spans[0].textContent).toContain("[\\share\\parent]");
    });
  });

  it("[CL-10] 相手の名前が無い行は、「名称未設定」と表示する", async () => {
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

  it("[CL-15] 並び順: 編集可の行を、編集不可の行より先に並べる", async () => {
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

  it("[CL-15] 並び順: 編集可かどうかが同じなら、直接設定の行を、継承の行より先に並べる", async () => {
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

  it("[CL-15] 並び順: それも同じなら、部署（department）の行を、個人（user）の行より先に並べる（取得した順が、個人、部署のとき）", async () => {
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

  it("[CL-15] 並び順: それも同じなら、部署（department）の行を、個人（user）の行より先に並べる（取得した順が、部署、個人のとき）", async () => {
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
});

// ===== 7.4 コラボレーター一覧（取得） =====

describe("コラボレーター一覧の取得タイミング", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  const fetchSpy = () => BoxApi.prototype.getFolderCollaborations as unknown as jest.Mock;

  it("[CL-01] 表示したとき、現在のフォルダの一覧を取得する", async () => {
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

  it("[CL-04] 追加すると、一覧は、表示時の 1 回だけ取得する（重複チェックでも、追加の後にも、取り直さない）", async () => {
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

  it("[CL-04] 追加した行は、Box が古い一覧を返す取得（フォルダの再取得）の後も、表示に残る", async () => {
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

  it("[CL-03] 画面の一覧に、すでにいる相手を追加しようとすると、重複を検出して止め、一覧を取り直す", async () => {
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

  it("[CL-03] 追加が失敗したら、一覧を取り直す", async () => {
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

  it("[CL-06] 一覧の取得に失敗したら、エラーを通知する", async () => {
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

// ===== 7.4 コラボレーター一覧（取得中・失敗・0 件の判定） =====

describe("コラボレーター一覧の状態の判定", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  const panel = () => screen.getByTestId("collaboration-panel");
  const listState = () => ({
    loading: panel().getAttribute("data-list-loading"),
    error: panel().getAttribute("data-list-error"),
  });

  it("[CL-05] 取得が終わるまでは、取得中として渡し、空やエラーとは扱わない", async () => {
    let resolve!: (v: { data: never[] }) => void;
    jest.spyOn(BoxApi.prototype, "getFolderCollaborations").mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }) as never,
    );
    makeStore();

    expect(listState()).toEqual({ loading: "true", error: "false" });

    resolve({ data: [] });
    await waitFor(() => expect(listState().loading).toBe("false"));
  });

  it("[CL-06] 取得に失敗して一覧が無いときは、取得中でも空でもなく、エラーとして渡す", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockRejectedValue(new Error("fetch fail"));
    makeStore();

    await waitFor(() =>
      expect(listState()).toEqual({ loading: "false", error: "true" }),
    );
  });

  it("[CL-06] 取得に失敗しても、前に取得した一覧があれば、エラーにせず、その一覧を出す", async () => {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockRejectedValue(new Error("fetch fail"));
    makeStore({
      ss: {
        collaborationsByFolderId: {
          [VALID_ROOT_FOLDER_ID]: {
            items: [
              {
                id: "c1",
                role: "viewer",
                can_view_path: true,
                accessible_by: { id: "u1", name: "Old User", type: "user" },
                item: { id: VALID_ROOT_FOLDER_ID, type: "folder", name: "qms" },
              } as any,
            ],
            status: "succeeded",
          },
        } as any,
      },
    });

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(listState()).toEqual({ loading: "false", error: "false" });
    expect(screen.getByText("Old User")).toBeInTheDocument();
  });

  it("[CL-07] 取得できて 0 件のときは、取得中でもエラーでもなく、空として渡す", async () => {
    makeStore();

    await waitFor(() =>
      expect(listState()).toEqual({ loading: "false", error: "false" }),
    );
    expect(screen.queryAllByTestId("collaborator")).toHaveLength(0);
  });
});

// ===== 7.9 「ShareArea に戻る」 =====

describe("「ShareArea に戻る」", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[SB-01] 押すと、領域の現在フォルダと履歴を破棄し、ShareArea 画面へ移動する", async () => {
    const { user, store } = makeStore();
    // 画面に入ると、領域の切り替えで保存が空になるので、入った後に、保存された状態を作る
    act(() => {
      store.dispatch(
        ssActions.setCurrentFolder({ id: "child", name: "child" } as FolderInfo),
      );
      store.dispatch(
        ssActions.setFolderHistory({ history: [VALID_ROOT_FOLDER_ID, "child"], index: 1 }),
      );
    });
    expect((store.getState() as any).ss.folderHistory).toHaveLength(2);

    await user.click(screen.getByText("ShareArea に戻る"));

    const ss = (store.getState() as any).ss;
    expect(ss.currentFolder).toBeUndefined();
    expect(ss.folderHistory).toEqual([]);
    expect(ss.historyIndex).toBe(0);
    expect(navigate).toHaveBeenCalledWith(UrlPath.ShareArea);
  });

  it("[SB-02] 押した後は、一覧があっても取得中として渡し、空やエラーを見せない", async () => {
    const { user } = makeStore({
      ss: {
        collaborationsByFolderId: {
          [VALID_ROOT_FOLDER_ID]: {
            items: [
              {
                id: "c1",
                role: "viewer",
                can_view_path: true,
                accessible_by: { id: "u1", name: "User1", type: "user" },
                item: { id: VALID_ROOT_FOLDER_ID, type: "folder", name: "qms" },
              } as any,
            ],
            status: "succeeded",
          },
        } as any,
      },
    });
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toHaveAttribute(
        "data-list-loading",
        "false",
      ),
    );

    await user.click(screen.getByText("ShareArea に戻る"));

    expect(screen.getByTestId("collaboration-panel")).toHaveAttribute(
      "data-list-loading",
      "true",
    );
    expect(screen.getByTestId("collaboration-panel")).toHaveAttribute(
      "data-list-error",
      "false",
    );
  });
});

// ===== 7.5 コラボレーターの追加 =====

describe("コラボレーターの追加", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[AD-01] 追加する相手を選んでいないとき、追加ボタンを押しても何も起きない", async () => {
    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("add-collaborator"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("[AD-03] すでにいる相手を追加しようとすると、重複としてエラーを通知する", async () => {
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

  it("[AD-04] 追加に成功したら、成功を通知する", async () => {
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

  it("[AD-05] 追加に失敗したら、エラーの内容を通知する", async () => {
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

  it("[AD-04] グループ（部署）を選んで追加すると、部署（department）として登録し、成功を通知する", async () => {
    const createSpy = jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: {} as any });

    // groups に "new-user" を追加 → department 判定
    const { user } = makeStore({ autoComplete: { groups: [{ value: "new-user", label: "New User Group" }] } });
    await waitFor(() =>
      expect(screen.getByTestId("collaboration-panel")).toBeInTheDocument(),
    );

    await user.click(screen.getByText("select-collaborator")); // value="new-user"
    await user.click(screen.getByText("add-collaborator"));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("追加しました"),
      );
    });
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        collaboratorId: "new-user",
        collaboratorType: "department",
      }),
      expect.anything(),
    );
  });

  it("[AD-05] 追加の失敗に、理由の文字列が無いとき、「コラボレーターの追加に失敗しました」を通知する", async () => {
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

  it("[AD-03] 一覧が未取得のとき、重複チェックを飛ばして、追加を実行する", async () => {
    const createSpy = jest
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
      // 一覧が無いので、重複チェックでは何も見つからず、追加の通信まで進む
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
    expect(toast.error).not.toHaveBeenCalledWith("同じコラボレーターは既に設定されています");
  });

  it("[AD-03] 経路の閲覧可否の情報が無い行も、重複チェックの対象にする", async () => {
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

// ===== 7.6 ロール変更 =====

describe("コラボレーターのロール変更", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[RL-03] ロール変更に成功したら、成功を通知する", async () => {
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

  it("[RL-04] ロール変更に失敗したら、エラーの内容を通知する", async () => {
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

  it("[RL-04] ロール変更の失敗に、理由の文字列が無いとき、「コラボレーターのロール更新に失敗しました」を通知する", async () => {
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
});

// ===== 7.7 コラボレーターの削除 =====

describe("コラボレーターの削除", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[RM-03] 削除に成功したら、成功を通知する", async () => {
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

  it("[RM-04] 削除に失敗したら、エラーを通知する", async () => {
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
});

// ===== 7.8 パスバー =====

describe("パスバー", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[PB-04] コピーに成功したら、クリップボードに書き込み、成功を通知する", async () => {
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

  it("[PB-04] コピーに失敗したら、エラーを通知する", async () => {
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

  it("[PB-05] Web Box で開くと、app.box.com のフォルダの URL を、新しいタブで開く", async () => {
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

  it("[PB-06] Box Drive で開くと、C:\\Users\\{ユーザーID}\\Box\\{フォルダ名} を isexplorer: の URI にして開く", async () => {
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);

    const { user } = makeStore({ user: { loginUserCd: "u001" } });
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));

    expect(openSpy).toHaveBeenCalledWith(
      "isexplorer:" + encodeURIComponent("C:\\Users\\u001\\Box\\qms"),
      "_blank",
    );
  });

  it("[PB-06] Box Drive のパスに、ルート（All Files）を除いた経路を含める", async () => {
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

    const { user } = makeStore({ user: { loginUserCd: "u001" } });
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));

    expect(openSpy).toHaveBeenCalledWith(
      "isexplorer:" + encodeURIComponent("C:\\Users\\u001\\Box\\parent\\qms"),
      "_blank",
    );
  });

  it("[PB-06] ユーザー ID が無い（undefined）とき、ユーザー名の部分を空にしたパスで開く（現状の動き）", async () => {
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);
    // loginUserCd を undefined にして userCd ?? "" の右辺を実行させる
    const { user } = makeStore({ user: { loginUserCd: undefined as any } });
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));
    expect(openSpy).toHaveBeenCalledWith(
      "isexplorer:" + encodeURIComponent("C:\\Users\\\\Box\\qms"),
      "_blank",
    );
  });

  it("[PB-06] ユーザー ID が空文字のとき、ユーザー名の部分を空にしたパスで開く（現状の動き）", async () => {
    const openSpy = jest.spyOn(window, "open").mockImplementation(() => null);
    // デフォルトの user 状態は loginUserCd="" なので userCd = ""
    const { user } = makeStore();
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));
    expect(openSpy).toHaveBeenCalledWith(
      "isexplorer:" + encodeURIComponent("C:\\Users\\\\Box\\qms"),
      "_blank",
    );
  });

  it("[PB-06] 経路の情報が無いとき、Box Drive のパスは、ユーザーの Box 直下に現在のフォルダ名だけを付ける", async () => {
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
    const { user } = makeStore({ user: { loginUserCd: "u001" } });
    await waitFor(() =>
      expect(screen.getByTestId("path-bar")).toBeInTheDocument(),
    );
    await user.click(screen.getByText("open-explorer"));
    expect(openSpy).toHaveBeenCalledWith(
      "isexplorer:" + encodeURIComponent("C:\\Users\\u001\\Box\\qms"),
      "_blank",
    );
  });
});

// ===== 7.10 Box のアクセストークン・8 表示状態 =====

describe("Box の表示とスケルトン", () => {
  beforeEach(() => {
    jest.mocked(useParams).mockReturnValue({ rootFolderId: VALID_ROOT_FOLDER_ID });
  });

  it("[ST-01] アクセストークンが無いとき、「Box に接続中...」を表示する", async () => {
    makeStore();
    await waitFor(() => {
      expect(screen.getByText("Box に接続中...")).toBeInTheDocument();
    });
  });

  it("[ST-02] 開発用トークン（localStorage の box_dev_token）があれば、それを使って Box を表示する", async () => {
    const mockShow = jest.fn();
    (window as any).Box = {
      ContentExplorer: class {
        show = mockShow;
        addListener = jest.fn();
        removeAllListeners = jest.fn();
      },
    };
    localStorage.setItem("box_dev_token", "local-token");

    makeStore({ user: { isLogin: true } });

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

  it("[ST-02] アクセストークンがあるとき、Box の表示領域を出す", async () => {
    makeStore({
      user: {
        isLogin: true,
        box: {
          boxAccountId: "acc1",
          token: { accessToken: "test-token" } as any,
          tokenDt: Date.now(),
        },
      },
    });
    await waitFor(() => {
      expect(document.querySelector(".box-container")).toBeInTheDocument();
    });
  });

  it("[RS-04] パスバーのスケルトンを表示できる", () => {
    const { container } = setup(<PathBarSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });

  it("[RS-04] 復元中のエクスプローラのスケルトンを表示できる", () => {
    const { container } = setup(<ExplorerRestoreSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });

  it("[CL-05] コラボレーションパネルのスケルトンを表示できる", () => {
    const { container } = setup(<CollaborationPanelSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });
});

// Box SDK の生成・show・hide・イベント購読・トークンの決定は、src/hooks/useBoxExplorer.test.tsx で検証している。
