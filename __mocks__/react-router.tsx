/**
 * react-router の偽物。プロジェクト直下の __mocks__ は、jest.mock を書かなくても、全テストで自動的に効く。
 *
 * 偽物にする（jest.fn にする）のは、次の 5 つ。何も決めなければ、下の既定の値を返す。
 *   useNavigate()         何も返さない（undefined）。navigate を呼ぶ画面のテストは、自分の jest.fn() を返させる
 *                         jest.mocked(useNavigate).mockReturnValue(navigate as never)
 *   useParams()           {}。jest.mocked(useParams).mockReturnValue({ id: "1" }) で値を決める。
 *                         URL から取りたいテストは、mockImplementation(本物) で、本物に戻す
 *   useLocation()         ルート（pathname: "/"）。jest.mocked(useLocation).mockReturnValue(...) で値を決める。
 *                         initialEntries の URL を見たいテストは、mockImplementation(本物) で、本物に戻す
 *   useOutletContext()    既定は {}。jest.mocked(useOutletContext).mockReturnValue(...) で値を決める
 *   useSearchParams()     [空の URLSearchParams, jest.fn()]。jest.mocked(useSearchParams).mockReturnValue([new URLSearchParams("a=1"), setSearchParams])
 * 残り（MemoryRouter、NavLink、Navigate など）は、本物をそのまま export している。
 * 使うテストは、"react-router" から、ふつうに import する（jest.mocked で包むと、型が付く）。
 * 値は、各テストの前に、自動で初期値に戻る（test/jest.setup.ts）。
 *
 * ルーターの動き（実際の遷移、useParams の値など）をテストしたいときは、偽物が効いていると意味がない。
 * そのテストファイルの先頭に jest.unmock("react-router") を書いて、本物にする。
 *
 * Router が要るテストは、setupWithStore の router オプション、または MemoryRouter で包んで、
 * initialEntries で URL を決める。
 */
import { jest } from "@jest/globals";

// 本物から、そのまま使うものを取り出す。アプリとテストが使うものだけ（足りなければ、ここに足す）
const actual =
  jest.requireActual<typeof import("react-router")>("react-router");
export const { MemoryRouter, Routes, Route, NavLink, Navigate, generatePath } =
  actual;

// 偽物にするもの。何も決めなければ、既定の値を返す（本番の使い方に合わせてある）
export const useNavigate = jest.fn<typeof actual.useNavigate>();
// useParams と useOutletContext は、戻り値の型を呼ぶ側が決めるジェネリクスなので、型の指定（<typeof …>）をしない
const defaultParams = () => ({});
export const useParams = jest.fn(defaultParams);
// 何も決めなければ、ルート（/）にいることにする。URL を見るテストは、本物に戻すか、mockReturnValue で決める
const defaultLocation = {
  pathname: "/",
  search: "",
  hash: "",
  state: null,
  key: "default",
};
export const useLocation = jest.fn<typeof actual.useLocation>(
  () => defaultLocation,
);
// Outlet の外では、本物は undefined を返す。偽物は、何も決めなければ {} を返す
const defaultOutletContext = () => ({});
export const useOutletContext = jest.fn(defaultOutletContext);

const mockSetSearchParams = jest.fn();
export const useSearchParams = jest.fn<typeof actual.useSearchParams>(() => [
  new URLSearchParams(),
  mockSetSearchParams,
]);

/** 各テストの前に、自動で呼ばれる（test/jest.setup.ts）。全部、作った直後の動きに戻す */
export const resetRouterMock = () => {
  useNavigate.mockReset();
  useParams.mockReset().mockImplementation(defaultParams);
  useLocation.mockReset().mockImplementation(() => defaultLocation);
  useOutletContext.mockReset().mockImplementation(defaultOutletContext);
  mockSetSearchParams.mockReset();
  useSearchParams
    .mockReset()
    .mockImplementation(() => [
      new URLSearchParams(),
      mockSetSearchParams as never,
    ]);
};
