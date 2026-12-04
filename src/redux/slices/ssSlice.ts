import {
  createAsyncThunk,
  createSelector,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";

import type { AppRootState } from "@/redux/store";
import type { FolderInfo } from "@/types/ss";
import { BoxApi } from "@/api";
import Config from "@/config/apiConfig";
import type {
  GetFolderCollaborationsResponse,
  CreateCollaborationsParams,
  UpdateCollaborationParams,
} from "@/api";
import type { SliceError } from "@/redux/common/error";
import {
  initialSliceError,
  setSliceError,
  rejectedMessage,
  parseApiError,
} from "@/redux/common/error";

const sliceName = "ss";

const api = new BoxApi(Config.apiConfig);

/**
 * この時間内に取得、または変更の応答で更新した一覧は、取り直さない（暫定値。Box の反映遅れを測って決める）。
 * Box は、変更の直後の一覧に、その変更が、まだ反映されないことがある（結果整合）。
 * 取り直しを見送ることで、変更の応答で更新した内容を、古い一覧で上書きしないようにする。
 */
export const COLLABORATION_STALE_MS = 30_000;

type GetFolderCollaborationsArg = {
  folderId: string;
  /** true なら、鮮度に関係なく取得する（失敗や重複の検出で、画面を実態に合わせたいとき） */
  force?: boolean;
};

export const getFolderCollaborations = createAsyncThunk(
  sliceName + "/getFolderCollaborations",
  async ({ folderId }: GetFolderCollaborationsArg) => {
    // collaborations 一覧だけは folderId ごとに store へ保持する。
    // 画面側は collaborationsByFolderId[currentFolder.id] を読み、direct / inherited の判定は component で行う。
    const response = await api.getFolderCollaborations(
      folderId,
      Config.apiOption,
    );
    return {
      folderId,
      data: response.data as GetFolderCollaborationsResponse[],
    };
  },
  {
    // false を返すと取得しない（unwrap() は ConditionError を投げる。呼び出し側で無視する）
    condition: ({ folderId, force }, { getState }) => {
      if (force) return true;
      const state = (getState() as AppRootState).ss;
      // 一覧が手元に無ければ、必ず取得する
      if (!state.collaborationsByFolderId[folderId]) return true;
      // 取得中は、重複して取得しない
      if (state.collaborationStatusByFolderId[folderId] === "loading")
        return false;
      const fetchedAt = state.collaborationFetchedAtByFolderId[folderId] ?? 0;
      return Date.now() - fetchedAt > COLLABORATION_STALE_MS;
    },
  },
);

/** getFolderCollaborations が、鮮度のため取得を見送ったときのエラーか */
export const isConditionError = (e: unknown): boolean =>
  typeof e === "object" &&
  e !== null &&
  (e as { name?: string }).name === "ConditionError";

/**
 * 一覧が新鮮であることを確かめて（古ければ取得して）、その時点の最新の一覧を返す。
 * 重複チェックのように、取得の後に、最新の state を読みたいときに使う。
 * await の後は、hook で読んだ値が古くなるため、getState で読む。
 */
export const ensureFolderCollaborations = createAsyncThunk(
  sliceName + "/ensureFolderCollaborations",
  async (folderId: string, { dispatch, getState }) => {
    try {
      await dispatch(getFolderCollaborations({ folderId })).unwrap();
    } catch (e) {
      if (!isConditionError(e)) throw e;
    }
    return (getState() as AppRootState).ss.collaborationsByFolderId[folderId];
  },
);

// 追加・変更・削除は、成功したら、その応答の内容で、state の一覧を更新する（下の extraReducers）。
// 変更の直後に、一覧を取り直さない理由は、COLLABORATION_STALE_MS の説明を参照。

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

interface SSState {
  // Box から返ってきた raw row を folderId ごとに保持する。
  // 親フォルダを別途走査せず、current folder のレスポンスに含まれる inherited 情報をそのまま使う。
  collaborationsByFolderId: Record<string, GetFolderCollaborationsResponse[]>;
  collaborationStatusByFolderId: Record<
    string,
    "idle" | "loading" | "succeeded" | "failed"
  >;
  // 一覧の最終更新時刻（取得、または変更の応答で更新）。一覧が手元にあるフォルダにだけ持つ。
  collaborationFetchedAtByFolderId: Record<string, number>;
  currentFolderByRootId: Record<string, FolderInfo | undefined>;
  folderHistoryByRootId: Record<string, string[]>;
  historyIndexByRootId: Record<string, number>;
  isLoading: boolean;
  error: SliceError;
}

const initialState: SSState = {
  collaborationsByFolderId: {},
  collaborationStatusByFolderId: {},
  collaborationFetchedAtByFolderId: {},
  currentFolderByRootId: {},
  folderHistoryByRootId: {},
  historyIndexByRootId: {},
  isLoading: false,
  error: initialSliceError,
};

const ssSlice = createSlice({
  name: sliceName,
  initialState,
  reducers: {
    setCurrentFolder: (
      state,
      action: PayloadAction<{ rootFolderId: string; folder: FolderInfo }>,
    ) => {
      const { rootFolderId, folder } = action.payload;
      state.currentFolderByRootId[rootFolderId] = folder;
    },
    setFolderHistory: (
      state,
      action: PayloadAction<{
        rootFolderId: string;
        history: string[];
        index: number;
      }>,
    ) => {
      const { rootFolderId, history, index } = action.payload;
      state.folderHistoryByRootId[rootFolderId] = history;
      state.historyIndexByRootId[rootFolderId] = index;
    },
    clearCurrentFolder: (state, action: PayloadAction<string>) => {
      delete state.currentFolderByRootId[action.payload];
    },
    clearFolderHistory: (state, action: PayloadAction<string>) => {
      delete state.folderHistoryByRootId[action.payload];
      delete state.historyIndexByRootId[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getFolderCollaborations.pending, (state, action) => {
        state.isLoading = true;
        state.error = initialSliceError;
        state.collaborationStatusByFolderId[action.meta.arg.folderId] =
          "loading";
      })
      .addCase(getFolderCollaborations.fulfilled, (state, action) => {
        if (action.payload !== null) {
          const { folderId, data } = action.payload;
          state.collaborationsByFolderId[folderId] = data;
          state.collaborationStatusByFolderId[folderId] = "succeeded";
          state.collaborationFetchedAtByFolderId[folderId] = Date.now();
        } else {
          state.error = setSliceError(
            "データの取得に失敗しました。",
            "not found payload",
          );
        }
        state.isLoading = false;
      })
      .addCase(getFolderCollaborations.rejected, (state, action) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
        state.collaborationStatusByFolderId[action.meta.arg.folderId] =
          "failed";
      });
    builder
      .addCase(createCollaborations.fulfilled, (state, action) => {
        const { folderId } = action.meta.arg;
        const rows = state.collaborationsByFolderId[folderId];
        const created = action.payload;
        // 一覧が未取得なら、足さない（一部だけの一覧を、全部のように見せないため）
        if (!rows || !created?.id) return;
        state.collaborationsByFolderId[folderId] = [
          ...rows.filter((row) => row.id !== created.id),
          created,
        ];
        state.collaborationFetchedAtByFolderId[folderId] = Date.now();
      })
      .addCase(deleteCollaborations.fulfilled, (state, action) => {
        const { collaborationId } = action.meta.arg;
        // 継承された行は、配下のフォルダの一覧にも入っているので、保持している全フォルダの一覧から外す
        for (const [folderId, rows] of Object.entries(
          state.collaborationsByFolderId,
        )) {
          if (rows.some((row) => row.id === collaborationId)) {
            state.collaborationsByFolderId[folderId] = rows.filter(
              (row) => row.id !== collaborationId,
            );
            state.collaborationFetchedAtByFolderId[folderId] = Date.now();
          }
        }
      })
      .addCase(updateCollaborations.fulfilled, (state, action) => {
        const { collaborationId, params } = action.meta.arg;
        const updated = action.payload;
        const role = updated?.role ?? params.role;
        const canViewPath =
          updated?.can_view_path ?? params.can_view_path ?? params.canViewPath;
        // 継承された行は、配下のフォルダの一覧にも入っているので、保持している全フォルダの一覧で書き換える
        // 更新時刻は、その行を含む一覧（＝手元にある一覧）だけに付ける
        for (const [folderId, rows] of Object.entries(
          state.collaborationsByFolderId,
        )) {
          let touched = false;
          for (const row of rows) {
            if (row.id !== collaborationId) continue;
            if (role) row.role = role;
            if (canViewPath !== undefined) row.can_view_path = canViewPath;
            touched = true;
          }
          if (touched) {
            state.collaborationFetchedAtByFolderId[folderId] = Date.now();
          }
        }
      });
  },
});

export const ssActions = ssSlice.actions;

const ssRootSelector = (state: AppRootState) => state.ss;

export const ssSelector = {
  isLoadingSelector: () =>
    createSelector(ssRootSelector, (state) => state.isLoading),
  collaborationsByFolderIdSelector: () =>
    createSelector(ssRootSelector, (state) => state.collaborationsByFolderId),
  collaborationStatusSelector: (folderId: string) =>
    createSelector(
      ssRootSelector,
      (state) => state.collaborationStatusByFolderId[folderId] ?? "idle",
    ),
  currentFolderSelector: (rootFolderId: string) =>
    createSelector(
      ssRootSelector,
      (state) => state.currentFolderByRootId[rootFolderId],
    ),
  folderHistorySelector: (rootFolderId: string) =>
    createSelector(
      ssRootSelector,
      (state) => state.folderHistoryByRootId[rootFolderId] ?? [rootFolderId],
    ),
  historyIndexSelector: (rootFolderId: string) =>
    createSelector(
      ssRootSelector,
      (state) => state.historyIndexByRootId[rootFolderId] ?? 0,
    ),
};

export const ssSliceReducer = ssSlice.reducer;
