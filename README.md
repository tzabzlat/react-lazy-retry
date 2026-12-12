# @tzabzlat/react-lazy-retry

Zero-dependency React lazy loading with automatic retries, coarse-grained chunk splitting, preloading, anti-flicker delayed fallback, and Vite stale-chunk recovery.

[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-blue.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

## Features

- **Zero runtime dependencies** — built-in `LazyErrorBoundary` (no `react-error-boundary` needed).
- **Coarse-grained chunks (`createLazyChunk`)** — group related routes or components into one chunk, pick named exports with full prop type inference, and render synchronously (bypassing `Suspense`) once the chunk is in memory.
- **Preloading & deduplication** — call `.preload()` on a chunk or component (e.g. on hover or idle); concurrent requests share a single in-flight promise.
- **Automatic & manual retries** — retries failed dynamic imports with linear backoff (`retryDelay * attempt`), and clears failed state so user-triggered retries hit the network cleanly.
- **No spinner flicker (`loadingDelay`)** — delays showing the loading fallback for fast or cached loads.
- **Stale-chunk recovery (`installPreloadErrorHandler`)** — listens to Vite's `vite:preloadError` event and performs a cooldown-guarded page reload after a new deployment.
- **Inline wrapper (`<LazyLoad />`)** — simple JSX component kept fully compatible with v1.

## Installation

```bash
npm install @tzabzlat/react-lazy-retry
```

## Quick Start

### 1. Coarse-Grained Chunks (Recommended for Routes & Feature Zones)

Group related pages into a barrel file so they are bundled into a single chunk:

```typescript
// chunks/dashboardChunk.ts
export { DashboardHome } from './DashboardHome';
export { DashboardSettings } from './DashboardSettings';
export { DashboardReports } from './DashboardReports';
```

Create a shared lazy chunk and pick components from it:

```typescript
// lazyPages.ts
import { createLazyChunk } from '@tzabzlat/react-lazy-retry';

export const dashboardChunk = createLazyChunk(
  () => import('./chunks/dashboardChunk'),
  {
    retries: 3,
    retryDelay: 1000,
    loadingDelay: 150,
  }
);

export const DashboardHome = dashboardChunk.pick('DashboardHome');
export const DashboardSettings = dashboardChunk.pick('DashboardSettings');
export const DashboardReports = dashboardChunk.pick('DashboardReports');
```

Once any component from `dashboardChunk` is loaded (or preloaded), navigating to any other picked component from the same chunk renders **synchronously** without triggering `Suspense`:

```tsx
// Preload on hover or idle
<Link to="/dashboard" onMouseEnter={() => dashboardChunk.preload()}>
  Dashboard
</Link>

// Render like a normal typed React component
<DashboardSettings section="billing" />
```

### 2. Single Default-Exported Component

```tsx
import { createLazyComponent } from '@tzabzlat/react-lazy-retry';

const HeavyChart = createLazyComponent(
  () => import('./HeavyChart'),
  {
    retries: 3,
    loadingDelay: 150,
  }
);

// Preload ahead of time if needed
HeavyChart.preload();

// Use anywhere with inferred props
<HeavyChart data={series} />;
```

### 3. Recovering From Stale Chunks After Deployment (Vite)

When a new build is deployed, users with an open tab may request old chunk hashes that no longer exist on the server. Install the preload error handler once at application startup:

```typescript
// bootstrap.tsx
import { installPreloadErrorHandler } from '@tzabzlat/react-lazy-retry';

installPreloadErrorHandler({
  cooldownMs: 30_000,
  onPreloadError: (event, willReload) => {
    console.warn('Chunk preload error', { willReload, event });
  },
});
```

If `vite:preloadError` fires, the handler reloads the page once and records the timestamp in `sessionStorage` to prevent reload loops if the error persists.

### 4. Inline `<LazyLoad />` Component

```tsx
import { LazyLoad } from '@tzabzlat/react-lazy-retry';

interface UserProfileProps {
  userId: number;
  theme: 'light' | 'dark';
}

<LazyLoad<UserProfileProps>
  importFn={() => import('./UserProfile')}
  componentProps={{
    userId: 123,
    theme: 'dark',
  }}
  retries={3}
  retryDelay={1000}
  loadingDelay={150}
/>;
```

## Custom Loading and Error Components

```tsx
import React from 'react';
import { createLazyChunk, RetryComponentProps } from '@tzabzlat/react-lazy-retry';

const CustomLoading: React.FC = () => (
  <div>Loading...</div>
);

const CustomError: React.FC<RetryComponentProps> = ({ error, resetErrorBoundary }) => (
  <div>
    <h3>Failed to load</h3>
    <p>{error.message}</p>
    <button onClick={resetErrorBoundary}>Try again</button>
  </div>
);

const settingsChunk = createLazyChunk(
  () => import('./chunks/settingsChunk'),
  {
    loadingComponent: CustomLoading,
    errorComponent: CustomError,
    loadingDelay: 150,
    onError: (error, errorInfo) => {
      console.error('Chunk load failed:', error, errorInfo);
    },
    onRetry: () => {
      console.log('User triggered retry');
    },
  }
);
```

### Using a Shared Outer Boundary

By default, each component returned by `chunk.pick()` wraps itself in its own `LazyErrorBoundary` and `Suspense`. If your layout already provides a shared boundary, pass `boundary: false`:

```typescript
const chunk = createLazyChunk(() => import('./chunks/editorChunk'), {
  boundary: false,
});
```

## API Reference

### `createLazyChunk(importFn, defaultOptions?)`

Creates a shared cached loader for a dynamic import module and returns a `LazyChunk<TModule>`:

- `pick(exportName, overrideOptions?)` — returns a typed `LazyChunkComponent` with `.preload()`.
- `preload()` — triggers loading the chunk in the background (swallows errors; subsequent renders will retry).
- `isLoaded()` — returns `true` once the module is cached in memory.

### `createLazyComponent(importFn, options?)`

Shorthand for `createLazyChunk(importFn, options).pick('default')`.

### `LazyChunkOptions`

| Option | Type | Default | Description |
|---|---|---|---|
| `retries` | `number` | `3` | Total number of load attempts (minimum `1`). |
| `retryDelay` | `number` | `1000` | Base delay in ms between attempts (`retryDelay * attempt`). |
| `loadingDelay` | `number` | `0` | Delay in ms before showing `loadingComponent` to avoid flicker. |
| `loadingComponent` | `ComponentType \| ReactNode` | `DefaultLoadingAnimation` | Loading UI displayed inside `Suspense`. |
| `errorComponent` | `ComponentType<RetryComponentProps>` | `DefaultErrorComponent` | Error UI displayed when all retries fail. |
| `onError` | `(error: Error, errorInfo: ErrorInfo) => void` | `undefined` | Called when the error boundary catches a load/render error. |
| `onRetry` | `() => void` | `undefined` | Called when the user triggers a retry via `resetErrorBoundary`. |
| `boundary` | `boolean` | `true` | Wraps each picked component in `LazyErrorBoundary` + `Suspense`. |
| `verbose` | `boolean` | `false` | Logs retry and error details to the console. |

### `installPreloadErrorHandler(options?)`

Installs a `vite:preloadError` window listener and returns a cleanup function `() => void`.

| Option | Type | Default | Description |
|---|---|---|---|
| `cooldownMs` | `number` | `30000` | Minimum interval in ms between automatic reloads. |
| `storageKey` | `string` | `'react_lazy_retry_last_preload_reload'` | `sessionStorage` key for the last reload timestamp. |
| `onPreloadError` | `(event: Event, willReload: boolean) => void` | `undefined` | Callback invoked before reloading or when skipped by cooldown. |

### `<LazyLoad />` (`LazyLoadProps<T>`)

| Prop | Type | Default | Description |
|---|---|---|---|
| `importFn` | `() => Promise<any>` | **required** | Dynamic import function returning a module with a `default` export. |
| `componentProps` | `T` | `undefined` | Props passed to the loaded component. |
| `retries` | `number` | `3` | Number of load attempts. |
| `retryDelay` | `number` | `1000` | Base delay in ms between attempts. |
| `loadingDelay` | `number` | `0` | Delay in ms before showing `loadingComponent`. |
| `loadingComponent` | `ComponentType` | `DefaultLoadingAnimation` | Loading fallback component. |
| `errorComponent` | `ComponentType<RetryComponentProps>` | `DefaultErrorComponent` | Error fallback component. |
| `onError` | `(error: Error, errorInfo: ErrorInfo) => void` | `undefined` | Error callback. |
| `onRetry` | `() => void` | `undefined` | Retry callback. |
| `verbose` | `boolean` | `false` | Enable console logging. |

### Low-Level Exports

- `createChunkLoader(importFn, options?)` — framework-agnostic cached, deduplicated, auto-retrying dynamic import loader (`load`, `preload`, `getResolved`, `isLoaded`).
- `LazyErrorBoundary` — built-in class `ErrorBoundary` with `fallbackRender`, `onError`, `onReset`, and `resetKeys`.
- `DelayedFallback` — delays rendering a fallback node by `delay` ms.
- `DefaultLoadingAnimation`, `DefaultErrorComponent`, `RetryComponentProps`.

## Upgrading from v1 to v2

- **`react-error-boundary` removed** from runtime `dependencies` (replaced by built-in `LazyErrorBoundary`).
- **React 19** added to `peerDependencies`.
- Existing `<LazyLoad />` usage remains compatible. For route- and zone-level code splitting, prefer `createLazyChunk` / `createLazyComponent` and `installPreloadErrorHandler`.

## Compatibility

- React 16.8 – 19
- TypeScript 4.0+

## Contributing

Thanks to [@Gorefistus](https://github.com/Gorefistus) for adding generic type support!

If you find a bug or have a suggestion, feel free to open an issue or submit a pull request.

## License

MIT
