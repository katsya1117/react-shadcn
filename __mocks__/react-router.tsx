/**
 * react-router の偽物。プロジェクト直下の __mocks__ は、jest.mock を書かなくても、全テストで自動的に効く。
 *
 * 偽物にする（jest.fn にする）のは、次の 5 つ。ふだんは本物と同じ動きで、テストが値を決めたときだけ偽物になる。
 *   useNavigate()         何もしない関数を返す。呼ばれた引数を確かめたいテストは、自分の jest.fn() を返させる
 *                         jest.mocked(useNavigate).mockReturnValue(navigate as never)
 *   useParams()           何も返さない（undefined）。jest.mocked(useParams).mockReturnValue({ id: "1" }) で値を決める。
 *                         URL から取りたいテストは、mockImplementation(本物) で、本物に戻す
 *   useLocation()         ルート（pathname: "/"）。jest.mocked(useLocation).mockReturnValue(...) で値を決める。
 *                         initialEntries の URL を見たいテストは、mockImplementation(本物) で、本物に戻す
 *   useOutletContext()    既定は {}。jest.mocked(useOutletContext).mockReturnValue(...) で値を決める
 *   useSearchParams()     本物。jest.mocked(useSearchParams).mockReturnValue([new URLSearchParams("a=1"), jest.fn()])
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

// useNavigate の既定が返す関数。毎回同じもの（useEffect の依存に入れても、再描画を繰り返さない）
const defaultNavigate = jest.fn();

// 偽物にするもの。作った直後は、本物と同じ動き。テストが mockReturnValue などで決めたときだけ偽物になる
export const useNavigate = jest.fn<typeof actual.useNavigate>(() => defaultNavigate as never);
export const useParams = jest.fn<typeof actual.useParams>();
// 何も決めなければ、ルート（/）にいることにする。URL を見るテストは、本物に戻すか、mockReturnValue で決める
const defaultLocation = {
  pathname: "/",
  search: "",
  hash: "",
  state: null,
  key: "default",
};
export const useLocation = jest.fn<typeof actual.useLocation>(() => defaultLocation);
// Outlet の外では、本物は undefined を返す。偽物は、何も決めなければ {} を返す
export const useOutletContext = jest.fn<typeof actual.useOutletContext>(
  () => ({}) as never,
);
export const useSearchParams = jest.fn<typeof actual.useSearchParams>(
  actual.useSearchParams,
);

/** 各テストの前に、自動で呼ばれる（test/jest.setup.ts）。全部、作った直後の動きに戻す */
export const resetRouterMock = () => {
  defaultNavigate.mockReset();
  useNavigate.mockReset().mockImplementation(() => defaultNavigate as never);
  useParams.mockReset();
  useLocation.mockReset().mockImplementation(() => defaultLocation);
  useOutletContext.mockReset().mockImplementation(() => ({}) as never);
  useSearchParams.mockReset().mockImplementation(actual.useSearchParams);
};
