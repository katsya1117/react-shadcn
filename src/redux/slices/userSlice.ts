// src/redux/slices/userSlice.ts

import {
  createAsyncThunk,
  createSelector,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";

import {
  BoxApi,
  UsersApi,
  ADUserApi,
  type AccessToken,
  type PaginationResultMUser,
  type PaginationResultAdUserList,
  type UserInfo,
  type UserSearchParams,
  type UserUpdateParams,
  type AdUserSearchParams,
  type UserCreationParams,
} from "@/api";

import Config from "@/config/apiConfig";
import {
  initialSliceError,
  rejectedMessage,
  setSliceError,
  parseApiError,
  type SliceError,
} from "@/redux/common/error";

import type { AppRootState } from "@/redux/store";
import type { MultiValue } from "react-select";
import type { AutoCompleteData } from "@/api";

/**
 * UserSlice
 * ユーザー関連slice
 */

// スライス名
const sliceName = "user";

// 利用するAPI
const userApi = new UsersApi(Config.apiConfig);
const boxApi = new BoxApi(Config.apiConfig);
const adUserApi = new ADUserApi(Config.apiConfig);

/** ログインユーザー情報取得 Action */
export const getLoginUserInfo = createAsyncThunk(
  `${sliceName}/getLoginUserInfo`,
  async (userCd: string) => {
    const response = userApi.getUser(userCd, Config.apiOption);
    return (await response).data;
  },
);

/**
 * ログインユーザー情報の取り直し Action。
 *
 * 権限に影響しうる更新（ユーザー・センターの作成/更新/削除）が成功したときに呼ぶ。
 * どのメニューへ移っても、更新の時点で取り直されるので、画面ごとの対応は要らない。
 *
 * getLoginUserInfo との違い:
 * - isLoading を立てない（isLoading はユーザー一覧の読み込みとも共有で、取り直しの間に一覧が読み込み表示になるのを避ける）
 * - 失敗しても、エラーを出さず、今の情報を残す（呼び出し元の保存の成否に影響させない）
 * - ログインユーザーが未設定（loginUserCd が空）のときは何もしない
 */
export const refreshLoginUser = createAsyncThunk(
  `${sliceName}/refreshLoginUser`,
  async (_: void, { getState }) => {
    const userCd = (getState() as AppRootState).user?.loginUserCd;
    if (!userCd) return null;
    const response = await userApi.getUser(userCd, Config.apiOption);
    return response.data;
  },
);

/** 擬似ログインを使えるユーザーか（仮決め: 権限コードが admin = システム管理者） */
export const isSystemAdmin = (info: UserInfo | undefined) =>
  info?.user?.perm_cd === "admin";

/**
 * 擬似ログイン開始 Action（保守用。別ユーザーの画面の見え方を再現する）。
 *
 * - 実行できるのはシステム管理者だけ。擬似ログイン中は、本人（元のログインユーザー）で判定する
 * - 対象ユーザーが見つからないときは、失敗にする
 * - 成功すると、ログインユーザーが対象ユーザーに入れ替わる（API ヘッダの x-jcl-user も入れ替わる）
 */
export const startImpersonation = createAsyncThunk(
  `${sliceName}/startImpersonation`,
  async (userCd: string, { getState }) => {
    const { loginUserInfo, impersonation } = (getState() as AppRootState).user;
    const actor = impersonation?.originalUserInfo ?? loginUserInfo;
    if (!isSystemAdmin(actor)) {
      throw new Error("擬似ログインはシステム管理者のみ利用できます。");
    }
    const response = await userApi.getUser(userCd.trim(), Config.apiOption);
    const info = response.data;
    if (!info?.user?.user_name && !info?.disp_name) {
      throw new Error(`ユーザー「${userCd}」が見つかりません。`);
    }
    return info;
  },
);

/** ユーザー一覧取得 Action */
export const getUserList = createAsyncThunk(
  `${sliceName}/getUserList`,
  async (param: UserSearchParamsExt) => {
    const response = userApi.getUserList(
      param.user_name,
      param.user_account,
      param.user_email,
      param.center_cd_list,
      param.delete_flag,
      param.sort,
      param.order,
      param.page,
      param.per_page,
      Config.apiOption,
    );
    return (await response).data;
  },
);

/** ユーザー情報取得 Action */
export const getUserInfo = createAsyncThunk(
  `${sliceName}/getUserInfo`,
  async (userCd: string) => {
    const response = userApi.getUser(userCd, Config.apiOption);
    return (await response).data;
  },
);

export const updateUserInfo = createAsyncThunk(
  `${sliceName}/updateUserInfo`,
  async (
    param: { userCd: string; params: UserUpdateParams },
    { rejectWithValue, dispatch },
  ) => {
    try {
      const response = await userApi.updateUser(
        param.userCd,
        param.params,
        Config.apiOption,
      );
      // 権限が変わった可能性があるので、ログインユーザーの情報を取り直す（待たない）
      void dispatch(refreshLoginUser());
      return response.data;
    } catch (e) {
      return rejectWithValue(parseApiError(e));
    }
  },
);

export const getAdUserList = createAsyncThunk(
  `${sliceName}/getAdUserList`,
  async (param: AdUserSearchParams) => {
    const response = adUserApi.getAdUserList(
      param.account_name,
      param.mail_addr,
      param.distinguished_name,
      param.organization_unit,
      param.status,
      param.sort,
      param.order,
      param.page,
      param.per_page,
      Config.apiOption,
    );
    return (await response).data;
  },
);

export const userCreation = createAsyncThunk(
  `${sliceName}/userCreation`,
  async (param: UserCreationParams, { rejectWithValue, dispatch }) => {
    try {
      const response = await userApi.createUser(param, Config.apiOption);
      void dispatch(refreshLoginUser());
      return response.data;
    } catch (e) {
      return rejectWithValue(parseApiError(e));
    }
  },
);

/** ユーザー削除 Action */
export const removeUser = createAsyncThunk(
  `${sliceName}/removeUser`,
  async (userCd: string, { rejectWithValue, dispatch }) => {
    try {
      const response = await userApi.removeUser(userCd, Config.apiOption);
      void dispatch(refreshLoginUser());
      return response.data;
    } catch (e) {
      return rejectWithValue(parseApiError(e));
    }
  },
);

/** BoxAccountId 取得 Action */
export const getBoxAccountId = createAsyncThunk(
  `${sliceName}/getBoxAccountId`,
  async (userCd: string) => {
    const response = boxApi.getBoxAccountId(userCd, Config.apiOption);
    return (await response).data;
  },
);

/** BoxAccessToken 取得 Action */
export const getBoxAccessToken = createAsyncThunk(
  `${sliceName}/getBoxAccessToken`,
  async (accountId: string) => {
    const response = boxApi.getContentsPickerToken(accountId, Config.apiOption);
    return (await response).data;
  },
);

export interface UserSearchParamsExt extends UserSearchParams {
  auto_complete?: MultiValue<AutoCompleteData>;
}

// UserState の型定義
interface UserState {
  isLogin: boolean;
  isLoading: boolean;
  error: SliceError;

  loginUserCd: string;
  loginUserInfo: UserInfo | undefined;
  /** 擬似ログイン中のとき、元（本人）のログインユーザー。メモリのみで保持し、再読み込みで本人に戻る */
  impersonation:
    | { originalUserCd: string; originalUserInfo: UserInfo }
    | undefined;

  list: {
    searchCondition: UserSearchParamsExt | undefined;
    data: PaginationResultMUser | undefined;
  };

  // AD連携で利用する一覧
  adList: {
    searchCondition: AdUserSearchParams | undefined;
    data: PaginationResultAdUserList | undefined;
  };

  target: UserInfo | undefined;

  box: {
    boxAccountId: string;
    token: AccessToken | undefined;
    tokenDt: number;
  };
  searchResultDisp: {
    settingSearched: boolean;
    addSearched: boolean;
  };
}

// userState の初期値
export const initialState: UserState = {
  isLogin: false,
  isLoading: false,
  error: initialSliceError,
  loginUserCd: "",
  loginUserInfo: undefined,
  impersonation: undefined,
  list: {
    searchCondition: undefined,
    data: undefined,
  },
  adList: {
    searchCondition: undefined,
    data: undefined,
  },
  target: undefined,
  box: {
    boxAccountId: "",
    token: undefined,
    tokenDt: -1,
  },
  searchResultDisp: {
    settingSearched: false,
    addSearched: false,
  },
};

/** ログインユーザー情報を state に反映し、API のカスタムヘッダも更新する（getLoginUserInfo / refreshLoginUser で共通） */
const applyLoginUserInfo = (state: UserState, info: UserInfo) => {
  state.loginUserInfo = info;
  state.isLogin = true;
  Config.apiOption.headers = {
    "x-jcl-user": String(info.user?.user_cd ?? "unknown user"),
  };
};

// slice定義
const userSlice = createSlice({
  name: sliceName,
  initialState,
  reducers: {
    setUserId: (state, action: PayloadAction<string>) => {
      state.isLogin = true;
      state.loginUserCd = action.payload;
    },
    /** 擬似ログインを終了し、本人に戻す */
    stopImpersonation: (state) => {
      if (!state.impersonation) return;
      const { originalUserCd, originalUserInfo } = state.impersonation;
      state.impersonation = undefined;
      state.loginUserCd = originalUserCd;
      applyLoginUserInfo(state, originalUserInfo);
    },
    resetCondition: (state) => {
      state.list.searchCondition = undefined;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getLoginUserInfo.pending, (state, action) => {
        state.loginUserCd = action.meta.arg;
        state.isLoading = true;
        state.error = initialSliceError;
      })
      .addCase(getLoginUserInfo.fulfilled, (state, action) => {
        if (action.payload !== null) {
          applyLoginUserInfo(state, action.payload);
        } else {
          state.error = setSliceError(
            "データの取得に失敗しました。",
            "not found payload",
          );
        }
        state.isLoading = false;
      })
      .addCase(getLoginUserInfo.rejected, (state) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
      });

    // 取り直し（refreshLoginUser）: isLoading・error には触れない。失敗したら、今の情報を残す
    builder.addCase(refreshLoginUser.fulfilled, (state, action) => {
      if (action.payload) applyLoginUserInfo(state, action.payload);
    });

    // 擬似ログイン: 初回だけ本人の情報を退避する（入れ替えの連続でも、退避先は本人のまま）
    builder.addCase(startImpersonation.fulfilled, (state, action) => {
      if (!state.impersonation && state.loginUserInfo) {
        state.impersonation = {
          originalUserCd: state.loginUserCd,
          originalUserInfo: state.loginUserInfo,
        };
      }
      state.loginUserCd = action.payload.user_cd ?? action.meta.arg.trim();
      applyLoginUserInfo(state, action.payload);
    });

    builder
      // getUserList
      .addCase(getUserList.pending, (state, action) => {
        state.isLoading = true;
        state.error = initialSliceError;
        state.list.searchCondition = {
          ...action.meta.arg,
          auto_complete: action.meta.arg.auto_complete
            ? [...action.meta.arg.auto_complete]
            : undefined,
        };
      })
      .addCase(getUserList.fulfilled, (state, action) => {
        if (action.payload !== null) {
          state.list.data = action.payload;
          state.searchResultDisp.settingSearched = true;
        } else {
          state.error = setSliceError(
            "データの取得に失敗しました。",
            "not found payload",
          );
        }
        state.isLoading = false;
      })
      .addCase(getUserList.rejected, (state) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
      });
    builder
      .addCase(getUserInfo.pending, (state) => {
        state.isLoading = true;
        state.error = initialSliceError;
      })
      .addCase(getUserInfo.fulfilled, (state, action) => {
        if (action.payload !== null) {
          state.target = action.payload;
        } else {
          state.error = setSliceError(
            "データの取得に失敗しました。",
            "not found payload",
          );
        }
        state.isLoading = false;
      })
      .addCase(getUserInfo.rejected, (state) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
      });
    builder
      .addCase(updateUserInfo.pending, () => {
        // state.error = initialSliceError;
      })
      .addCase(updateUserInfo.fulfilled, () => {
        // if (action.payload !== null) {
        //   state.error = initialSliceError;
        // } else {
        //   state.error = setSliceError("データの更新に失敗しました。", "invalid response");
        // }
      })
      .addCase(updateUserInfo.rejected, () => {
        // state.error = setSliceError(
        //   typeof action.payload === "string" ? action.payload : rejectedMessage,
        // );
      });

    builder
      // removeUser
      .addCase(removeUser.pending, () => {
        // state.error = initialSliceError;
      })
      .addCase(removeUser.fulfilled, () => {
        // if (action.payload !== null) {
        //   state.error = initialSliceError;
        // } else {
        //   state.error = setSliceError("削除に失敗しました", "Failed to delete user");
        // }
      })
      .addCase(removeUser.rejected, () => {
        // state.error = setSliceError(
        //   typeof action.payload === "string" ? action.payload : rejectedMessage,
        // );
      });
    builder
      .addCase(getAdUserList.pending, (state, action) => {
        state.isLoading = true;
        state.error = initialSliceError;
        state.adList.searchCondition = action.meta.arg;
      })
      .addCase(getAdUserList.fulfilled, (state, action) => {
        if (action.payload !== null) {
          state.adList.data = action.payload;
          state.searchResultDisp.addSearched = true;
        } else {
          state.error = setSliceError(
            "データの取得に失敗しました",
            "not found payload",
          );
        }
        state.isLoading = false;
      })
      .addCase(getAdUserList.rejected, (state) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
      });
    builder
      // userCreation（楽観的更新: 作成中の一覧に即時反映し、失敗時はロールバック）
      .addCase(userCreation.pending, (state, action) => {
        state.error = initialSliceError;

        if (state.list.data) {
          const optimisticUser: UserInfo = {
            user: {
              user_cd: action.meta.arg.user_cd,
              disp_name: action.meta.arg.disp_name,
              user_account: action.meta.arg.account,
              email: action.meta.arg.email,
              language_code: action.meta.arg.language_code,
            },
            user_cd: action.meta.arg.user_cd,
            disp_name: action.meta.arg.disp_name,
            email: action.meta.arg.email,
          };

          state.list.data.data = [optimisticUser, ...state.list.data.data];
          state.list.data.items = state.list.data.data;
        }
      })
      .addCase(userCreation.fulfilled, (state, action) => {
        if (action.payload?.ok !== true) {
          state.error = setSliceError(
            "ユーザーの作成に失敗しました。",
            "invalid response",
          );
          return;
        }
        // 成功時は pending で追加した楽観的データをそのまま確定として扱う

        // AD検索結果一覧側もローカル更新（登録済みステータスへ反映）
        // ADユーザーAPIはステートレスなモックのため、再フェッチでは反映されない
        if (state.adList.data) {
          const target = state.adList.data.data.find(
            (u) => u.mail_addr === action.meta.arg.email,
          );
          if (target) {
            target.status1 = "1";
            target.status2 = "1";
          }
        }
      })
      .addCase(userCreation.rejected, (state, action) => {
        // ロールバック: pending で追加した楽観的データを取り除く
        if (state.list.data) {
          state.list.data.data = state.list.data.data.filter(
            (u) => u.user_cd !== action.meta.arg.user_cd,
          );
          state.list.data.items = state.list.data.data;
        }

        state.error = setSliceError(
          typeof action.payload === "string" ? action.payload : rejectedMessage,
        );
      });

    builder
      // getBoxAccountId
      .addCase(getBoxAccountId.pending, (state) => {
        state.isLoading = true;
        state.error = initialSliceError;
      })
      .addCase(getBoxAccountId.fulfilled, (state, action) => {
        if (action.payload !== null) {
          state.box.boxAccountId = action.payload;
        } else {
          state.error = setSliceError("Boxアカウントが不明です");
        }
        state.isLoading = false;
      })
      .addCase(getBoxAccountId.rejected, (state) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
      });

    builder
      // getBoxAccessToken
      .addCase(getBoxAccessToken.pending, (state) => {
        state.isLoading = true;
        state.error = initialSliceError;
      })
      .addCase(getBoxAccessToken.fulfilled, (state, action) => {
        if (action.payload !== null) {
          state.box.token = action.payload;
          state.box.tokenDt = Date.now();
        } else {
          state.error = setSliceError("Box接続トークン発行に失敗しました。");
        }
        state.isLoading = false;
      })
      .addCase(getBoxAccessToken.rejected, (state) => {
        state.isLoading = false;
        state.error = setSliceError(rejectedMessage);
      });
  },
});

// action export
export const userActions = userSlice.actions;

// selector
const userRootSelector = (state: AppRootState) => state.user;

export const userSelector = {
  loginUserSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.loginUserInfo;
    }),

  impersonationSelector: () =>
    createSelector(userRootSelector, (state) => state.impersonation),

  /** 擬似ログインを使えるか（本人がシステム管理者か。擬似ログイン中も本人で判定） */
  canImpersonateSelector: () =>
    createSelector(userRootSelector, (state) =>
      isSystemAdmin(state.impersonation?.originalUserInfo ?? state.loginUserInfo),
    ),

  loginUserCdSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.loginUserCd;
    }),

  isLoadingSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.isLoading;
    }),

  isLoginSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.isLogin;
    }),

  userSearchConditionSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.list.searchCondition;
    }),
  // 互換用エイリアス（既存画面が参照）

  userListSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.list.data;
    }),
  userTargetSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.target;
    }),
  // AD連携の一覧
  adUserListSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.adList.data;
    }),

  adUserSearchConditionSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.adList.searchCondition;
    }),

  // UserManage が参照する互換用セレクタ（モックでは常に undefined）
  searchResultDispSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.searchResultDisp;
    }),
};
export const boxSelector = {
  accountIdSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.box.boxAccountId;
    }),

  tokenSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.box.token;
    }),

  tokenDtSelector: () =>
    createSelector(userRootSelector, (state) => {
      return state.box.tokenDt;
    }),
};

export const userSliceReducer = userSlice.reducer;
