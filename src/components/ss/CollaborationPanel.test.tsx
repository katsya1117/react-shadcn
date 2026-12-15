import { jest } from "@jest/globals";
import { screen, fireEvent } from "@testing-library/react";
import { setup } from "@test-utils";
import { CollaborationPanel } from "./CollaborationPanel";
import type { CollaborationListItem, RoleType } from "@/types/ss";

// 非同期テストの読み方は test/README.md「7. 非同期テスト」を参照（操作は await user.click）。
// 共有モック（src/**/__mocks__）を有効化する。
// ※ ConfirmButton は実体のまま使う（「ボタン→確認ダイアログOK」の2段階フローを検証するため）。
//   その確認ダイアログ（ui/dialog）だけモックして open 時に中身を描画させる。
jest.mock("@/components/ui/select");
jest.mock("@/components/ui/tooltip");
jest.mock("@/components/ui/dialog");
jest.mock("@/components/common/AutoComplete/AutoCompleteSingle");

type Props = React.ComponentProps<typeof CollaborationPanel>;

const baseProps: Props = {
  folderName: "対象フォルダ",
  collaborators: [],
  isBusy: false,
  selectedCollaborator: null,
  selectedRole: "viewer",
  onSelectedCollaboratorChange: jest.fn(),
  onSelectedRoleChange: jest.fn(),
  onAddCollaborator: jest.fn(),
  onUpdateCollaboratorRole: jest.fn(),
  onRemoveCollaborator: jest.fn(),
};

const makeItem = (
  overrides: Partial<CollaborationListItem["collaborator"]> = {},
  itemOverrides: Partial<CollaborationListItem> = {},
): CollaborationListItem => ({
  collaborator: {
    id: "c1",
    type: "user",
    name: "User One",
    role: "viewer" as RoleType,
    canEdit: true,
    sourceFolderId: "f1",
    ...overrides,
  },
  isInherited: false,
  canRemove: true,
  ...itemOverrides,
});

const renderPanel = (overrides: Partial<Props> = {}) =>
  setup(<CollaborationPanel {...baseProps} {...overrides} />);

// Select モックはすべて data-testid="select" で並ぶ。
// 先頭は「コラボレーター追加」フォームのロール選択、その後にコラボレータ行のロール選択が続く。
const getAddRoleSelect = () => screen.getAllByTestId("select")[0];
const getRowRoleSelect = (rowIndex = 0) =>
  screen.getAllByTestId("select")[rowIndex + 1];

describe("CollaborationPanel", () => {
  it("[CL-09] フォルダの名前を、タイトルに表示する", () => {
    renderPanel({ folderName: "My Folder" });
    expect(screen.getByText("My Folder")).toBeInTheDocument();
  });

  it("[CL-05] 取得中は、スケルトンを表示し、行と空メッセージは出さない", () => {
    renderPanel({ isListLoading: true });
    expect(
      screen.queryByText("コラボレーターは設定されていません"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("User One")).not.toBeInTheDocument();
  });

  it("[CL-07] 一覧が 0 件のとき、「コラボレーターは設定されていません」を表示する", () => {
    renderPanel({ collaborators: [] });
    expect(
      screen.getByText("コラボレーターは設定されていません"),
    ).toBeInTheDocument();
  });

  it("[CL-06] 取得に失敗して一覧が無いとき、空メッセージではなく、取得失敗を表示する", () => {
    renderPanel({ collaborators: [], hasListError: true });
    expect(
      screen.queryByText("コラボレーターは設定されていません"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("コラボレーター一覧を取得できませんでした"),
    ).toBeInTheDocument();
  });

  it("[CL-10][CL-11] 直接設定の個人を、名前と、人のアイコンで、行として表示する", () => {
    renderPanel({ collaborators: [makeItem()] });
    expect(screen.getByText("User One")).toBeInTheDocument();
    expect(screen.getByTestId("user")).toBeInTheDocument();
  });

  it("[CL-11] 部署（department）は、建物のアイコンで表示する", () => {
    renderPanel({
      collaborators: [makeItem({ type: "department", name: "Dept A" })],
    });
    expect(screen.getByTestId("building2")).toBeInTheDocument();
  });

  it("[CL-13] 継承の行に、継承元のパスと、継承のアイコンを表示する", () => {
    renderPanel({
      collaborators: [
        makeItem({}, { isInherited: true, sourcePath: "\\share\\parent" }),
      ],
    });
    expect(screen.getByTestId("corner-down-right")).toBeInTheDocument();
    expect(screen.getByText("\\share\\parent")).toBeInTheDocument();
  });

  it("[CL-14] 管理対象外の行（canRemove=false）は、閲覧のみのアイコンを出し、削除ボタンとロール選択を出さない", () => {
    renderPanel({
      collaborators: [
        makeItem({ role: "editor", canEdit: false }, { canRemove: false }),
      ],
    });
    expect(screen.getByTestId("eye-off")).toBeInTheDocument();
    // 削除（X）アイコンは出ない
    expect(screen.queryByTestId("x")).not.toBeInTheDocument();
    // 行に編集 Select が無く、追加フォームの Select だけが残る
    expect(screen.getAllByTestId("select")).toHaveLength(1);
  });

  it("[CL-14] 管理対象外の行で、未知のロールは、ロールの文字列をそのまま表示する", () => {
    renderPanel({
      collaborators: [
        makeItem({ role: "owner" as RoleType, canEdit: false }, { canRemove: false }),
      ],
    });
    expect(screen.getByText("owner")).toBeInTheDocument();
  });

  it("[AD-02] 追加ボタンを押し、確認ダイアログで OK すると、追加を実行する", async () => {
    const onAddCollaborator = jest.fn();
    const { user } = renderPanel({
      onAddCollaborator,
      selectedCollaborator: { value: "u9", label: "User Nine" },
    });
    // ConfirmButton は「ボタン押下 → 確認ダイアログ表示 → OK 押下」の2段階フロー。
    // ② 操作1: 追加ボタン → ダイアログが open（dialog モックが中身を描画）
    await user.click(screen.getByText("追加"));
    // ② 操作2: OK → onHandle(= onAddCollaborator) が実行される
    await user.click(screen.getByText("OK"));
    expect(onAddCollaborator).toHaveBeenCalledTimes(1);
  });

  it("[AD-01] 追加する相手を選ぶと、選択を通知する", async () => {
    const onSelectedCollaboratorChange = jest.fn();
    const { user } = renderPanel({ onSelectedCollaboratorChange });
    await user.selectOptions(screen.getByTestId("auto-complete-single"), "c1");
    expect(onSelectedCollaboratorChange).toHaveBeenCalledWith({
      value: "c1",
      label: "c1",
    });
  });

  it("[AD-01] 追加するロールを選ぶと、選択を通知する", async () => {
    const onSelectedRoleChange = jest.fn();
    const { user } = renderPanel({ onSelectedRoleChange });
    await user.selectOptions(getAddRoleSelect(), "editor");
    expect(onSelectedRoleChange).toHaveBeenCalledWith("editor");
  });

  it("[RM-02] 削除ボタンを押し、確認ダイアログで OK すると、削除を実行する", async () => {
    const onRemoveCollaborator = jest.fn();
    const item = makeItem();
    const { user } = renderPanel({
      collaborators: [item],
      onRemoveCollaborator,
    });
    const removeButton = screen.getByTestId("x").closest("button")!;
    await user.click(removeButton);
    await user.click(screen.getByText("OK"));
    expect(onRemoveCollaborator).toHaveBeenCalledWith(item.collaborator);
  });

  it("[RL-02] ロールを別の値に変えると、確認ダイアログを開き、OK で更新を実行する", async () => {
    const onUpdateCollaboratorRole = jest.fn();
    const { user } = renderPanel({
      collaborators: [makeItem({ role: "viewer" })],
      onUpdateCollaboratorRole,
    });
    await user.selectOptions(getRowRoleSelect(), "editor");

    // ダイアログが開いて本文が表示される
    expect(screen.getByText(/ロールを Editor に変更します/)).toBeInTheDocument();

    await user.click(screen.getByText("OK"));
    expect(onUpdateCollaboratorRole).toHaveBeenCalledWith(
      expect.objectContaining({ id: "c1" }),
      "editor",
    );
  });

  it("[RL-02] 継承の行のロール変更の確認には、継承元のパスを表示する", async () => {
    const { user } = renderPanel({
      collaborators: [
        makeItem(
          { role: "viewer" },
          { isInherited: true, sourcePath: "\\share\\parent" },
        ),
      ],
    });
    await user.selectOptions(getRowRoleSelect(), "editor");
    expect(
      screen.getByText(/継承元コラボレーション（\\share\\parent）/),
    ).toBeInTheDocument();
  });

  it("[RL-01] ロールを同じ値に変えたときは、確認ダイアログを開かない", () => {
    renderPanel({ collaborators: [makeItem({ role: "viewer" })] });
    // 現在と同じ "viewer" に変更 → 早期 return で open されない
    fireEvent.change(getRowRoleSelect(), { target: { value: "viewer" } });
    expect(screen.queryByText("OK")).not.toBeInTheDocument();
  });

  it("[AD-06] 操作の実行中も、編集できる行の削除ボタンは、表示したままにする", () => {
    renderPanel({
      isBusy: true,
      collaborators: [makeItem()],
      selectedCollaborator: { value: "u9", label: "User Nine" },
    });
    expect(screen.getByText("追加")).toBeInTheDocument();
    // 編集可能な行の削除（X）ボタンは isBusy でも存在する
    expect(screen.getByTestId("x")).toBeInTheDocument();
  });

  it("[RL-02] ロール変更の確認をキャンセルすると、更新を実行しない", async () => {
    const onUpdateCollaboratorRole = jest.fn();
    const { user } = renderPanel({
      collaborators: [makeItem({ role: "viewer" })],
      onUpdateCollaboratorRole,
    });
    await user.selectOptions(getRowRoleSelect(), "editor");
    await user.click(screen.getByText("キャンセル"));
    expect(onUpdateCollaboratorRole).not.toHaveBeenCalled();
  });

  it("[CL-09] 一覧を、見出し「コラボレータ一覧」とともに、常に表示する", () => {
    renderPanel({ collaborators: [makeItem({ name: "Shown User" })] });

    expect(screen.getByText("コラボレータ一覧")).toBeInTheDocument();
    expect(screen.getByText("Shown User")).toBeInTheDocument();
  });

  it("[CL-09] 見出しは、開閉ボタンではない（アイコンもない）", () => {
    renderPanel();

    expect(screen.queryByRole("button", { name: "コラボレータ一覧" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("chevron-right")).not.toBeInTheDocument();
    expect(screen.queryByTestId("chevron-down")).not.toBeInTheDocument();
  });

  it("[CL-08] 一覧専用の更新ボタンはない", () => {
    renderPanel();

    expect(screen.queryByLabelText("コラボレーター一覧を更新")).not.toBeInTheDocument();
    expect(screen.queryByTestId("refresh-cw")).not.toBeInTheDocument();
  });
});
