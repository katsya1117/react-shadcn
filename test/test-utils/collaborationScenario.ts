/*
 * コラボレーター一覧の「シナリオテスト」用の部品。
 *
 * 目的: 「Box の一覧が、変更の直後は古い」状況を、意図どおりに再現し、
 *       テストを、「前提 → 操作 → Box の状態 → 期待」の、文章のように書けるようにする。
 *
 * 使い方（例）:
 *
 *   const box = new FakeBox({ R: undefined, A: "R", B: "A" });  // フォルダの親子関係（子: 親）
 *   box.最初からいる("A", 田中);                                  // フォルダ A に、田中さんが、最初からいる
 *   const 画面 = new 画面操作(box, "R");                          // 領域のルートが R の画面
 *   await 画面.フォルダを開く("A");
 *   await 画面.削除("田中");                                      // 削除する（Box は、まだ古い一覧を返す）
 *   await 画面.フォルダを開く("B");
 *   await 画面.フォルダを開く("A");                               // 取得すると、Box は、古い一覧（田中あり）を返す
 *   expect(画面.名前一覧()).toEqual([]);                          // それでも、田中さんは、画面に出ない
 *
 * 2 つの部品:
 *   FakeBox   偽の Box。変更は、すぐ「実態」に反映されるが、一覧には、追いつくまで反映されない（結果整合）。
 *   画面操作   SS 画面の、操作と表示を、store（slice と selector）を通して再現する。React は使わない。
 */
import { jest } from "@jest/globals";
import { configureStore } from "@reduxjs/toolkit";

import { BoxApi } from "@/api";
import type { GetFolderCollaborationsResponse } from "@/api";
import { findDuplicateCollaboration } from "@/pages/ssHelpers";
import {
  createCollaborations,
  deleteCollaborations,
  getFolderCollaborations,
  ssActions,
  ssSelector,
  ssSliceReducer,
  updateCollaborations,
} from "@/redux/slices/ssSlice";

export type 人 = { id: string; name: string };
export type ロール = "editor" | "viewer";
/** フォルダの親子関係。{ 子のID: 親のID }。ルートは、親が undefined */
export type フォルダの親子 = Record<string, string | undefined>;

type 行 = { id: string; 設定元: string; ロール: ロール; 人: 人 };
type 変更 =
  | { 種類: "追加"; 行: 行 }
  | { 種類: "削除"; id: string }
  | { 種類: "ロール"; id: string; ロール: ロール };

const 応答の形にする = (row: 行): GetFolderCollaborationsResponse => ({
  id: row.id,
  role: row.ロール,
  can_view_path: true,
  accessible_by: { id: row.人.id, type: "user", name: row.人.name },
  item: { id: row.設定元, type: "folder", name: row.設定元 },
});

/**
 * 偽の Box。
 *
 * - 「実態」: すべての変更を、順に適用した結果。変更は、すぐ、実態に反映される。
 * - 「一覧に見える内容」: 実態のうち、最初の n 件の変更だけを、適用した結果。
 *   既定では、変更が、一覧に反映されない（古いまま）。追いつく() で、実態に追いつく。
 * - フォルダの一覧には、そのフォルダ自身の設定と、祖先の設定（継承行）が、同じ ID で入る。
 *   継承行の item.id（設定元）は、祖先のフォルダを指す。
 */
export class FakeBox {
  private 変更の履歴: 変更[] = [];
  /** 一覧に見える変更の件数（履歴の先頭から、この件数だけが、見える） */
  private 見える件数 = 0;
  private 遅れる = true;
  private 連番 = 0;
  private 取得に失敗するフォルダ = new Set<string>();
  private 変更が失敗する = false;
  private 追加の応答にIDが無い = false;
  private 取得回数 = 0;

  constructor(readonly 親子: フォルダの親子) {}

  // ----- 準備 -----

  /** Box の API を、この偽物に差し替える。テストの終わりに、jest.restoreAllMocks() で戻す */
  差し替える() {
    jest
      .spyOn(BoxApi.prototype, "getFolderCollaborations")
      .mockImplementation((async (folderId: string) => {
        this.取得回数 += 1;
        if (this.取得に失敗するフォルダ.has(folderId)) {
          throw new Error("一覧の取得に失敗");
        }
        const 設定元の候補 = [folderId, ...this.祖先(folderId)];
        const rows = this.適用する(this.見える件数).filter((row) =>
          設定元の候補.includes(row.設定元),
        );
        return { data: rows.map(応答の形にする) };
      }) as never);

    jest
      .spyOn(BoxApi.prototype, "createCollaborations")
      .mockImplementation((async (params: {
        folderId: string;
        collaboratorId?: string;
        collaboratorName?: string;
        role: ロール;
      }) => {
        if (this.変更が失敗する) throw new Error("追加に失敗");
        const すでにいる = this.実態().some(
          (row) =>
            row.設定元 === params.folderId &&
            row.人.id === params.collaboratorId,
        );
        // サーバー側の重複チェック（画面の一覧に出ていなくても、実態で判定する）
        if (すでにいる) throw new Error("同じコラボレーターが、すでにいる");
        const row: 行 = {
          id: this.次のID(),
          設定元: params.folderId,
          ロール: params.role,
          人: {
            id: params.collaboratorId ?? "",
            name: params.collaboratorName ?? "",
          },
        };
        this.記録する({ 種類: "追加", 行: row });
        return { data: this.追加の応答にIDが無い ? {} : 応答の形にする(row) };
      }) as never);

    jest
      .spyOn(BoxApi.prototype, "deleteCollaborations")
      .mockImplementation((async (collaborationId: string) => {
        if (this.変更が失敗する) throw new Error("削除に失敗");
        // すでに消えている行の削除は、失敗する（Box の 404 に相当）
        if (!this.実態().some((row) => row.id === collaborationId)) {
          throw new Error("対象が見つからない");
        }
        this.記録する({ 種類: "削除", id: collaborationId });
        return { data: true };
      }) as never);

    jest
      .spyOn(BoxApi.prototype, "updateCollaboration")
      .mockImplementation((async (
        collaborationId: string,
        params: { role?: ロール },
      ) => {
        if (this.変更が失敗する) throw new Error("ロール変更に失敗");
        const row = this.実態().find((r) => r.id === collaborationId);
        // 対象が無いときは、応答が空
        if (!row) return { data: null };
        const ロール = params.role ?? row.ロール;
        this.記録する({ 種類: "ロール", id: collaborationId, ロール });
        return { data: 応答の形にする({ ...row, ロール }) };
      }) as never);
  }

  /** フォルダ folderId に、最初から、人がいる状態にする（一覧にも、すぐ見える）。行の ID を返す */
  最初からいる(設定元: string, 人: 人, ロール: ロール = "viewer"): string {
    const id = this.次のID();
    this.変更の履歴.push({ 種類: "追加", 行: { id, 設定元, ロール, 人 } });
    this.見える件数 = this.変更の履歴.length;
    return id;
  }

  // ----- Box の振る舞いの制御 -----

  /** 変更が、一覧に反映されるまで、遅れる（既定） */
  反映を遅らせる() {
    this.遅れる = true;
  }

  /** 変更が、すぐ、一覧に反映される（遅れなし） */
  すぐ反映する() {
    this.遅れる = false;
    this.見える件数 = this.変更の履歴.length;
  }

  /** 一覧が、実態に追いつく（これまでの変更が、すべて見える） */
  追いつく() {
    this.見える件数 = this.変更の履歴.length;
  }

  /** 一覧に、次の 1 件の変更だけを、反映する（「追加は見えるが、削除はまだ」のような途中経過を作る） */
  次の1件だけ反映する() {
    this.見える件数 = Math.min(this.変更の履歴.length, this.見える件数 + 1);
  }

  取得に失敗させる(folderId: string) {
    this.取得に失敗するフォルダ.add(folderId);
  }

  取得を元に戻す(folderId: string) {
    this.取得に失敗するフォルダ.delete(folderId);
  }

  /** 追加・削除・ロール変更が、サーバーのエラーで、失敗する */
  変更を失敗させる() {
    this.変更が失敗する = true;
  }

  /** 追加の応答に、行の ID が入らない */
  追加の応答にIDを入れない() {
    this.追加の応答にIDが無い = true;
  }

  // ----- 他の管理者の操作（画面を経由せず、Box に、直接、変更を入れる） -----

  他の管理者が追加する(設定元: string, 人: 人, ロール: ロール = "viewer"): string {
    const id = this.次のID();
    this.記録する({ 種類: "追加", 行: { id, 設定元, ロール, 人 } });
    return id;
  }

  他の管理者が削除する(id: string) {
    this.記録する({ 種類: "削除", id });
  }

  他の管理者がロールを変更する(id: string, ロール: ロール) {
    this.記録する({ 種類: "ロール", id, ロール });
  }

  // ----- 確認用 -----

  /** Box の実態で、フォルダ folderId に設定されている人の名前（継承は含まない） */
  実態の名前一覧(folderId: string): string[] {
    return this.実態()
      .filter((row) => row.設定元 === folderId)
      .map((row) => row.人.name)
      .sort();
  }

  一覧の取得回数() {
    return this.取得回数;
  }

  /** 祖先のフォルダ（親、祖父…の順） */
  祖先(folderId: string): string[] {
    const result: string[] = [];
    let parent = this.親子[folderId];
    while (parent) {
      result.push(parent);
      parent = this.親子[parent];
    }
    return result;
  }

  // ----- 内部 -----

  private 次のID() {
    this.連番 += 1;
    return `c${this.連番}`;
  }

  private 記録する(変更: 変更) {
    this.変更の履歴.push(変更);
    if (!this.遅れる) this.見える件数 = this.変更の履歴.length;
  }

  private 実態(): 行[] {
    return this.適用する(this.変更の履歴.length);
  }

  /** 履歴の先頭から count 件の変更を、順に適用した結果の行 */
  private 適用する(count: number): 行[] {
    let rows: 行[] = [];
    for (const 変更 of this.変更の履歴.slice(0, count)) {
      if (変更.種類 === "追加") rows = [...rows, 変更.行];
      if (変更.種類 === "削除") rows = rows.filter((r) => r.id !== 変更.id);
      if (変更.種類 === "ロール") {
        rows = rows.map((r) =>
          r.id === 変更.id ? { ...r, ロール: 変更.ロール } : r,
        );
      }
    }
    return rows;
  }
}

/**
 * SS 画面の、操作と表示。
 * 本物の store（ssSlice）と、表示用の selector を使うので、画面が読むのと、同じ内容が見える。
 */
export class 画面操作 {
  readonly store = configureStore({ reducer: { ss: ssSliceReducer } });
  現在のフォルダ: string;

  constructor(
    private readonly box: FakeBox,
    private readonly 領域のルート: string,
  ) {
    this.現在のフォルダ = 領域のルート;
    // 画面に入ったときに、いま操作する領域を、Redux に保存する（SS 画面の入口と同じ）
    this.store.dispatch(
      ssActions.setCurrentCenter({
        rootFolderId: 領域のルート,
        rootFolderName: 領域のルート,
        label: `${領域のルート}センター`,
      }),
    );
  }

  // ----- 操作 -----

  /**
   * フォルダを表示する（一覧は、取得せず、すでに手元にある内容を表示する）。
   * 現在のフォルダを、祖先の情報（path_collection）つきで、Redux に保存するだけ。
   */
  フォルダを表示する(folderId: string) {
    this.現在のフォルダ = folderId;
    this.store.dispatch(
      ssActions.setCurrentFolder({
        rootFolderId: this.領域のルート,
        folder: {
          id: folderId,
          name: folderId,
          pathCollection: {
            entries: this.box
              .祖先(folderId)
              .map((id) => ({ id, name: id })),
          },
        },
      }),
    );
  }

  /**
   * フォルダを開く。
   * 実際の画面と同じ順に、(1) 現在のフォルダを、祖先の情報（path_collection）つきで、Redux に保存し、
   * (2) Box から、そのフォルダの一覧を取得する。
   */
  async フォルダを開く(folderId: string) {
    this.フォルダを表示する(folderId);
    return this.store.dispatch(getFolderCollaborations(folderId));
  }

  /** 同じフォルダの一覧を、取得し直す */
  async 取得し直す() {
    return this.フォルダを開く(this.現在のフォルダ);
  }

  /** 現在のフォルダに、人を追加する */
  async 追加(人: 人, ロール: ロール = "viewer") {
    return this.store.dispatch(
      createCollaborations({
        folderId: this.現在のフォルダ,
        collaboratorId: 人.id,
        collaboratorType: "user",
        collaboratorName: 人.name,
        role: ロール,
        can_view_path: true,
      }),
    );
  }

  /** 画面に出ている、その名前の行を、削除する */
  async 削除(名前: string) {
    return this.store.dispatch(
      deleteCollaborations({ collaborationId: this.行(名前).id }),
    );
  }

  /** 画面に出ている、その名前の行の、ロールを変更する */
  async ロールを変更(名前: string, ロール: ロール) {
    return this.store.dispatch(
      updateCollaborations({
        collaborationId: this.行(名前).id,
        params: { role: ロール },
      }),
    );
  }

  // ----- 表示 -----

  /** いま、画面に出ている一覧（本物の一覧に、保留した変更を重ねたもの）。未取得なら undefined */
  private 表示用の行() {
    return ssSelector.collaborationRowsSelector(this.現在のフォルダ)(
      this.store.getState() as never,
    );
  }

  一覧() {
    return (this.表示用の行() ?? []).map((row) => ({
      id: row.id,
      名前: row.accessible_by?.name ?? "",
      ロール: row.role,
      設定元: row.item?.id ?? "",
    }));
  }

  /** 画面に出ている人の名前（並び順は、名前順） */
  名前一覧(): string[] {
    return this.一覧()
      .map((row) => row.名前)
      .sort();
  }

  /**
   * 追加の前に、画面の一覧（保留した変更を重ねたもの）で、重複と判定されるか。
   * 実際の画面（useCollaboratorActions.add）と同じ判定（findDuplicateCollaboration）を、同じ一覧に対して行う。
   * 一覧が未取得なら、判定しない（false）。
   */
  重複と判定されるか(人: 人): boolean {
    const rows = this.表示用の行();
    if (!rows) return false;
    return findDuplicateCollaboration(rows, 人.id, "user") !== undefined;
  }

  ロール(名前: string) {
    return this.一覧().find((row) => row.名前 === 名前)?.ロール;
  }

  設定元(名前: string) {
    return this.一覧().find((row) => row.名前 === 名前)?.設定元;
  }

  /** 保留した変更（メモ） */
  メモ() {
    return this.store.getState().ss.pendingChanges;
  }

  /** そのフォルダの、一覧の取得状態（idle / loading / succeeded / failed） */
  取得状態(folderId: string = this.現在のフォルダ) {
    return ssSelector.collaborationStatusSelector(folderId)(
      this.store.getState() as never,
    );
  }

  private 行(名前: string) {
    const row = this.一覧().find((r) => r.名前 === 名前);
    if (!row) throw new Error(`画面に「${名前}」が出ていない`);
    return row;
  }
}
