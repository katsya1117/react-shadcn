import "@testing-library/jest-dom";
import { jest } from "@jest/globals";
import { TextDecoder, TextEncoder } from "util";

/* eslint-disable @typescript-eslint/no-explicit-any */
(global as any).TextEncoder = TextEncoder;
(global as any).TextDecoder = TextDecoder;

// jsdom does not implement scrollTo
Element.prototype.scrollTo = jest.fn() as unknown as typeof Element.prototype.scrollTo;

// jsdom does not implement ResizeObserver
(global as any).ResizeObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}));

// jsdom does not implement navigator.clipboard (SecureContext only)
Object.defineProperty(global.navigator, "clipboard", {
  value: { writeText: jest.fn(), readText: jest.fn() },
  writable: true,
  configurable: true,
});

// このファイルは jsdom のポリフィルと、テスト前の初期化だけを置く。
// モジュールの差し替えは、react-router がプロジェクト直下の __mocks__/、
// lucide-react / @vanilla-extract/css 等が jest.config.ts の moduleNameMapper。
/* eslint-enable @typescript-eslint/no-explicit-any */

// react-router の偽物（__mocks__/react-router.tsx。useNavigate と useParams だけ）の値を、各テストの前に初期値へ戻す
// （偽物のファイルは、読み込み時に本物の react-router に触れる。上の補完より先に読み込まないよう、ここで遅れて読む）
beforeEach(async () => {
  const { resetRouterMock } = await import("../__mocks__/react-router");
  resetRouterMock();
});
