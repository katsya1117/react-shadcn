import { useState, type FormEvent } from "react";
import { useSelector } from "react-redux";
import { UserRoundCog } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useImpersonation } from "@/hooks/useImpersonation";
import { userSelector } from "@/redux/slices/userSlice";

/** 擬似ログイン中に、ヘッダーの下へ出す帯。誰として見ているかと、解除ボタン */
export const ImpersonationBanner = () => {
  const impersonation = useSelector(userSelector.impersonationSelector());
  const loginUser = useSelector(userSelector.loginUserSelector());
  const { stop } = useImpersonation();

  if (!impersonation) return null;

  const original = impersonation.originalUserInfo;
  return (
    <div
      role="status"
      data-testid="impersonation-banner"
      className="flex items-center justify-center gap-3 bg-amber-100 px-4 py-1.5 text-sm text-amber-900"
    >
      <UserRoundCog className="h-4 w-4 shrink-0" />
      <span className="truncate">
        擬似ログイン中: {loginUser?.user_cd}（{loginUser?.disp_name}）として表示
        / 本人: {original.user_cd}
      </span>
      <Button size="sm" variant="outline" onClick={stop}>
        解除
      </Button>
    </div>
  );
};

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

/** ユーザーコードを入力して、擬似ログインを開始するダイアログ */
export const ImpersonationDialog = ({ open, onOpenChange }: DialogProps) => {
  const [userCd, setUserCd] = useState("");
  const [busy, setBusy] = useState(false);
  const { startByCd } = useImpersonation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!userCd.trim()) return;
    setBusy(true);
    const ok = await startByCd(userCd);
    setBusy(false);
    if (ok) {
      setUserCd("");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>擬似ログイン</DialogTitle>
            <DialogDescription>
              入力したユーザーとして画面を表示します（保守用）。再読み込みか、解除で本人に戻ります。
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="ユーザーコード"
            placeholder="ユーザーコード（例: u002）"
            value={userCd}
            onChange={(e) => setUserCd(e.target.value)}
            autoFocus
          />
          <DialogFooter>
            <Button type="submit" disabled={busy || !userCd.trim()}>
              開始
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
