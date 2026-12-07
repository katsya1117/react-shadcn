import type { GetFolderCollaborationsResponse } from "@/api";
import {
  PENDING_TTL_MS,
  applyPendingChanges,
  evaluateMutationConvergence,
  getAncestorIds,
  reconcilePendingMutations,
  type PendingChange,
} from "@/redux/slices/ssPendingChanges";

const row = (
  id: string,
  role: "editor" | "viewer" = "viewer",
  originId = "A",
): GetFolderCollaborationsResponse => ({
  id,
  role,
  can_view_path: true,
  accessible_by: { id: `u-${id}`, name: `User ${id}`, type: "user" },
  item: { id: originId, type: "folder", name: originId },
});

const NOW = 1_000_000;

const del = (
  collaborationId: string,
  { folderId = "A", hasAppeared = true, at = NOW } = {},
): PendingChange => ({
  id: `delete:${collaborationId}:${at}`,
  at,
  type: "delete",
  folderId,
  collaborationId,
  hasAppeared,
});
const upd = (
  collaborationId: string,
  role: "editor" | "viewer",
  { folderId = "A", at = NOW } = {},
): PendingChange => ({
  id: `update:${collaborationId}:${at}`,
  at,
  type: "update",
  folderId,
  collaborationId,
  role,
});
const crt = (rowId: string, { folderId = "A", at = NOW } = {}): PendingChange => ({
  id: `create:${rowId}:${at}`,
  at,
  type: "create",
  folderId,
  row: row(rowId, "viewer", folderId),
});

describe("evaluateMutationConvergence", () => {
  describe("create", () => {
    it("追加した行が一覧にあれば、収束", () => {
      expect(evaluateMutationConvergence(crt("c9"), [row("c9")]).converged).toBe(true);
    });
    it("追加した行が一覧に無ければ、未収束", () => {
      expect(evaluateMutationConvergence(crt("c9"), [row("c1")]).converged).toBe(false);
    });
  });

  describe("update", () => {
    it("該当の行が、期待どおりのロールなら、収束", () => {
      expect(
        evaluateMutationConvergence(upd("c1", "editor"), [row("c1", "editor")]).converged,
      ).toBe(true);
    });
    it("ロールが古いままなら、未収束", () => {
      expect(
        evaluateMutationConvergence(upd("c1", "editor"), [row("c1", "viewer")]).converged,
      ).toBe(false);
    });
    it("変更後のロールが、記録の時点の本物のロール（roleBefore）と同じなら、一覧が同じ値でも、未収束（古い一覧と区別できない）", () => {
      const mutation: PendingChange = { ...upd("c1", "viewer"), roleBefore: "viewer" };
      expect(evaluateMutationConvergence(mutation, [row("c1", "viewer")]).converged).toBe(false);
    });
    it("roleBefore が、変更後のロールと違えば、一覧が変更後のロールになった時点で、収束", () => {
      const mutation: PendingChange = { ...upd("c1", "editor"), roleBefore: "viewer" };
      expect(evaluateMutationConvergence(mutation, [row("c1", "editor")]).converged).toBe(true);
    });
    it("該当の行が無ければ、未収束（行が無いことは、追いついた証拠にならない）", () => {
      expect(evaluateMutationConvergence(upd("c1", "editor"), []).converged).toBe(false);
    });
  });

  describe("delete", () => {
    it("一度出たことがあり、いま無ければ、収束", () => {
      expect(
        evaluateMutationConvergence(del("c1", { hasAppeared: true }), [row("c2")]).converged,
      ).toBe(true);
    });
    it("行が、まだ残っていれば、未収束", () => {
      expect(
        evaluateMutationConvergence(del("c1", { hasAppeared: true }), [row("c1")]).converged,
      ).toBe(false);
    });
    it("一度も出ていなくて、いま無いなら、未収束（最初から出ていないだけかもしれない）", () => {
      const result = evaluateMutationConvergence(del("c1", { hasAppeared: false }), [row("c2")]);
      expect(result.converged).toBe(false);
      expect(result.nextMutation).toMatchObject({ hasAppeared: false });
    });
    it("一度も出ていなかった行が、いま出ていれば、hasAppeared を true にして、未収束", () => {
      const result = evaluateMutationConvergence(del("c1", { hasAppeared: false }), [row("c1")]);
      expect(result.converged).toBe(false);
      expect(result.nextMutation).toMatchObject({ hasAppeared: true });
    });
  });
});

describe("reconcilePendingMutations", () => {
  const base = { now: NOW + 1000 };

  it("メモが無ければ、何も返さない", () => {
    expect(
      reconcilePendingMutations({ ...base, pendingChanges: [], fetchedFolderId: "A", items: [] }),
    ).toEqual({ pendingChanges: [], expiredChanges: [] });
  });

  it("取得したフォルダが、メモの folderId と同じで、追いついていれば、捨てる", () => {
    const result = reconcilePendingMutations({
      ...base,
      pendingChanges: [del("c1")],
      fetchedFolderId: "A",
      items: [row("c2")],
    });
    expect(result).toEqual({ pendingChanges: [], expiredChanges: [] });
  });

  it("追いついていなければ、保持する", () => {
    const mutation = del("c1");
    const result = reconcilePendingMutations({
      ...base,
      pendingChanges: [mutation],
      fetchedFolderId: "A",
      items: [row("c1")],
    });
    expect(result.pendingChanges).toEqual([mutation]);
    expect(result.expiredChanges).toEqual([]);
  });

  it("削除の hasAppeared の更新を、保持するメモに反映する", () => {
    const result = reconcilePendingMutations({
      ...base,
      pendingChanges: [del("c1", { hasAppeared: false })],
      fetchedFolderId: "A",
      items: [row("c1")],
    });
    expect(result.pendingChanges).toEqual([del("c1", { hasAppeared: true })]);
  });

  it("子孫のフォルダの取得では、判定しない（行が無くても、収束と見なさない）", () => {
    const mutation = del("c1", { folderId: "A" });
    const result = reconcilePendingMutations({
      ...base,
      pendingChanges: [mutation],
      fetchedFolderId: "B",
      items: [],
    });
    expect(result.pendingChanges).toEqual([mutation]);
  });

  it("期限を過ぎて、追いついていなければ、黙って捨てる（expiredChanges に入れる）", () => {
    const mutation = del("c1");
    const result = reconcilePendingMutations({
      pendingChanges: [mutation],
      fetchedFolderId: "A",
      items: [row("c1")],
      now: NOW + PENDING_TTL_MS,
    });
    expect(result).toEqual({ pendingChanges: [], expiredChanges: [mutation] });
  });

  it("期限の直前は、まだ保持する", () => {
    const mutation = del("c1");
    const result = reconcilePendingMutations({
      pendingChanges: [mutation],
      fetchedFolderId: "A",
      items: [row("c1")],
      now: NOW + PENDING_TTL_MS - 1,
    });
    expect(result.pendingChanges).toEqual([mutation]);
    expect(result.expiredChanges).toEqual([]);
  });

  it("期限を過ぎていても、同じ取得で追いついていれば、期限切れにしない", () => {
    const result = reconcilePendingMutations({
      pendingChanges: [del("c1")],
      fetchedFolderId: "A",
      items: [],
      now: NOW + PENDING_TTL_MS + 1,
    });
    expect(result).toEqual({ pendingChanges: [], expiredChanges: [] });
  });

  it("無関係なフォルダの取得でも、期限切れは捨てる", () => {
    const mutation = del("c1", { folderId: "A" });
    const result = reconcilePendingMutations({
      pendingChanges: [mutation],
      fetchedFolderId: "X",
      items: [],
      now: NOW + PENDING_TTL_MS,
    });
    expect(result.expiredChanges).toEqual([mutation]);
  });

  it("ttlMs を指定できる", () => {
    const result = reconcilePendingMutations({
      pendingChanges: [del("c1")],
      fetchedFolderId: "A",
      items: [row("c1")],
      now: NOW + 10,
      ttlMs: 10,
    });
    expect(result.expiredChanges).toHaveLength(1);
  });

  it("複数のメモを、それぞれ判定する", () => {
    const kept = upd("c2", "editor");
    const result = reconcilePendingMutations({
      ...base,
      pendingChanges: [del("c1"), kept, crt("c9")],
      fetchedFolderId: "A",
      items: [row("c2", "viewer"), row("c9")],
    });
    // c1 の削除: 追いついた（捨てる）／ c2 のロール変更: 未収束（保持）／ c9 の追加: 追いついた（捨てる）
    expect(result.pendingChanges).toEqual([kept]);
  });
});

describe("applyPendingChanges", () => {
  // 渡すメモは、表示するフォルダに関係するものだけ（絞るのは、呼び出し側の selector）

  it("メモが無ければ、取得した一覧を、そのまま返す", () => {
    const items = [row("c1")];
    expect(applyPendingChanges(items, [])).toBe(items);
  });

  it("削除: 該当 ID の行を外す。継承行（子フォルダの一覧）にも効く（同じ ID で入っているため）", () => {
    const items = [row("c1", "viewer", "A"), row("c2", "viewer", "A")];
    const rows = applyPendingChanges(items, [del("c1")]);
    expect(rows.map((r) => r.id)).toEqual(["c2"]);
  });

  it("ロール変更: 該当 ID の行のロールを書き換える。元の配列は変えない", () => {
    const items = [row("c1", "viewer")];
    const rows = applyPendingChanges(items, [upd("c1", "editor")]);
    expect(rows[0].role).toBe("editor");
    expect(items[0].role).toBe("viewer");
  });

  it("追加: 一覧に無い行を足す", () => {
    const rows = applyPendingChanges([row("c1")], [crt("c9")]);
    expect(rows.map((r) => r.id)).toEqual(["c1", "c9"]);
  });

  it("追加: すでに一覧にある行は、重ねて足さない", () => {
    const rows = applyPendingChanges([row("c9")], [crt("c9")]);
    expect(rows).toHaveLength(1);
  });

  it("追加して、すぐ削除した行は、一覧に出ない（記録した順に重ねる）", () => {
    const rows = applyPendingChanges(
      [],
      [crt("c9"), del("c9", { hasAppeared: false })],
    );
    expect(rows).toEqual([]);
  });

  it("追加した行を、ロール変更した場合も、記録した順に重ねる", () => {
    const rows = applyPendingChanges([], [crt("c9"), upd("c9", "editor")]);
    expect(rows[0].role).toBe("editor");
  });

  it("該当の行が無い削除、ロール変更は、何も起こさない", () => {
    const items = [row("c1", "viewer")];
    const rows = applyPendingChanges(items, [del("zzz"), upd("zzz", "editor")]);
    expect(rows).toEqual(items);
  });
});

describe("getAncestorIds", () => {
  it("[I-01] pathCollection の ID と、領域のルートを返す（自分自身は含まない）", () => {
    expect(
      getAncestorIds(
        { id: "B", pathCollection: { entries: [{ id: "0" }, { id: "root" }, { id: "A" }] } },
        "root",
      ).sort(),
    ).toEqual(["0", "A", "root"]);
  });

  it("[I-02] pathCollection が無くても（復元の取得前など）、領域のルートを含める", () => {
    expect(getAncestorIds({ id: "B" }, "root")).toEqual(["root"]);
    expect(getAncestorIds({ id: "B", pathCollection: { entries: [] } }, "root")).toEqual(["root"]);
  });

  it("[I-03] 重複は除く。自分自身が、ルートや pathCollection にあっても含めない", () => {
    expect(
      getAncestorIds({ id: "root", pathCollection: { entries: [{ id: "root" }] } }, "root"),
    ).toEqual([]);
    expect(
      getAncestorIds({ id: "B", pathCollection: { entries: [{ id: "root" }, { id: "root" }] } }, "root"),
    ).toEqual(["root"]);
  });
});
