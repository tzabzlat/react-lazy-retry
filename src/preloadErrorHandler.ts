export interface PreloadErrorHandlerOptions {
    /**
     * Minimum time in ms between automatic page reloads to prevent infinite reload loops.
     * Defaults to 30000 (30 seconds).
     */
    cooldownMs?: number;

    /**
     * sessionStorage key used to store the last reload timestamp.
     */
    storageKey?: string;

    /**
     * Optional callback invoked before reloading (or when reload is skipped due to cooldown).
     */
    onPreloadError?: (event: Event, willReload: boolean) => void;
}

const DEFAULT_STORAGE_KEY = 'react_lazy_retry_last_preload_reload';
const DEFAULT_COOLDOWN_MS = 30_000;

/**
 * Installs a listener for Vite's `vite:preloadError` event to recover from stale chunk hashes
 * after a new deployment by performing a guarded one-time page reload.
 * Returns a cleanup function that removes the event listener.
 */
export const installPreloadErrorHandler = (
    options: PreloadErrorHandlerOptions = {}
): (() => void) => {
    const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    const storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;

    const handlePreloadError = (event: Event): void => {
        const now = Date.now();
        let lastReload = 0;

        try {
            const raw = window.sessionStorage.getItem(storageKey);
            lastReload = raw ? Number(raw) : 0;
        } catch {
            lastReload = 0;
        }

        const canReload = !Number.isFinite(lastReload) || (now - lastReload) > cooldownMs;

        options.onPreloadError?.(event, canReload);

        if (!canReload) {
            return;
        }

        event.preventDefault();

        try {
            window.sessionStorage.setItem(storageKey, String(now));
        } catch {
            // Ignore storage quota / privacy mode errors
        }

        window.location.reload();
    };

    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
        window.removeEventListener('vite:preloadError', handlePreloadError);
    };
};
