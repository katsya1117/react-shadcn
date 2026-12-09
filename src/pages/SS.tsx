import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { useSelector } from "react-redux";

import { Layout } from "@/components/layout/Layout";
import { BoxManager } from "@/components/common/BoxManager/BoxManager";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  getFolderCollaborations,
  ssActions,
  ssSelector,
} from "@/redux/slices/ssSlice";
import { userSelector } from "@/redux/slices/userSlice";
import { CollaborationPanel } from "@/components/ss/CollaborationPanel";
import { useAreaAdminGate } from "@/hooks/useAreaAdminGate";
import { useCollaboratorActions } from "@/hooks/useCollaboratorActions";
import { PathBar } from "@/components/ss/PathBar";
import { LoadingOverlay } from "@/components/common/LoadingOverlay";
import { useBoxExplorer } from "@/hooks/useBoxExplorer";
import { useAppDispatch } from "@/redux/hooks";
import { UrlPath } from "@/constants/UrlPath";
import { SHARE_AREAS } from "@/config/shareAreaConfig";
import type { CollaborationListItem, FolderInfo } from "@/types/ss";
import {
  buildPath,
  buildSourcePathByFolderId,
  isShareAreaRouteFolderId,
  toCollaborationListItem,
} from "@/pages/ssHelpers";

// ===== Skeletons（コンポーネント外に切り出し、必要に応じて他から再利用できるよう named export） =====

export const PathBarSkeleton = () => (
  <div className="flex flex-col gap-3">
    <div className="space-y-1">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-8 w-full rounded-lg" />
    </div>
    <div className="flex items-center justify-end gap-2">
      <Skeleton className="h-8 w-8 rounded-lg" />
      <Skeleton className="h-8 w-8 rounded-lg" />
      <Skeleton className="h-8 w-8 rounded-lg" />
    </div>
  </div>
);

export const ExplorerRestoreSkeleton = () => (
  <div className="absolute inset-0 z-10 flex flex-col gap-3 bg-background/92 p-4 backdrop-blur-xs">
    <Skeleton className="h-4 w-36" />
    <Skeleton className="h-9 w-full rounded-lg" />
    <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <Skeleton key={index} className="rounded-xl" />
      ))}
    </div>
  </div>
);

export const CollaborationPanelSkeleton = () => (
  <div className="flex h-full flex-col gap-4 rounded-xl border bg-background p-4">
    <Skeleton className="h-6 w-32" />
    <Skeleton className="h-9 w-full" />
    <div className="flex justify-end">
      <Skeleton className="h-9 w-28" />
    </div>
    <Skeleton className="h-px w-full" />
    <div className="flex-1 space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={index} className="h-12 w-full rounded-lg" />
      ))}
    </div>
  </div>
);

// =================================================================================================

/** 管理者の確認中に出す表示（Layout 付き。SSContent は、まだ作らない） */
const SSGateSkeleton = () => (
  <Layout fluid>
    <div className="space-y-3 p-4" aria-busy="true">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  </Layout>
);

type SSContentProps = {
  rootFolderId: string;
  /** ShareArea で選択された領域の表示名（例: "JCLGD1SWDV"）。Layout のサブタイトルに使う。 */
  areaFolderName: string;
};

const SSContent = ({ rootFolderId, areaFolderName }: SSContentProps) => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  // 「ShareArea に戻る」を押して、画面を離れる途中か
  const [isLeaving, setIsLeaving] = useState(false);

  // ----- Selectors -----
  const userCd = useSelector(userSelector.loginUserCdSelector());
  // 復元用の保存状態は、現在の領域の分だけ（別の領域に切り替わると、破棄される。入口の SS が、領域の保存を待ってから、
  // SSContent を描画するので、ここで読むのは、この領域の分だけ）
  const rememberedCurrentFolder = useSelector(ssSelector.currentFolderSelector());
  const savedFolderHistory = useSelector(ssSelector.folderHistorySelector());
  const savedHistoryIndex = useSelector(ssSelector.historyIndexSelector());

  // ----- 初期値（Redux から復元） -----
  const initialFolder = useMemo<FolderInfo>(
    () =>
      rememberedCurrentFolder ?? {
        id: rootFolderId,
        name: "",
        pathCollection: { entries: [] },
      },
    [rememberedCurrentFolder, rootFolderId],
  );

  const initialHistory = useMemo(() => {
    let history = savedFolderHistory.filter(Boolean);
    if (history.length === 0 || history[0] !== rootFolderId) {
      history = [rootFolderId, ...history.filter((id) => id !== rootFolderId)];
    }
    return history;
  }, [rootFolderId, savedFolderHistory]);

  // ルートと違うフォルダで離脱していたら「復元先」として渡す
  const restoreTargetId =
    rememberedCurrentFolder && rememberedCurrentFolder.id !== rootFolderId
      ? rememberedCurrentFolder.id
      : undefined;

  // ----- Box の Explorer の表示と、フォルダ移動の状態（hook） -----
  const {
    currentFolder,
    isRestoring,
    canGoBack,
    canGoForward,
    handleGoBack,
    handleGoForward,
    hasBoxToken,
  } = useBoxExplorer({
    rootFolderId,
    initialFolder,
    savedHistory: initialHistory,
    savedIndex: savedHistoryIndex,
    restoreTargetId,
  });

  // [FILE-COLLAB] 1/4: ファイルをコラボレーション対象にする機能（未使用・保留）。（3/4・4/4 は src/hooks/useBoxExplorer.ts にある）
  // 「…」メニューの独自項目（itemActions）で選んだファイルを、コラボレーションの操作対象にする。
  // 未選択のときは、従来どおり「今開いているフォルダ」が対象。設計は docs/spec-box-token-downscope.md の §7。
  // 有効にするときは、[FILE-COLLAB] 1/4〜4/4 のコメントアウトを全て外す（useBoxExplorer に、選んだファイルを渡す口が要る）。
  // 注意: コラボレーションの thunk・API は、フォルダ ID 前提。ファイル対応（{ type, id } への拡張）が別途要る。
  // const [selectedFile, setSelectedFile] = useState<{
  //   id: string;
  //   name: string;
  // } | null>(null);
  //
  // // フォルダを移動したら、ファイルの選択を解除する
  // useEffect(() => {
  //   setSelectedFile(null);
  // }, [currentFolder.id]);

  // ----- パス組み立て -----
  const { fullPath, relativePath } = useMemo(
    () => buildPath(currentFolder),
    [currentFolder],
  );
  const sourcePathByFolderId = useMemo(
    () => buildSourcePathByFolderId(currentFolder),
    [currentFolder],
  );
  const currentFolderName = currentFolder.name || "対象フォルダ";

  // [FILE-COLLAB] 2/4: コラボレーションの操作対象（ファイル選択中はファイル、なければ今のフォルダ）。
  // 有効にしたら、下の CollaborationPanel の folderName などを、この値に差し替える。
  // const collabTarget = selectedFile
  //   ? { type: "file" as const, id: selectedFile.id, name: selectedFile.name }
  //   : {
  //       type: "folder" as const,
  //       id: currentFolder.id,
  //       name: currentFolderName,
  //     };

  // ----- コラボレータ取得 -----
  const currentCollaborationStatus = useSelector(
    ssSelector.collaborationStatusSelector(currentFolder.id),
  );
  // 表示用の一覧（Box が返した一覧に、保留した変更を重ねたもの）。未取得なら undefined。
  const collaborationRowsSelector = useMemo(
    () => ssSelector.collaborationRowsSelector(currentFolder.id),
    [currentFolder.id],
  );
  const currentCollaborationRows = useSelector(collaborationRowsSelector);

  const collaborators = useMemo<CollaborationListItem[]>(() => {
    const rows = currentCollaborationRows ?? [];
    return rows
      .map((item) =>
        toCollaborationListItem(item, currentFolder.id, sourcePathByFolderId),
      )
      .sort((a, b) => {
        // 編集可 → 直接設定 → タイプ順 でソート
        return (
          Number(b.collaborator.canEdit) - Number(a.collaborator.canEdit) ||
          Number(a.isInherited) - Number(b.isInherited) ||
          (a.collaborator.type < b.collaborator.type ? -1 : 1)
        );
      });
  }, [currentCollaborationRows, currentFolder.id, sourcePathByFolderId]);

  // 「設定されていません」は、一覧を取得できた（rows が定義済み）ときだけ出す。
  // 未取得（取得前・取得中）はスケルトン、取得失敗（一覧なし）はエラー表示にして、取得前や失敗時に、空に見えないようにする。
  const isCollaboratorsListLoading =
    isRestoring ||
    isLeaving ||
    (currentCollaborationRows === undefined &&
      currentCollaborationStatus !== "failed");
  const hasCollaboratorsListError =
    !isCollaboratorsListLoading &&
    currentCollaborationRows === undefined &&
    currentCollaborationStatus === "failed";

  // フォルダが変わるたびに、そのフォルダの一覧を、Box から取得する（復元中は取得しない）。
  // 追加・削除・ロール変更の後は、取り直さない（保留した変更に記録し、表示のときに重ねる。ssSlice の説明を参照）。
  useEffect(() => {
    if (isRestoring) return;
    dispatch(getFolderCollaborations(currentFolder.id))
      .unwrap()
      .catch(() => {
        toast.error("コラボレーター一覧の取得に失敗しました");
      });
  }, [isRestoring, currentFolder.id, dispatch]);

  // ----- パスバーのアクション -----

  const handleCopyPath = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(fullPath);
      toast.success("パスをコピーしました");
    } catch {
      toast.error("コピーに失敗しました");
    }
  }, [fullPath]);

  const handleOpenBox = useCallback(() => {
    window.open(
      `https://app.box.com/folder/${currentFolder.id}`,
      "_blank",
      "noopener,noreferrer",
    );
  }, [currentFolder.id]);

  // ローカルの Box Drive を開く（カスタム URI スキーム経由）
  const handleOpenExplorer = useCallback(() => {
    const boxDriveRoot = `C:\\Users\\${userCd ?? ""}\\Box`;
    const entrySegments =
      currentFolder.pathCollection?.entries
        .filter((entry) => entry.id !== "0")
        .map((entry) => entry.name) ?? [];
    const localPath = [
      boxDriveRoot,
      ...entrySegments,
      currentFolder.name,
    ]
      .filter(Boolean)
      .join("\\");
    const uri = `isexplorer:${encodeURIComponent(localPath)}`;
    window.open(uri, "_blank");
  }, [userCd, currentFolder]);

  const handleBackToShareArea = useCallback(/* istanbul ignore next */ () => {
    // 現在のフォルダを消すと、一覧の重ね合わせが変わり、画面を離れる直前に一覧が一瞬変わる。先にスケルトンにして隠す。
    setIsLeaving(true);
    dispatch(ssActions.clearCurrentFolder());
    dispatch(ssActions.clearFolderHistory());
    navigate(UrlPath.ShareArea);
  }, [dispatch, navigate]);

  // ----- コラボレータ操作（追加フォームの状態を含む） -----
  const {
    selectedCollaborator,
    selectedRole,
    setSelectedCollaborator,
    setSelectedRole,
    isMutating,
    add: handleAddCollaborator,
    remove: handleRemoveCollaborator,
    updateRole: handleUpdateCollaboratorRole,
  } = useCollaboratorActions({
    currentFolderId: currentFolder.id,
    currentRows: currentCollaborationRows,
  });

  // ----- Render -----

  return (
    <TooltipProvider delayDuration={100}>
      <Layout fluid subtitle={areaFolderName}>
        <BoxManager />

        <div className="flex min-h-0 flex-1 flex-col gap-4 lg:overflow-hidden">
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2"
              onClick={handleBackToShareArea}
            >
              <ArrowLeft className="size-4" />
              ShareArea に戻る
            </Button>
          </div>

          {isRestoring ? (
            <PathBarSkeleton />
          ) : (
            <PathBar
              relativePath={relativePath}
              canGoBack={canGoBack}
              canGoForward={canGoForward}
              onGoBack={handleGoBack}
              onGoForward={handleGoForward}
              onCopyPath={handleCopyPath}
              onOpenBox={handleOpenBox}
              onOpenExplorer={handleOpenExplorer}
            />
          )}

          <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:flex-row lg:items-stretch lg:overflow-hidden">
            <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1">
              <Card className="relative flex min-h-0 flex-1 flex-col gap-0 overflow-hidden py-0">
                {hasBoxToken ? (
                  <div className="box-container h-full min-h-96 flex-1 [&_.be-logo]:hidden [&_.be-logo-container]:hidden [&_.be-header]:pl-3" />
                ) : (
                  <div className="flex min-h-96 flex-1 items-center justify-center text-sm text-muted-foreground">
                    Box に接続中...
                  </div>
                )}
                {isRestoring ? <ExplorerRestoreSkeleton /> : null}
              </Card>
            </div>

            <div className="relative flex max-h-[72dvh] flex-col overflow-hidden lg:h-full lg:min-h-0 lg:w-96 lg:shrink-0 lg:self-stretch">
              {isMutating && <LoadingOverlay />}
              {isRestoring ? (
                <CollaborationPanelSkeleton />
              ) : (
                <CollaborationPanel
                  className="max-h-full lg:h-full lg:min-h-0"
                  folderName={currentFolderName}
                  collaborators={collaborators}
                  isListLoading={isCollaboratorsListLoading}
                  hasListError={hasCollaboratorsListError}
                  isBusy={isMutating}
                  selectedCollaborator={selectedCollaborator}
                  selectedRole={selectedRole}
                  onSelectedCollaboratorChange={setSelectedCollaborator}
                  onSelectedRoleChange={setSelectedRole}
                  onAddCollaborator={handleAddCollaborator}
                  onUpdateCollaboratorRole={handleUpdateCollaboratorRole}
                  onRemoveCollaborator={handleRemoveCollaborator}
                />
              )}
            </div>
          </div>
        </div>
      </Layout>
    </TooltipProvider>
  );
};

export const SS = () => {
  const { rootFolderId: routeFolderId } = useParams();
  const dispatch = useAppDispatch();
  const currentCenter = useSelector(ssSelector.currentCenterSelector());
  // 画面に入るたびに、ログインユーザーがその領域の管理者かを、サーバーに確認する。
  // 確認が終わる（"allowed"）まで SSContent を描画しない。これにより、フォルダの復元・Box トークンの取得・
  // Explorer の生成は、権限の確認後にだけ走る（URL 直接指定・他画面から戻る場合も同じ）。
  const gate = useAreaAdminGate(
    isShareAreaRouteFolderId(routeFolderId) ? routeFolderId : undefined,
  );

  // 管理者でなかったら、その領域の復元用の保存状態（領域、現在地、履歴）を破棄する。権限のない人の記録を残さない。
  // 保存されているのが、別の領域のものなら、触らない（この領域の記録は、そもそも、無い。reducer が判断する）。
  useEffect(() => {
    if (gate !== "denied" || !routeFolderId) return;
    dispatch(ssActions.clearCurrentCenter(routeFolderId));
    toast.error("この領域の管理者のみ利用できます");
  }, [gate, routeFolderId, dispatch]);

  // 管理者と確認できたら、いま操作する領域（ルートフォルダ ID・名前・ラベル）を、Redux に保存する。
  // SSContent は、保存が終わってから描画する（古い領域の情報で、描画しないため）。
  useEffect(() => {
    if (gate !== "allowed" || !routeFolderId) return;
    const area = SHARE_AREAS.find((a) => a.boxFolderId === routeFolderId);
    if (!area) return;
    dispatch(
      ssActions.setCurrentCenter({
        rootFolderId: area.boxFolderId,
        rootFolderName: area.folderName,
        label: area.label,
      }),
    );
  }, [gate, routeFolderId, dispatch]);

  if (!isShareAreaRouteFolderId(routeFolderId)) {
    return <Navigate replace to={UrlPath.ShareArea} />;
  }
  if (gate === "denied") {
    return <Navigate replace to={UrlPath.ShareArea} />;
  }
  if (gate === "checking" || currentCenter?.rootFolderId !== routeFolderId) {
    return <SSGateSkeleton />;
  }

  return (
    <SSContent
      key={currentCenter.rootFolderId}
      rootFolderId={currentCenter.rootFolderId}
      areaFolderName={currentCenter.rootFolderName}
    />
  );
};

export default SS;
