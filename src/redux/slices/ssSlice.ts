import {
  createAsyncThunk,
  createSelector,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";

import type { AppRootState } from "@/redux/store";
import type { FolderInfo, RoleType } from "@/types/ss";
import { BoxApi } from "@/api";
import Config from "@/config/apiConfig";
import type {
  GetFolderCollaborationsResponse,
  CreateCollaborationsParams,
  UpdateCollaborationParams,
} from "@/api";
import {
  applyPendingChanges,
  reconcilePendingMutations,
  resolveAncestorIds,
  type PendingChange,
} from "@/redux/slices/ssPendingChanges";
import type { SliceError } from "@/redux/common/error";
import {
  initialSliceError,
  setSliceError,
  rejectedMessage,
  parseApiError,
} from "@/redux/common/error";

const sliceName = "ss";

const api = new BoxApi(Config.apiConfig);

export const getFolderCollaborations = createAsyncThunk(
  sliceName + "/getFolderCollaborations",
  async (folderId: string) => {
    // collaborations 一覧だけは folderId ごとに store へ保持する（Box が返した内容を、そのまま保存する）。
    // 画面側は、selector（collaborationRowsSelector）で、保留した変更を重ねた一覧を読む。
    const response = await api.getFolderCollaborations(
      folderId,
      Config.apiOption,
    );
    return {
      folderId,
      data: response.data as GetFolderCollaborationsResponse[],
      // 取得が完了した時刻。保留した変更の期限切れの判定に使う（reducer の中で、時刻を取らないため）
      fetchedAt: Date.now(),
    };
  },
);

// 追加・変更・削除は、成功したら、保留した変更（pendingChanges）に記録する（下の extraReducers）。
// 一覧そのもの（本物）は書き換えない。表示するときに、selector が、本物に、保留した変更を重ねる。
// Box は、変更の直後の一覧に、その変更が、まだ反映されないことがある（結果整合）ため。
// 保留した変更は、Box の一覧が追いついたら外し、追いつかなくても、PENDING_TTL_MS で捨てる（ssPendingChanges.ts）。

export const createCollaborations = createAsyncThunk(
  sliceName + "/createCollaborations",
  async (param: CreateCollaborationsParams, { rejectWithValue }) => {
    try {
      const response = await api.createCollaborations(param, Config.apiOption);
      return response.data as GetFolderCollaborationsResponse;
    } catch (e) {
      return rejectWithValue(parseApiError(e));
    }
  },
);

export const deleteCollaborations = createAsyncThunk(
  sliceName + "/deleteCollaborations",
  async (param: { collaborationId: string }, { rejectWithValue }) => {
    try {
      await api.deleteCollaborations(param.collaborationId, Config.apiOption);
    } catch (e) {
      return rejectWithValue(parseApiError(e));
    }
  },
);

export const updateCollaborations = createAsyncThunk(
  sliceName + "/updateCollaborations",
  async (
    param: { collaborationId: string; params: UpdateCollaborationParams },
    { rejectWithValue },
  ) => {
    try {
      const response = await api.updateCollaboration(
        param.collaborationId,
        param.params,
        Config.apiOption,
      );
      return response.data as GetFolderCollaborationsResponse | null;
    } catch (e) {
      return rejectWithValue(parseApiError(e));
    }
  },
);

/** フォルダごとの、コラボレーター一覧の取得結果と状態 */
export type FolderCollaborationEntry = {
  /**
   * Box が返した一覧（本物。加工しない）。未取得なら undefined。
   * 継承分も含む。親フォルダを別途走査せず、そのフォルダのレスポンスに含まれる inherited 情報をそのまま使う。
   */
  items?: GetFolderCollaborationsResponse[];
  /** idle: まだ取得を始めていない（エントリを作っただけ） */
  status: "idle" | "loading" | "succeeded" | "failed";
};

/** いま操作している領域（センター）。領域に入ったときに、SS 画面が保存する */
export type CurrentCenter = {
  /** 領域のルートフォルダの ID */
  rootFolderId: string;
  /** 領域のルートフォルダの名前 */
  rootFolderName: string;
  /** 領域に対応する、センターの表示名（ラベル） */
  label: string;
};

interface SSState {
  /** いま操作している領域。まだ領域に入っていなければ undefined */
  currentCenter?: CurrentCenter;
  collaborationsByFolderId: Record<string, FolderCollaborationEntry>;
  // 自分が成功させた変更で、Box の一覧が、まだ追いついていないもの（記録した順）。
  // 表示するとき、本物の一覧に重ねる。メモリのみ（再読み込みで消える）。
  pendingChanges: PendingChange[];
  // 画面を離れて戻ったときに、前回の場所から再開する（復元）ための、現在の領域（currentCenter）の状態。
  // 持つのは、現在の領域の分だけ。別の領域に切り替わる（setCurrentCenter）と、破棄する（その領域は、ルートから始める）。
  currentFolder?: FolderInfo;
  folderHistory: string[];
  historyIndex: number;
  // slice 共通の、読み込み中フラグと、直近のエラー（取得のたびに更新する）。
  // フォルダごとの状態は、collaborationsByFolderId の status と error を使う。
  isLoading: boolean;
  error: SliceError;
}

const initialState: SSState = {
  currentCenter: undefined,
  collaborationsByFolderId: {},
  pendingChanges: [],
  currentFolder: undefined,
  folderHistory: [],
  historyIndex: 0,
  isLoading: false,
  error: initialSliceError,
};

/**
 * そのフォルダのエントリを返す。まだ無ければ、「取得前」（一覧なし、status は idle）で作ってから返す。
 * reducer の中で、状態や一覧を書き込むときに使う。
 */
const ensureFolderEntry = (
  collaborationsByFolderId: Record<string, FolderCollaborationEntry>,
  folderId: string,
): FolderCollaborationEntry =>
  (collaborationsByFolderId[folderId] ??= { items: undefined, status: "idle" });

const ssSlice = createSlice({
  name: sliceName,
  initialState,
  reducers: {
    /**
     * いま操作する領域を保存する。
     * 別の領域に切り替わるときは、前の領域の、現在のフォルダと履歴を破棄する
     * （別の領域には、ルートから入る。前の領域の記憶を、新しい領域の復元に、使わない）。
     */
    setCurrentCenter: (state, action: PayloadAction<CurrentCenter>) => {
      if (state.currentCenter?.rootFolderId !== action.payload.rootFolderId) {
        state.currentFolder = undefined;
        state.folderHistory = [];
        state.historyIndex = 0;
      }
      state.currentCenter = action.payload;
    },
    /**
     * 領域 rootFolderId が、いま操作している領域なら、その領域と、復元の状態（現在のフォルダ、履歴）を、すべて破棄する。
     * 保存されているのが、別の領域のものなら、何もしない（その領域の記録は、そもそも、無い）。
     */
    clearCurrentCenter: (state, action: PayloadAction<string>) => {
      if (state.currentCenter?.rootFolderId !== action.payload) return;
      state.currentCenter = undefined;
      state.currentFolder = undefined;
      state.folderHistory = [];
      state.historyIndex = 0;
    },
    setCurrentFolder: (state, action: PayloadAction<FolderInfo>) => {
      state.currentFolder = action.payload;
    },
    setFolderHistory: (
      state,
      action: PayloadAction<{ history: string[]; index: number }>,
    ) => {
      state.folderHistory = action.payload.history;
      state.historyIndex = action.payload.index;
    },
    /**
     * 復元用の状態（現在のフォルダ、履歴）を破棄する。領域（currentCenter）は、そのまま。
     * 次に入るとき、ルートから始めるために使う（ShareArea から入るとき、「ShareArea に戻る」を押したとき）。
     */
    clearRestoreState: (state) => {
      state.currentFolder = undefined;
      state.folderHistory = [];
      state.historyIndex = 0;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getFolderCollaborations.pending, (state, action) => {
        state.isLoading = true;
        state.error = initialSliceError;
        // 再取得中は、前の一覧（items）を残す
        const entry = ensureFolderEntry(state.collaborationsByFolderId, action.meta.arg);
        entry.status = "loading";
      })
      .addCase(getFolderCollaborations.fulfilled, (state, action) => {
        state.isLoading = false;
        const folderId = action.meta.arg;
        const entry = ensureFolderEntry(state.collaborationsByFolderId, folderId);
        if (action.payload === null) {
          state.error = setSliceError(
            "データの取得に失敗しました。",
            "not found payload",
          );
          entry.status = "failed";
          return;
        }
        const { data, fetchedAt } = action.payload;
        // 本物の一覧は、加工せず、そのまま保存する
        entry.items = data;
        entry.status = "succeeded";
        // 保留した変更のうち、この一覧に追いついたものを外し、期限切れのものを捨てる。
        // 取得したフォルダが、変更の継承元か、その子孫なら、追いついたかを判定する（祖先は、selector と同じ求め方）。
        const rootFolderId = state.currentCenter?.rootFolderId;
        const { pendingChanges, convergedChanges, expiredChanges } =
          reconcilePendingMutations({
            pendingChanges: state.pendingChanges,
            fetchedFolderId: folderId,
            fetchedAncestorIds: resolveAncestorIds(
              folderId,
              rootFolderId,
              state.currentFolder,
            ),
            items: data,
            now: fetchedAt,
          });
        state.pendingChanges = pendingChanges;

        // 追いついたと判定して捨てた変更を、手元に残っている、他のフォルダの古い一覧にも、反映しておく。
        // 反映しないと、メモを捨てた後、その古い一覧（削除した人を含むなど）が、補正なしで、見えてしまう。
        // （Box は、追いついているので、本物の一覧を、その状態に合わせるのは、正しい更新）
        //   削除、ロール変更: 行の ID で、すべての一覧に反映する（継承行は、同じ ID で入っている）。
        //   追加: 継承元のフォルダの一覧にだけ足す（子孫の一覧は、どれが子孫か、ここでは分からない）。
        for (const change of convergedChanges) {
          for (const [otherFolderId, otherEntry] of Object.entries(
            state.collaborationsByFolderId,
          )) {
            if (!otherEntry.items) continue;
            if (change.type === "create" && otherFolderId !== change.folderId) {
              continue;
            }
            otherEntry.items = applyPendingChanges(otherEntry.items, [change]);
          }
        }
        if (expiredChanges.length > 0) {
          console.debug(
            "[ss] 追いついたか確認できないまま、保留した変更を捨てました",
            expiredChanges,
          );
        }
      })
      .addCase(getFolderCollaborations.rejected, (state, action) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
        // 失敗しても、前の一覧は残す
        const entry = ensureFolderEntry(state.collaborationsByFolderId, action.meta.arg);
        entry.status = "failed";
      });
    // 追加・削除・ロール変更は、成功したら、一覧を書き換えず、保留した変更（pendingChanges）に記録する。
    // pending / rejected の isLoading と error は、slice 共通（一覧の取得と同じ）。
    // 失敗の通知は、呼び出し側（フック）が、unwrap() で受けて、toast で行う。
    // フォルダごとの status は、一覧の取得の結果を表すので、変更では変えない。

    // createCollaborations
    builder
      .addCase(createCollaborations.pending, (state) => {
        state.isLoading = true;
        state.error = initialSliceError;
      })
      .addCase(createCollaborations.fulfilled, (state, action) => {
        state.isLoading = false;
        const created = action.payload;
        // ID が無いと、追いついたかを判定できないので、記録しない
        if (!created?.id) return;
        // 追加先のフォルダ（設定が付くフォルダ）。応答の item.id を使う（無ければ、追加を実行した、フォルダ）
        const folderId = created.item?.id ?? action.meta.arg.folderId;
        const at = Date.now();
        state.pendingChanges.push({
          id: `create:${created.id}:${at}`,
          at,
          type: "create",
          folderId,
          row: created,
        });
      })
      .addCase(createCollaborations.rejected, (state, action) => {
        state.isLoading = false;
        state.error = setSliceError(
          typeof action.payload === "string"
            ? action.payload
            : rejectedMessage,
        );
      });

    // deleteCollaborations
    builder
      .addCase(deleteCollaborations.pending, (state) => {
        state.isLoading = true;
        state.error = initialSliceError;
      })
      .addCase(deleteCollaborations.fulfilled, (state, action) => {
        state.isLoading = false;
        // 削除の応答は、行を返さないので、対象の行が、どのフォルダの設定かを、保持している一覧から探す。
        const { collaborationId } = action.meta.arg;

        // ① 本物の一覧にあれば、その行の item.id が、設定を行ったフォルダ（継承元）。
        //    継承行は item が親を指すので、子フォルダの画面から削除する場合も、親になる。
        //    行に item.id が無いときは、継承元が分からないので、一覧のフォルダで代用せず、記録しない。
        let folderId: string | undefined;
        let hasAppeared = false;
        for (const entry of Object.values(state.collaborationsByFolderId)) {
          const row = entry.items?.find((r) => r.id === collaborationId);
          if (row) {
            hasAppeared = true;
            folderId = row.item?.id;
            break;
          }
        }

        // ② 本物の一覧に無ければ、追加した直後で、まだ出ていない行。保留した追加のメモの folderId が継承元。
        if (!hasAppeared) {
          folderId = state.pendingChanges.find(
            (m) => m.type === "create" && m.row.id === collaborationId,
          )?.folderId;
        }

        // どちらでもなければ、継承元が分からず、追いついたかを判定できないので、記録しない
        if (folderId === undefined) return;

        const at = Date.now();
        state.pendingChanges.push({
          id: `delete:${collaborationId}:${at}`,
          at,
          type: "delete",
          folderId,
          collaborationId,
          hasAppeared,
        });
      })
      .addCase(deleteCollaborations.rejected, (state, action) => {
        state.isLoading = false;
        state.error = setSliceError(
          typeof action.payload === "string"
            ? action.payload
            : rejectedMessage,
        );
      });

    // updateCollaborations
    builder
      .addCase(updateCollaborations.pending, (state) => {
        state.isLoading = true;
        state.error = initialSliceError;
      })
      .addCase(updateCollaborations.fulfilled, (state, action) => {
        state.isLoading = false;
        // 応答は、更新後の行（追加と同じ）。対象が無いなど、応答が空のときは、記録しない
        const updated = action.payload;
        const folderId = updated?.item?.id;
        if (!updated?.id || !folderId) return;

        // 同じ行への、前のロール変更は、この変更に置き換える（最後の変更だけを重ねる）。
        // 残すと、例えば viewer → editor → viewer のとき、最初の変更（editor）が、後の変更を上書きして見える。
        state.pendingChanges = state.pendingChanges.filter(
          (m) => !(m.type === "update" && m.collaborationId === updated.id),
        );

        // 記録の時点で、本物の一覧にあった、その行のロール（追いついたかの判定に使う。ssPendingChanges.ts を参照）
        let roleBefore: RoleType | undefined;
        for (const entry of Object.values(state.collaborationsByFolderId)) {
          const row = entry.items?.find((r) => r.id === updated.id);
          if (row) {
            roleBefore = row.role;
            break;
          }
        }

        const at = Date.now();
        state.pendingChanges.push({
          id: `update:${updated.id}:${at}`,
          at,
          type: "update",
          folderId,
          collaborationId: updated.id,
          role: updated.role,
          roleBefore,
        });
      })
      .addCase(updateCollaborations.rejected, (state, action) => {
        state.isLoading = false;
        state.error = setSliceError(
          typeof action.payload === "string"
            ? action.payload
            : rejectedMessage,
        );
      });
  },
});

export const ssActions = ssSlice.actions;

const ssRootSelector = (state: AppRootState) => state.ss;

/** 現在の領域の、現在のフォルダ（フォルダに入るたびに、フックが保存する） */
const currentFolderSelector = () =>
  createSelector(ssRootSelector, (state) => state.currentFolder);

/**
 * 表示用の一覧（本物の一覧に、保留した変更を重ねたもの）。一覧が未取得なら undefined。
 * 呼び出し側は、useMemo で、selector を使い回す。
 *
 * 次の順で、作る。
 *   1. relevantFolderIds: 表示するフォルダ自身と、その祖先の ID。
 *      祖先は、currentCenter のルートフォルダ ID と、現在のフォルダ（フォルダに入るたびに、フックが
 *      Redux に保存する）の path_collection から作る。
 *      領域が未設定なら、祖先なし。現在のフォルダが folderId と違うとき（切り替わりの途中など）は、
 *      祖先を知らないので、領域のルートだけにする。
 *   2. relevantMutations: 保留した変更のうち、設定元（folderId）が relevantFolderIds に含まれるもの。
 *      その行は、表示するフォルダの一覧に出るのは、設定元が、そのフォルダ自身か祖先のときだけなので、
 *      それ以外の変更は、この一覧に関係しない。
 *   3. applyPendingChanges に、本物の一覧と relevantMutations を渡して、重ねる。
 */
const collaborationRowsSelector = (folderId: string) =>
  createSelector(ssRootSelector, (state) => {
    const items = state.collaborationsByFolderId[folderId]?.items;
    if (!items) return undefined;

    const rootFolderId = state.currentCenter?.rootFolderId;
    const ancestorIds = resolveAncestorIds(
      folderId,
      rootFolderId,
      state.currentFolder,
    );
    const relevantFolderIds = [folderId, ...ancestorIds];

    const relevantMutations = state.pendingChanges.filter((mutation) =>
      relevantFolderIds.includes(mutation.folderId),
    );
    return applyPendingChanges(items, relevantMutations);
  });

export const ssSelector = {
  currentCenterSelector: () =>
    createSelector(ssRootSelector, (state) => state.currentCenter),
  isLoadingSelector: () =>
    createSelector(ssRootSelector, (state) => state.isLoading),
  collaborationRowsSelector,
  collaborationStatusSelector: (folderId: string) =>
    createSelector(
      ssRootSelector,
      // エントリが無い（まだ取得していない）フォルダも "idle"
      (state) => state.collaborationsByFolderId[folderId]?.status ?? "idle",
    ),
  currentFolderSelector,
  folderHistorySelector: () =>
    createSelector(ssRootSelector, (state) => state.folderHistory),
  historyIndexSelector: () =>
    createSelector(ssRootSelector, (state) => state.historyIndex),
};

export const ssSliceReducer = ssSlice.reducer;
