import { jest } from "@jest/globals";
import { AxiosError } from "axios";
import type { ReactNode } from "react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { act, renderHook } from "@testing-library/react";

import { BoxApi, type GetFolderCollaborationsResponse } from "@/api";
import { toast } from "@/components/ui/sonner";
import { autoCompleteSliceReducer } from "@/redux/slices/autoCompleteSlice";
import { ssSliceReducer } from "@/redux/slices/ssSlice";
import type { Collaborator } from "@/types/ss";
import { useCollaboratorActions } from "./useCollaboratorActions";

jest.mock("@/components/ui/sonner");

// コラボレーターの追加・削除・ロール更新（useCollaboratorActions）の検証。
// Box API をスパイで差し替え、「API → 通知」の流れ（変更の後に、一覧を取り直さないこと）と、実行中フラグ・フォームの状態を確認する。
// 画面（SS）を経由しないので、パネルのスタブやルーターは要らない。

const FOLDER_ID = "f1";

const makeWrapper = (groups: { label: string; value: string }[] = []) => {
  const store = configureStore({
    reducer: { ss: ssSliceReducer, autoComplete: autoCompleteSliceReducer },
    preloadedState: {
      ss: ssSliceReducer(undefined, { type: "@@INIT" }),
      autoComplete: {
        ...autoCompleteSliceReducer(undefined, { type: "@@INIT" }),
        groups,
      },
    },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  return Wrapper;
};

const collaborator: Collaborator = {
  id: "c1",
  name: "User1",
  type: "user",
  role: "viewer",
  canEdit: true,
  sourceFolderId: FOLDER_ID,
};

const setupHook = (
  options: {
    folderId?: string;
    groups?: { label: string; value: string }[];
    /** 画面に出ている一覧（保留した変更を重ねたもの）。既定は、まだ誰もいない一覧 */
    currentRows?: GetFolderCollaborationsResponse[];
  } = {},
) => {
  const hook = renderHook(
    ({ folderId }: { folderId: string }) =>
      useCollaboratorActions({
        currentFolderId: folderId,
        currentRows: "currentRows" in options ? options.currentRows : [],
      }),
    {
      wrapper: makeWrapper(options.groups),
      initialProps: { folderId: options.folderId ?? FOLDER_ID },
    },
  );
  return hook;
};

const selectNewUser = (result: ReturnType<typeof setupHook>["result"]) =>
  act(() => {
    result.current.setSelectedCollaborator({ value: "new-user", label: "New User" });
  });

beforeEach(() => {
  jest
    .spyOn(BoxApi.prototype, "getFolderCollaborations")
    .mockResolvedValue({ data: [] });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe("useCollaboratorActions: 追加", () => {
  it("[AD-01] 相手が未選択なら、何もしない", async () => {
    const { result } = setupHook();
    await act(() => result.current.add());
    expect(toast.error).not.toHaveBeenCalled();
    expect(BoxApi.prototype.getFolderCollaborations).not.toHaveBeenCalled();
  });

  it("[AD-04] 成功したら、通知し、フォームを初期値に戻す。変更の後に、一覧は取り直さない", async () => {
    const create = jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: {} as never });
    const { result } = setupHook();
    selectNewUser(result);
    act(() => result.current.setSelectedRole("editor"));

    await act(() => result.current.add());

    expect(create).toHaveBeenCalledTimes(1);
    // 一覧は、取得しない（重複チェックは、画面の一覧で行い、変更の後にも、取り直さない）
    expect(BoxApi.prototype.getFolderCollaborations).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("New User を追加しました");
    expect(result.current.selectedCollaborator).toBeNull();
    expect(result.current.selectedRole).toBe("viewer");
  });

  it("[AD-04] グループから選んだ相手は、department として登録する", async () => {
    const create = jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: {} as never });
    const { result } = setupHook({ groups: [{ label: "Team", value: "g1" }] });
    act(() => {
      result.current.setSelectedCollaborator({ value: "g1", label: "Team" });
    });

    await act(() => result.current.add());

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        collaboratorId: "g1",
        collaboratorType: "department",
        can_view_path: true,
      }),
      expect.anything(), // リクエストのオプション（ヘッダ）
    );
  });

  it("[B-07] すでに設定済みの相手なら、通知だけ出して登録せず、一覧を取り直す", async () => {
    const create = jest.spyOn(BoxApi.prototype, "createCollaborations");
    const { result } = setupHook({
      currentRows: [
        {
          id: "c-exist",
          accessible_by: { id: "new-user", name: "New User", type: "user" },
          role: "viewer",
          can_view_path: true,
        } as never,
      ],
    });
    selectNewUser(result);

    await act(() => result.current.add());

    expect(toast.error).toHaveBeenCalledWith("同じコラボレーターは既に設定されています");
    expect(create).not.toHaveBeenCalled();
    // 画面に出ていない重複の可能性があるので、取り直して実態に合わせる
    expect(BoxApi.prototype.getFolderCollaborations).toHaveBeenCalledTimes(1);
    expect(BoxApi.prototype.getFolderCollaborations).toHaveBeenCalledWith(FOLDER_ID, expect.anything());
    // 失敗したときは、入力を残す（やり直せるように）
    expect(result.current.selectedCollaborator).not.toBeNull();
  });

  it("[B-08] 一覧が未取得なら、重複チェックを行わず、追加を実行する（サーバーが、最終的に判定する）", async () => {
    const create = jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockResolvedValue({ data: {} as never });
    const { result } = setupHook({ currentRows: undefined });
    selectNewUser(result);

    await act(() => result.current.add());

    expect(create).toHaveBeenCalledTimes(1);
    expect(BoxApi.prototype.getFolderCollaborations).not.toHaveBeenCalled();
  });

  it("[B-09] 追加が失敗したら、通知して、入力を残し、一覧を取り直す", async () => {
    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockRejectedValue(new Error("create fail"));
    const { result } = setupHook();
    selectNewUser(result);

    await act(() => result.current.add());

    expect(toast.error).toHaveBeenCalledWith(
      "コラボレーターの追加に失敗しました: 予期せぬエラーが発生しました。",
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.selectedCollaborator).not.toBeNull();
    // 失敗は、画面の一覧が、実態とずれているサインなので、取り直す
    expect(BoxApi.prototype.getFolderCollaborations).toHaveBeenCalledTimes(1);
  });

  it("[AD-05] サーバーが返したエラーの文（title 形式）は、理由として通知に添える", async () => {
    const serverError = new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
      status: 403,
      data: { title: "権限がありません", errors: [{ message: "このフォルダは変更できません" }] },
    } as never);
    jest.spyOn(BoxApi.prototype, "createCollaborations").mockRejectedValue(serverError);
    const { result } = setupHook();
    selectNewUser(result);

    await act(() => result.current.add());

    expect(toast.error).toHaveBeenCalledWith(
      "コラボレーターの追加に失敗しました: 権限がありません\nこのフォルダは変更できません",
    );
  });

});

describe("useCollaboratorActions: 削除", () => {
  it("[RM-03] 成功したら、通知する。変更の後に、一覧は取り直さない", async () => {
    const del = jest
      .spyOn(BoxApi.prototype, "deleteCollaborations")
      .mockResolvedValue({ data: true });
    const { result } = setupHook();

    await act(() => result.current.remove(collaborator));

    expect(del).toHaveBeenCalledTimes(1);
    expect(BoxApi.prototype.getFolderCollaborations).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("User1 を削除しました");
  });

  it("[C-12] 削除が失敗したら、「何に失敗したか」に理由を添えて通知し、一覧を取り直す", async () => {
    jest
      .spyOn(BoxApi.prototype, "deleteCollaborations")
      .mockRejectedValue(new Error("delete fail"));
    const { result } = setupHook();

    await act(() => result.current.remove(collaborator));

    expect(toast.error).toHaveBeenCalledWith(
      "コラボレーターの削除に失敗しました: 予期せぬエラーが発生しました。",
    );
    expect(BoxApi.prototype.getFolderCollaborations).toHaveBeenCalledTimes(1);
  });

});

describe("useCollaboratorActions: ロール更新", () => {
  it("[RL-03] 成功したら、通知する。変更の後に、一覧は取り直さない", async () => {
    const update = jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockResolvedValue({ data: {} as never });
    const { result } = setupHook();

    await act(() => result.current.updateRole(collaborator, "editor"));

    expect(update).toHaveBeenCalledTimes(1);
    expect(BoxApi.prototype.getFolderCollaborations).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("User1 のロールを更新しました");
  });

  it("[D-08] ロール変更が失敗したら、通知し、一覧を取り直す", async () => {
    jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockRejectedValue(new Error("update fail"));
    const { result } = setupHook();

    await act(() => result.current.updateRole(collaborator, "editor"));

    expect(toast.error).toHaveBeenCalledWith(
      "コラボレーターのロール更新に失敗しました: 予期せぬエラーが発生しました。",
    );
    expect(BoxApi.prototype.getFolderCollaborations).toHaveBeenCalledTimes(1);
  });

});

describe("useCollaboratorActions: 実行中フラグ", () => {
  it("[H-01] 操作の実行中は true、終わると false に戻る", async () => {
    let resolveDelete!: (v: { data: boolean }) => void;
    jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockReturnValue(
      new Promise((r) => {
        resolveDelete = r;
      }),
    );
    const { result } = setupHook();
    expect(result.current.isMutating).toBe(false);

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.remove(collaborator);
    });
    expect(result.current.isMutating).toBe(true);

    await act(async () => {
      resolveDelete({ data: true });
      await pending;
    });
    expect(result.current.isMutating).toBe(false);
  });

  it("[H-02] 操作が重なったら、最後の 1 件が終わるまで true のまま", async () => {
    const resolvers: Array<(v: { data: boolean }) => void> = [];
    jest.spyOn(BoxApi.prototype, "deleteCollaborations").mockImplementation(
      () =>
        new Promise((r) => {
          resolvers.push(r);
        }),
    );
    const { result } = setupHook();

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.remove(collaborator);
      second = result.current.remove({ ...collaborator, id: "c2" });
    });

    await act(async () => {
      resolvers[0]({ data: true });
      await first;
    });
    expect(result.current.isMutating).toBe(true);

    await act(async () => {
      resolvers[1]({ data: true });
      await second;
    });
    expect(result.current.isMutating).toBe(false);
  });
});

describe("useCollaboratorActions: フォーム", () => {
  it("[H-03] フォルダが変わったら、入力中の内容を初期値に戻す", () => {
    const { result, rerender } = setupHook();
    selectNewUser(result);
    act(() => result.current.setSelectedRole("editor"));
    expect(result.current.selectedCollaborator).not.toBeNull();

    rerender({ folderId: "f2" });

    expect(result.current.selectedCollaborator).toBeNull();
    expect(result.current.selectedRole).toBe("viewer");
  });

  it("[AD-07] 同じフォルダのまま再描画しても、入力は消えない", () => {
    const { result, rerender } = setupHook();
    selectNewUser(result);

    rerender({ folderId: FOLDER_ID });

    expect(result.current.selectedCollaborator).not.toBeNull();
  });
});
