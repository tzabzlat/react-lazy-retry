export interface ChunkLoaderOptions {
    retries?: number;
    retryDelay?: number;
    verbose?: boolean;
}

export interface ChunkLoader<TModule> {
    load: () => Promise<TModule>;
    preload: () => Promise<void>;
    getResolved: () => TModule | null;
    isLoaded: () => boolean;
}

const wait = (ms: number): Promise<void> => {
    return new Promise((resolve) => {
        window.setTimeout(resolve, ms);
    });
};

/**
 * Creates a cached, deduplicated, auto-retrying loader for a dynamic import chunk.
 * Once resolved, the module is available synchronously via getResolved().
 * On final failure, pendingPromise is cleared so a subsequent load() retries cleanly.
 */
export const createChunkLoader = <TModule,>(
    importFn: () => Promise<TModule>,
    options: ChunkLoaderOptions = {}
): ChunkLoader<TModule> => {
    const retries = Math.max(1, options.retries ?? 3);
    const retryDelay = Math.max(0, options.retryDelay ?? 1000);
    const verbose = options.verbose ?? false;

    let resolvedModule: TModule | null = null;
    let pendingPromise: Promise<TModule> | null = null;

    const log = (level: 'info' | 'error', ...args: unknown[]): void => {
        if (!verbose) {
            return;
        }

        if (level === 'info') {
            console.log('[LazyChunk]', ...args);
        } else {
            console.error('[LazyChunk]', ...args);
        }
    };

    const runWithRetries = async (): Promise<TModule> => {
        let lastError: unknown;

        for (let attempt = 1; attempt <= retries; attempt++) {
            try {
                const mod = await importFn();
                resolvedModule = mod;
                return mod;
            } catch (error) {
                lastError = error;
                log('info', `Import attempt ${attempt}/${retries} failed:`, error);

                if (attempt < retries) {
                    const delay = retryDelay * attempt;
                    log('info', `Retrying in ${delay}ms...`);
                    await wait(delay);
                }
            }
        }

        throw lastError;
    };

    const load = (): Promise<TModule> => {
        if (resolvedModule !== null) {
            return Promise.resolve(resolvedModule);
        }

        if (pendingPromise !== null) {
            return pendingPromise;
        }

        pendingPromise = runWithRetries().finally(() => {
            pendingPromise = null;
        });

        return pendingPromise;
    };

    const preload = (): Promise<void> => {
        return load()
            .then(() => undefined)
            .catch((error) => {
                log('info', 'Preload failed (will retry on render):', error);
            });
    };

    return {
        load,
        preload,
        getResolved: () => resolvedModule,
        isLoaded: () => resolvedModule !== null,
    };
};
