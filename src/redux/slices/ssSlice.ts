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

export const getFolderCollaborations = createAsyncThunk(
  sliceName + "/getFolderCollaborations",
  async (folderId: string) => {
    // collaborations 一覧だけは folderId ごとに store へ保持する。
    // 画面側は collaborationsByFolderId[currentFolder.id] を読み、direct / inherited の判定は component で行う。
    const response = api.getFolderCollaborations(folderId, Config.apiOption);
    return {
      folderId,
      data: (await response).data as GetFolderCollaborationsResponse[],
    };
  },
);

/**
 * 一覧を取得して返すだけで、state には保存しない（重複チェックなど、結果をその場で使う取得）。
 * 保存すると、直前の変更（応答で更新した内容）を、古い一覧で上書きすることがある。
 * Box は、変更の直後の一覧に、その変更が、まだ反映されないことがあるため（結果整合）。
 */
export const lookupFolderCollaborations = createAsyncThunk(
  sliceName + "/lookupFolderCollaborations",
  async (folderId: string) =>
    (await api.getFolderCollaborations(folderId, Config.apiOption))
      .data as GetFolderCollaborationsResponse[],
);

// 追加・変更・削除は、成功したら、その応答の内容で、state の一覧を更新する（下の extraReducers）。
// 変更の直後に、一覧を取り直さない理由は、lookupFolderCollaborations の説明を参照。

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
  currentFolderByRootId: Record<string, FolderInfo | undefined>;
  folderHistoryByRootId: Record<string, string[]>;
  historyIndexByRootId: Record<string, number>;
  isLoading: boolean;
  error: SliceError;
}

const initialState: SSState = {
  collaborationsByFolderId: {},
  collaborationStatusByFolderId: {},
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
        state.collaborationStatusByFolderId[action.meta.arg] = "loading";
      })
      .addCase(getFolderCollaborations.fulfilled, (state, action) => {
        if (action.payload !== null) {
          const { folderId, data } = action.payload;
          state.collaborationsByFolderId[folderId] = data;
          state.collaborationStatusByFolderId[folderId] = "succeeded";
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
        state.collaborationStatusByFolderId[action.meta.arg] = "failed";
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
        for (const rows of Object.values(state.collaborationsByFolderId)) {
          for (const row of rows) {
            if (row.id !== collaborationId) continue;
            if (role) row.role = role;
            if (canViewPath !== undefined) row.can_view_path = canViewPath;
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
