/**
 * react-router の偽物。プロジェクト直下の __mocks__ は、jest.mock を書かなくても、全テストで自動的に効く。
 *
 * 偽物にするのは 2 つだけ。あとは、本物をそのまま export している（MemoryRouter、NavLink、Navigate、useLocation など）。
 *   useNavigate()   mockNavigate を返す。            expect(mockNavigate).toHaveBeenCalledWith("/a")
 *   useParams()     mockParams を呼んだテストだけ、その値を返す。呼ばなければ本物。   mockParams({ id: "1" })
 * 使うテストは、"@mocks/react-router" から import する。値は、各テストの前に、自動で初期値に戻る（test/jest.setup.ts）。
 *
 * ルーターの動き（実際の遷移、useParams の値など）をテストしたいときは、偽物が効いていると意味がない。
 * そのテストファイルの先頭に jest.unmock("react-router") を書いて、本物にする。
 *
 * 現在の URL（useLocation）は本物。Router が要るテストは、setupWithStore の router オプション、または MemoryRouter で包んで、
 * initialEntries で URL を決める。
 */
import { jest } from "@jest/globals";

export const mockNavigate = jest.fn();
let params: Record<string, string> | undefined;   // undefined = 偽物にしていない（本物を使う）

export const mockParams = (next: Record<string, string>) => {
  params = next;
};
/** 各テストの前に、自動で呼ばれる（test/jest.setup.ts） */
export const resetRouterMock = () => {
  mockNavigate.mockReset();
  params = undefined;
};

// 本物から、そのまま使うものを取り出す。アプリとテストが使うものだけ（足りなければ、ここに足す）
const actual = jest.requireActual<typeof import("react-router")>("react-router");
export const { MemoryRouter, Routes, Route, NavLink, Navigate, useLocation, generatePath } = actual;

// 偽物にするのは、この 2 つだけ
export const useNavigate = () => mockNavigate;
// mockParams を呼んだテストだけ偽物。呼ばなければ本物（Routes の path から、実際に取れる）
export const useParams = () => params ?? actual.useParams();
