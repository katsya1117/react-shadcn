import { jest } from "@jest/globals";
import type { ComponentProps } from "react";
import { screen } from "@testing-library/react";
import { setup } from "@test-utils";
import { PathBar } from "./PathBar";
import { DISPLAY_PATH_ROOT } from "@/constants/ssConstants";

// tooltip は共有モック（src/components/ui/__mocks__/tooltip.tsx）を使う。
jest.mock("@/components/ui/tooltip");

// 非同期テストの読み方は test/README.md「7. 非同期テスト」を参照。
// PathBar は props だけのコンポーネント。各テストは await user.click でボタンを押し、
// 渡したコールバック（onGoBack 等）が呼ばれたかを検証するだけ（thunk・waitFor は不要）。

const baseProps = {
  relativePath: "",
  canGoBack: true,
  canGoForward: true,
  onGoBack: jest.fn(),
  onGoForward: jest.fn(),
  onCopyPath: jest.fn(),
  onOpenBox: jest.fn(),
  onOpenExplorer: jest.fn(),
};

const renderPathBar = (
  overrides: Partial<ComponentProps<typeof PathBar>> = {},
) => setup(<PathBar {...baseProps} {...overrides} />);

describe("PathBar", () => {
  it("[PB-01] 経路が空のとき、ルートのパス（\\share\\）だけを表示する", () => {
    renderPathBar({ relativePath: "" });
    const pathEl = screen.getByTitle(DISPLAY_PATH_ROOT);
    expect(pathEl).toBeInTheDocument();
    expect(pathEl.textContent).toBe(DISPLAY_PATH_ROOT);
  });

  it("[PB-01] 階層が 1 つだけのときは、分割せず、パス全体をそのまま表示する", () => {
    renderPathBar({ relativePath: "foo" });
    const displayPath = `${DISPLAY_PATH_ROOT}foo`;
    const pathEl = screen.getByTitle(displayPath);
    expect(pathEl).toBeInTheDocument();
    expect(pathEl.textContent).toBe(displayPath);
  });

  it("[PB-02] 階層が 2 つのときは、先頭と末尾に分けて表示し、中間は出さない。マウスを置くと、フルパスを表示する", () => {
    renderPathBar({ relativePath: "a\\b" });
    const wrapper = screen.getByTitle(`${DISPLAY_PATH_ROOT}a\\b`);
    expect(wrapper).toBeInTheDocument();
    // 先頭セグメントと末尾セグメントが表示される
    expect(wrapper.textContent).toContain("a");
    expect(wrapper.textContent).toContain("b");
  });

  it("[PB-02] 階層が 3 つ以上のときは、中間も表示する。マウスを置くと、フルパスを表示する", () => {
    renderPathBar({ relativePath: "a\\b\\c" });
    const wrapper = screen.getByTitle(`${DISPLAY_PATH_ROOT}a\\b\\c`);
    expect(wrapper).toBeInTheDocument();
    // 中間 "\b" と末尾 "\c"
    expect(wrapper.textContent).toContain("b");
    expect(wrapper.textContent).toContain("c");
  });

  it("[PB-03] 戻れない・進めないときは、戻る・進むのボタンを無効にする", () => {
    renderPathBar({ canGoBack: false, canGoForward: false });
    expect(screen.getByLabelText("戻る")).toBeDisabled();
    expect(screen.getByLabelText("進む")).toBeDisabled();
  });

  it("[PB-03][PB-04][PB-05][PB-06] 戻る・進む・パスをコピー・Box で開く・Box Drive で開く、を押すと、それぞれの操作を実行する", async () => {
    const onGoBack = jest.fn();
    const onGoForward = jest.fn();
    const onCopyPath = jest.fn();
    const onOpenBox = jest.fn();
    const onOpenExplorer = jest.fn();

    const { user } = renderPathBar({
      onGoBack,
      onGoForward,
      onCopyPath,
      onOpenBox,
      onOpenExplorer,
    });

    await user.click(screen.getByLabelText("戻る"));
    await user.click(screen.getByLabelText("進む"));
    await user.click(screen.getByLabelText("パスをコピー"));
    await user.click(screen.getByLabelText("Boxで開く"));
    await user.click(screen.getByLabelText("Box Driveで開く"));

    expect(onGoBack).toHaveBeenCalledTimes(1);
    expect(onGoForward).toHaveBeenCalledTimes(1);
    expect(onCopyPath).toHaveBeenCalledTimes(1);
    expect(onOpenBox).toHaveBeenCalledTimes(1);
    expect(onOpenExplorer).toHaveBeenCalledTimes(1);
  });

  it("[PB-08] 呼び出し側が指定したスタイル（className）を、最も外側の要素に適用する", () => {
    const { container } = renderPathBar({ className: "custom-class" });
    expect(container.querySelector(".custom-class")).toBeInTheDocument();
  });

  it("[PB-07] ボタンは、左に「戻る」「進む」、右に「パスをコピー」「Boxで開く」「Box Driveで開く」の順に並ぶ", () => {
    renderPathBar();

    const labels = screen
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label"));

    expect(labels).toEqual([
      "戻る",
      "進む",
      "パスをコピー",
      "Boxで開く",
      "Box Driveで開く",
    ]);
  });
});
