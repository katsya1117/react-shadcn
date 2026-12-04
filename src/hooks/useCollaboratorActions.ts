import { useCallback, useState } from "react";
import { useSelector } from "react-redux";
import type { SingleValue } from "react-select";

import type {
  AutoCompleteData,
  CreateCollaborationsParams,
  GetFolderCollaborationsResponse,
} from "@/api";
import { toast } from "@/components/ui/sonner";
import { DEFAULT_ROLE } from "@/constants/ssConstants";
import { useAppDispatch } from "@/redux/hooks";
import { autoCompleteSelector } from "@/redux/slices/autoCompleteSlice";
import {
  createCollaborations,
  deleteCollaborations,
  ensureFolderCollaborations,
  getFolderCollaborations,
  updateCollaborations,
} from "@/redux/slices/ssSlice";
import type { Collaborator, RoleType } from "@/types/ss";
import {
  findDuplicateCollaboration,
  resolveCollaboratorType,
} from "@/pages/ssHelpers";

type UseCollaboratorActionsOptions = {
  /** 操作の対象フォルダ ID（いま開いているフォルダ） */
  currentFolderId: string;
};

/** 変更 1 件の流れ（API → 通知）を表す設定。 */
type MutationSpec = {
  /** mutation thunk の実行（API 1 回だけ）。失敗したら reject する。 */
  execute: () => Promise<unknown>;
  /** execute が失敗したときの通知文（引数は、reject された値） */
  errorMessage: (error: unknown) => string;
  successMessage: string;
  /** 成功したときに実行する後処理 */
  onSuccess?: () => void;
};

/**
 * 失敗の通知文を作る。「何に失敗したか」を先頭に置き、理由が文字列で取れれば、後ろに足す。
 * 理由は、thunk が rejectWithValue で返す文字列（`parseApiError` が作る。サーバーのエラー文か、「予期せぬエラーが発生しました。」）。
 */
const failureMessage = (action: string, reason: unknown) =>
  typeof reason === "string" && reason
    ? `${action}に失敗しました: ${reason}`
    : `${action}に失敗しました`;

/**
 * コラボレーターの追加・削除・ロール更新と、追加フォームの状態を扱うフック。
 *
 * 3 つの操作は、どれも「API を 1 回呼ぶ → 通知する」という同じ流れ（runMutation）。
 * 一覧の更新は、ここでは行わない。thunk が成功したときに、その応答の内容で、ssSlice が一覧を更新する。
 * 変更の直後に、一覧を取り直さないのは、Box が、変更の直後は、古い一覧を返すことがあり、
 * 更新した内容を、古い一覧で、上書きしてしまうため。
 */
export const useCollaboratorActions = ({
  currentFolderId,
}: UseCollaboratorActionsOptions) => {
  const dispatch = useAppDispatch();
  const groups = useSelector(autoCompleteSelector.groupsSelector());

  // ----- 追加フォームの状態 -----
  const [selectedCollaborator, setSelectedCollaborator] =
    useState<SingleValue<AutoCompleteData>>(null);
  const [selectedRole, setSelectedRole] = useState<RoleType>(DEFAULT_ROLE);

  const resetForm = useCallback(() => {
    setSelectedCollaborator(null);
    setSelectedRole(DEFAULT_ROLE);
  }, []);

  // フォルダが変わったら入力中のフォームをリセット。
  // effect ではなく、描画中に「前回のフォルダ ID」と比べて直す（React 公式の、props 変更で state を直す書き方）。
  // effect だと、古い入力が 1 回描画されてから消える。
  const [formFolderId, setFormFolderId] = useState(currentFolderId);
  if (formFolderId !== currentFolderId) {
    setFormFolderId(currentFolderId);
    resetForm();
  }

  // ----- 読み込み中の表示 -----
  // 実行中の操作が 1 件でもあれば、isMutating が true になる（画面は、読み込み中の表示を出し、ボタンを押せなくする）。
  // 真偽値ではなく「件数」で持つ理由: 操作が重なったとき（例: 削除 A の実行中に、削除 B を始めた）、
  // 真偽値だと、先に終わった A が false に戻して、B の実行中なのに表示が消えるため。
  // 件数なら、A が終わっても 1 件残るので、B が終わるまで消えない。
  const [runningCount, setRunningCount] = useState(0);
  const isMutating = runningCount > 0;

  /** 読み込み中の表示を出しながら、処理を実行する。失敗しても、必ず、件数を戻す。 */
  const runWithLoading = useCallback(async (task: () => Promise<void>) => {
    setRunningCount((count) => count + 1);
    try {
      await task();
    } finally {
      setRunningCount((count) => count - 1);
    }
  }, []);

  /** 鮮度に関係なく、いまのフォルダの一覧を取り直す。結果を待たない（失敗は、一覧の状態に出る）。 */
  const refreshList = useCallback(() => {
    void dispatch(
      getFolderCollaborations({ folderId: currentFolderId, force: true }),
    );
  }, [currentFolderId, dispatch]);

  // ----- 共通の流れ -----
  const runMutation = useCallback(
    async (spec: MutationSpec) => {
      try {
        await spec.execute();
      } catch (error) {
        toast.error(spec.errorMessage(error));
        // 失敗は、画面の一覧が実態とずれているサイン（他の管理者の変更を、まだ取得していないなど）。
        // 鮮度に関係なく取り直して、画面を実態に合わせる。
        refreshList();
        return;
      }

      toast.success(spec.successMessage);
      spec.onSuccess?.();
    },
    [refreshList],
  );

  // ----- 操作 -----
  const add = useCallback(async () => {
    if (!selectedCollaborator) return;

    const { collaboratorType, accessibleByType } = resolveCollaboratorType(
      groups,
      selectedCollaborator.value,
    );

    await runWithLoading(async () => {
      // 重複チェックには、新しい一覧が必要。最近取得した一覧なら、そのまま使い、古ければ取得する。
      // 閾値の間に、他の管理者が追加した人は検出できないが、その場合は Box が重複で失敗し、
      // runMutation が一覧を取り直すので、画面は実態に合う。
      let existingRows: GetFolderCollaborationsResponse[] | undefined;
      try {
        existingRows = await dispatch(
          ensureFolderCollaborations(currentFolderId),
        ).unwrap();
      } catch {
        toast.error("コラボレーター一覧の取得に失敗しました");
        return;
      }

      if (
        existingRows &&
        findDuplicateCollaboration(
          existingRows,
          selectedCollaborator.value,
          accessibleByType,
        )
      ) {
        toast.error("同じコラボレーターは既に設定されています");
        // 画面に出ていない重複の可能性があるので、取り直して実態に合わせる
        refreshList();
        return;
      }

      const params: CreateCollaborationsParams = {
        folderId: currentFolderId,
        collaboratorId: selectedCollaborator.value,
        collaboratorType,
        collaboratorName: selectedCollaborator.label,
        role: selectedRole,
        can_view_path: true,
      };

      await runMutation({
        execute: () => dispatch(createCollaborations(params)).unwrap(),
        errorMessage: (e) => failureMessage("コラボレーターの追加", e),
        successMessage: `${selectedCollaborator.label} を追加しました`,
        onSuccess: resetForm,
      });
    });
  }, [
    currentFolderId,
    dispatch,
    groups,
    resetForm,
    selectedCollaborator,
    selectedRole,
    refreshList,
    runMutation,
    runWithLoading,
  ]);

  const remove = useCallback(
    (collaborator: Collaborator) =>
      runWithLoading(() =>
        runMutation({
          // collaborator.id は collaboration レコードの ID（user/group ID ではない）。
          execute: () =>
            dispatch(
              deleteCollaborations({ collaborationId: collaborator.id }),
            ).unwrap(),
          errorMessage: (e) => failureMessage("コラボレーターの削除", e),
          successMessage: `${collaborator.name} を削除しました`,
        }),
      ),
    [dispatch, runMutation, runWithLoading],
  );

  const updateRole = useCallback(
    (collaborator: Collaborator, role: RoleType) =>
      runWithLoading(() =>
        runMutation({
          execute: () =>
            dispatch(
              updateCollaborations({
                collaborationId: collaborator.id,
                params: { role },
              }),
            ).unwrap(),
          errorMessage: (e) => failureMessage("コラボレーターのロール更新", e),
          successMessage: `${collaborator.name} のロールを更新しました`,
        }),
      ),
    [dispatch, runMutation, runWithLoading],
  );

  return {
    selectedCollaborator,
    selectedRole,
    setSelectedCollaborator,
    setSelectedRole,
    isMutating,
    add,
    remove,
    updateRole,
  };
};
