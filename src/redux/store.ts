import { configureStore } from "@reduxjs/toolkit";
import jobsReducer from "./slices/jobSlice";
import { userSliceReducer } from "./slices/userSlice";
import { autoCompleteReducer } from "./slices/autoCompleteSlice";
import { centerSliceReducer } from "./slices/centerSlice";
import { uiSliceReducer } from "./slices/uiSlice";
import { permissionReducer } from "./slices/permissionSlice";
import { ssSliceReducer } from "./slices/ssSlice";
import { sharedAreaSliceReducer } from "./slices/sharedAreaSlice";

export const store = configureStore({
  reducer: {
    jobs: jobsReducer,
    user: userSliceReducer,
    autoComplete: autoCompleteReducer,
    center: centerSliceReducer,
    ui: uiSliceReducer,
    permission: permissionReducer,
    ss: ssSliceReducer,
    sharedArea: sharedAreaSliceReducer,
  },
  // 開発時のみ、Redux DevTools の Trace タブで action の dispatch 元を追えるようにする。
  // RTK は本番ビルドで devTools を自動的に無効にするため、本番には影響しない。
  devTools: { trace: true, traceLimit: 25 },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export type AppRootState = RootState;
