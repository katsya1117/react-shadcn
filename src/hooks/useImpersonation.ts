import { useEffect } from "react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router";

import { toast } from "@/components/ui/sonner";
import { useAppDispatch } from "@/redux/hooks";
import {
  startImpersonation,
  userActions,
  userSelector,
} from "@/redux/slices/userSlice";

/** 擬似ログインを開始する URL パラメータ名（例: ?impersonate=u002） */
const IMPERSONATE_PARAM = "impersonate";

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "擬似ログインに失敗しました。";

/**
 * 擬似ログインの開始・終了の処理。
 * - startByCd: ユーザーコードで開始（失敗したら、トーストを出して false）
 * - stop: 終了して本人に戻る（URL パラメータが残っていれば、外す）
 */
export const useImpersonation = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  const removeParam = () => {
    const params = new URLSearchParams(search);
    if (!params.has(IMPERSONATE_PARAM)) return;
    params.delete(IMPERSONATE_PARAM);
    const rest = params.toString();
    navigate(`${pathname}${rest ? `?${rest}` : ""}`, { replace: true });
  };

  const startByCd = async (userCd: string) => {
    try {
      await dispatch(startImpersonation(userCd)).unwrap();
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };

  const stop = () => {
    dispatch(userActions.stopImpersonation());
    removeParam();
  };

  return { startByCd, stop, removeParam };
};

/**
 * URL パラメータ ?impersonate=<userCd> で、擬似ログインを開始する。
 * システム管理者でないとき（ログインユーザーの読み込み前を含む）は、何もしない。
 * 失敗したときは、トーストを出して、パラメータを外す（再試行のループを防ぐ）。
 */
export const useImpersonateParam = () => {
  const { search } = useLocation();
  const target = new URLSearchParams(search).get(IMPERSONATE_PARAM)?.trim();
  const canImpersonate = useSelector(userSelector.canImpersonateSelector());
  const currentCd = useSelector(userSelector.loginUserCdSelector());
  const { startByCd, removeParam } = useImpersonation();

  useEffect(() => {
    if (!target || !canImpersonate || currentCd === target) return;
    void startByCd(target).then((ok) => {
      if (!ok) removeParam();
    });
    // startByCd / removeParam は毎回作り直されるので、依存に入れない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, canImpersonate, currentCd]);
};

