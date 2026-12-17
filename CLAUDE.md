# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
yarn install       # Package manager is yarn (yarn.lock). Do not commit package-lock.json
yarn dev            # Start dev server on port 5174
yarn build          # TypeScript check + Vite build
yarn lint           # ESLint
yarn test           # Jest (single-threaded, jsdom environment)
yarn test:watch     # Jest watch mode
yarn test:coverage  # Jest with LCOV coverage report
```

To run a single test file:
```bash
yarn jest src/redux/slices/userSlice.test.ts
```

## Architecture Overview

This is a React 19 + Vite business application using Redux Toolkit for state and shadcn/ui components.

### Routing

`src/App.tsx` defines all routes using React Router 7. Routes fall into two layouts:
- **Main layout** (default): `<Layout><Outlet /></Layout>` wraps all routes under `/job/`, `/OA/`, `/manage/`, `/user/`
- **SS layout**: `<SS />` renders its own `<Layout fluid subtitle={...}>` directly, used for `/job/ShareArea/:rootFolderId`

All URL paths are centralized in `src/constants/UrlPath.ts`.

TabsBar is only shown under `/OA/` and `/manage/` path prefixes (controlled inside `TabsBar.tsx` via `useLocation`).

When `VITE_USE_SIMPLE_SSO=true`, the root `/` renders `SimpleSingleSignOn` instead of `MyPage`.

### State Management

Redux store (`src/redux/store.ts`) has 8 slices:

| Slice | Purpose |
|-------|---------|
| `user` | Login user info, user list, AD user search, Box token |
| `jobs` | Job list and search state |
| `autoComplete` | Autocomplete dropdown data (users/groups) |
| `center` | Center/organization data |
| `ui` | SideMenu collapse state, last-visited sections/tabs |
| `permission` | User permissions |
| `ss` | ShareArea folder navigation history per root folder |
| `sharedArea` | Folders shared to the user from other centers (launcher's "共有された領域" section) |

Slice data that another screen can change must be refreshed after the change. In particular, any update that can affect the login user's permissions (user/center create/update/remove) dispatches `refreshLoginUser()` on success (`userSlice`, `centerSlice`). See `docs/design-login-user-refresh.md`.

Async thunks live inside each slice file under `src/redux/slices/`. They instantiate API classes from `src/api/index.ts` using config from `src/config/apiConfig.ts`.

Always use the typed wrappers from `src/redux/hooks.ts` instead of raw `useDispatch`/`useSelector`:
```ts
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
```

Error handling for slice rejected states follows the `SliceError` pattern from `src/redux/common/error.ts`: `initialSliceError`, `setSliceError`, and `parseApiError` (parses axios validation/title errors).

### API Layer

`src/api/index.ts` is a **full mock implementation** — there are no real HTTP calls. All API classes (`UsersApi`, `BoxApi`, `CenterApi`, `ADUserApi`, `AutoCompleteApi`, `SearchSetApi`) return in-memory data from `src/api/mock/`. This is intentional for local development.

### Component Organization

```
src/
  pages/          # Route-level page components (directly under src/, not under components/)
  components/
    layout/       # Layout, Header, SideMenu, TabsBar — app shell
    common/       # Shared feature components (AutoComplete, Pagination, Confirm, BoxManager, etc.)
    ss/           # ShareArea-specific components (CollaborationPanel, PathBar)
    icons/        # Icon components
    ui/           # shadcn/ui generated components (do not edit manually)
```

### Layout Component

`src/components/layout/Layout.tsx` accepts these optional props:

| Prop | Effect |
|------|--------|
| `hideSideMenu` | Hides the side navigation |
| `hideHeader` | Hides the top header |
| `hideTabs` | Hides the tabs bar |
| `fluid` | Full-width content area (no max-width) |
| `subtitle` | Subtitle text shown in header |
| `className` | Extra class on the root container |

Styling uses Vanilla Extract CSS modules (`.css.ts` files alongside components). shadcn utility `cn()` is in `src/lib/utils.ts`.

### SS (ShareArea) Feature

The SS page (`src/pages/SS.tsx`) manages Box folder collaboration. Key points:
- Only folder IDs listed in `src/config/shareAreaConfig.ts` (`SHARE_AREAS`) are valid roots — others redirect away
- `useBoxExplorer` hook (`src/hooks/useBoxExplorer.ts`) owns the Box SDK side: access-token resolution, ContentExplorer instance creation, `show()`/`hide()`, and the `navigate` listener. It calls `useFolderNavigation` (`src/hooks/useFolderNavigation.ts`), which manages folder navigation history (back/forward) coordinating between Box SDK `navigateTo`, local state, and the `ss` Redux slice
- `useFolderNavigation` uses a dual ref+state pattern: refs for immediate reads inside event handlers, state for rendering

### Path Alias

`@/*` maps to `src/*` in both Vite and TypeScript configs.

### Testing

Jest uses `ts-jest` (CommonJS). Guide for writing tests: `test/README.md`. Key mocks:
- `react-router` — auto-mocked in every test by the root `__mocks__/react-router.tsx`, and `useNavigate` / `useParams` / `useLocation` / `useOutletContext` / `useSearchParams` are `jest.fn`s (defaults: `undefined` navigate — tests that reach a `navigate()` call must return their own `jest.fn()` —, `{}` params, `/` location, `{}` outlet context, empty `URLSearchParams` + `jest.fn()` setter; to read params / location from the URL (`initialEntries`), restore the real one with `mockImplementation(jest.requireActual("react-router").useParams)` / `.useLocation`); everything else (`MemoryRouter`, `NavLink`, `Navigate`, …) is real. Import them from `react-router` as usual and override with `jest.mocked(useParams).mockReturnValue(...)`; they reset before each test. To test real routing behavior, put `jest.unmock("react-router")` at the top of the test file. Screens that use `NavLink` / `Navigate` / `useLocation` need a real `MemoryRouter`: `setupWithStore(ui, { reducers, router: { initialEntries: [...] } })`.
- `@/components/ui/tabs`
- `@/components/layout/Layout`
- `@/components/common/AutoComplete/AutoCompleteMulti`
- `@/components/common/Pagination/Pagination`

Component-level `__mocks__/` directories sit alongside the real components for Jest's automatic mock resolution.

## Key Patterns

- **Forms**: zod でスキーマ検証（`safeParse` を直接呼ぶ。`userEditSchema.ts`）。`react-hook-form` は shadcn の `ui/form.tsx` だけが使う（`useForm` + `zodResolver` は未使用）
- **Notifications**: Sonner `toast` (imported from `@/components/ui/sonner`)
- **Icons**: Lucide React
- **Autocomplete**: `AutoCompleteMulti` / `AutoCompleteSingle` wrapping React Select
- **File explorer**: Box UI Elements (`box-ui-elements`, excluded from Vite optimization)
- **Animations**: `tw-animate-css`（CSS。JS のアニメーションライブラリは使わない）
