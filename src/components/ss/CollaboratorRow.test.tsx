import { jest } from "@jest/globals";
import { screen, fireEvent } from "@testing-library/react";
import { setup } from "@test-utils";
import { CollaboratorRow } from "./CollaboratorRow";
import type { CollaborationListItem, RoleType } from "@/types/ss";

jest.mock("@/components/ui/select");
jest.mock("@/components/ui/tooltip");
jest.mock("@/components/ui/dialog");

const makeItem = (
  overrides: Partial<CollaborationListItem["collaborator"]> = {},
  itemOverrides: Partial<CollaborationListItem> = {},
): CollaborationListItem => ({
  collaborator: {
    id: "c1",
    type: "user",
    name: "Alice",
    role: "viewer" as RoleType,
    canEdit: true,
    sourceFolderId: "f1",
    ...overrides,
  },
  isInherited: false,
  canRemove: true,
  ...itemOverrides,
});

const renderRow = (item: CollaborationListItem, isBusy = false) => {
  const onUpdateRole = jest.fn();
  const onRemove = jest.fn();
  const result = setup(
    <CollaboratorRow
      item={item}
      isBusy={isBusy}
      onUpdateRole={onUpdateRole}
      onRemove={onRemove}
    />,
  );
  return { ...result, onUpdateRole, onRemove };
};

// --------------------------------------------------------
// 表示
// --------------------------------------------------------
describe("CollaboratorRow 表示", () => {
  test("[CL-10] コラボレーターの名前が表示される", () => {
    renderRow(makeItem());
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  test("[RM-01] 管理対象外の行（canRemove=false）には、削除ボタンを出さない", () => {
    renderRow(makeItem({}, { canRemove: false, isInherited: false }));
    expect(screen.queryByLabelText("権限を削除")).not.toBeInTheDocument();
  });

  test("[RM-01] 管理対象の行には、削除ボタンを出す", () => {
    renderRow(makeItem());
    expect(screen.getByLabelText("権限を削除")).toBeInTheDocument();
  });

  test("[CL-13] 継承の行には、継承元のパスを表示する", () => {
    const item = makeItem(
      { sourceFolderId: "f0" },
      { isInherited: true, sourcePath: "\\share\\qms" },
    );
    renderRow(item);
    expect(screen.getAllByText("\\share\\qms").length).toBeGreaterThan(0);
  });

  test("[RL-01] 管理対象外の行は、ロールを選択ではなく、名前の表示だけにする", () => {
    const item = makeItem({}, { canRemove: false });
    renderRow(item);
    // select モックがないので Badge の text で確認
    expect(screen.getByText("Viewer")).toBeInTheDocument();
  });
});

// --------------------------------------------------------
// 削除操作
// --------------------------------------------------------
describe("CollaboratorRow 削除", () => {
  test("[RM-02] 削除ボタンを押し、確認ダイアログで OK すると、削除を実行する", async () => {
    const { onRemove } = renderRow(makeItem());
    // ② 操作その1: 削除ボタンを押すとダイアログが open 状態になる
    fireEvent.click(screen.getByLabelText("権限を削除"));
    // ③ 待つ: dialog モックは open=true になって初めて children を描画する。
    //    findByRole は「OK ボタンが現れるまで待つ」非同期クエリ（getByRole は待たない）。
    const okBtn = await screen.findByRole("button", { name: "OK" });
    // ② 操作その2: OK を押すと onHandle（= onRemove）が呼ばれる
    fireEvent.click(okBtn);
    expect(onRemove).toHaveBeenCalledWith(
      expect.objectContaining({ id: "c1", name: "Alice" }),
    );
  });

  test("[RM-01] 操作の実行中は、削除ボタンを押せない", () => {
    renderRow(makeItem(), true);
    expect(screen.getByLabelText("権限を削除")).toBeDisabled();
  });
});

// --------------------------------------------------------
// ロール変更
// --------------------------------------------------------
describe("CollaboratorRow ロール変更", () => {
  test("[RL-02] ロールを変更すると、確認ダイアログを開く", async () => {
    renderRow(makeItem({ role: "viewer" }));
    const select = screen.getByTestId("select") as HTMLSelectElement;
    // ② 操作: select の値を変更 → onValueChange で確認ダイアログが open になる
    fireEvent.change(select, { target: { value: "editor" } });
    // ③ 待つ: ダイアログ本文が現れるまで findByText で待つ
    expect(await screen.findByText(/ロールを editor に変更/i)).toBeInTheDocument();
  });

  test("[RL-01] 今のロールと同じ値を選んでも、確認ダイアログは開かない", () => {
    renderRow(makeItem({ role: "viewer" }));
    const select = screen.getByTestId("select") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "viewer" } });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
