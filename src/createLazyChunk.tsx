import React, {ComponentType, ErrorInfo, ReactNode, Suspense, useCallback, useState} from 'react';
import {ChunkLoaderOptions, createChunkLoader} from './createChunkLoader';
import {DefaultErrorComponent} from './DefaultErrorComponent';
import {DefaultLoadingAnimation} from './DefaultLoadingAnimation';
import {DelayedFallback} from './DelayedFallback';
import {LazyErrorBoundary} from './LazyErrorBoundary';
import {RetryComponentProps} from './RetryComponentProps';

export interface LazyChunkOptions extends ChunkLoaderOptions {
    loadingDelay?: number;
    loadingComponent?: ComponentType | ReactNode;
    errorComponent?: ComponentType<RetryComponentProps>;
    onError?: (error: Error, errorInfo: ErrorInfo) => void;
    onRetry?: () => void;
    /**
     * When true (default), each picked component renders inside its own ErrorBoundary and Suspense.
     * Set to false when an outer Layout provides a shared ErrorBoundary and Suspense.
     */
    boundary?: boolean;
}

export type ExtractComponentProps<T> = T extends ComponentType<infer P> ? P : Record<string, never>;

export type LazyChunkComponent<P = Record<string, never>> = React.FC<P> & {
    preload: () => Promise<void>;
};

export interface LazyChunk<TModule extends Record<string, unknown>> {
    preload: () => Promise<void>;
    isLoaded: () => boolean;
    pick: <K extends keyof TModule>(
        exportName: K,
        overrideOptions?: Partial<LazyChunkOptions>
    ) => LazyChunkComponent<ExtractComponentProps<TModule[K]>>;
}

const renderFallbackNode = (
    loadingComponent: ComponentType | ReactNode | undefined,
    loadingDelay: number
): ReactNode => {
    let content: ReactNode;

    if (!loadingComponent) {
        content = <DefaultLoadingAnimation/>;
    } else if (React.isValidElement(loadingComponent)) {
        content = loadingComponent;
    } else if (typeof loadingComponent === 'function') {
        const LoadingComp = loadingComponent as ComponentType;
        content = <LoadingComp/>;
    } else {
        content = loadingComponent;
    }

    if (loadingDelay > 0) {
        return <DelayedFallback delay={loadingDelay} fallback={content}/>;
    }

    return content;
};

/**
 * Creates a coarse-grained lazy chunk representing a group of related components/pages.
 * Once any component from the chunk is loaded (or preloaded), all picked components
 * from the same chunk render synchronously without triggering Suspense.
 */
export const createLazyChunk = <TModule extends Record<string, unknown>>(
    importFn: () => Promise<TModule>,
    defaultOptions: LazyChunkOptions = {}
): LazyChunk<TModule> => {
    const loader = createChunkLoader(importFn, {
        retries: defaultOptions.retries,
        retryDelay: defaultOptions.retryDelay,
        verbose: defaultOptions.verbose,
    });

    const pick = <K extends keyof TModule>(
        exportName: K,
        overrideOptions: Partial<LazyChunkOptions> = {}
    ): LazyChunkComponent<ExtractComponentProps<TModule[K]>> => {
        type Props = ExtractComponentProps<TModule[K]>;

        const mergedOptions: LazyChunkOptions = {
            ...defaultOptions,
            ...overrideOptions,
        };

        const useBoundary = mergedOptions.boundary !== false;
        const loadingDelay = mergedOptions.loadingDelay ?? 0;

        let lazyGeneration = 0;
        let cachedLazy: React.LazyExoticComponent<ComponentType<Props>> | null = null;

        const getOrCreateLazy = (generation: number): React.LazyExoticComponent<ComponentType<Props>> => {
            if (cachedLazy !== null && lazyGeneration === generation) {
                return cachedLazy;
            }

            lazyGeneration = generation;
            cachedLazy = React.lazy(() =>
                loader.load().then((mod) => {
                    const resolved = mod[exportName] as ComponentType<Props> | undefined;

                    if (!resolved) {
                        throw new Error(`Export "${String(exportName)}" was not found in loaded chunk`);
                    }

                    return {default: resolved};
                })
            );

            return cachedLazy;
        };

        const PickedComponent: React.FC<Props> = (props) => {
            const [generation, setGeneration] = useState<number>(0);

            const handleReset = useCallback(() => {
                setGeneration((prev) => prev + 1);
                mergedOptions.onRetry?.();
            }, []);

            const handleError = useCallback((error: Error, errorInfo: ErrorInfo) => {
                if (mergedOptions.verbose) {
                    console.error('[LazyChunk] Load error:', error, errorInfo.componentStack);
                }

                mergedOptions.onError?.(error, errorInfo);
            }, []);

            const fallbackRender = useCallback(({error, resetErrorBoundary}: RetryComponentProps): ReactNode => {
                const ErrorComp = mergedOptions.errorComponent ?? DefaultErrorComponent;
                return <ErrorComp error={error} resetErrorBoundary={resetErrorBoundary}/>;
            }, []);

            // Synchronous fast-path: once the chunk is in memory, skip React.lazy and Suspense completely.
            const resolvedModule = loader.getResolved();

            if (resolvedModule !== null) {
                const Resolved = resolvedModule[exportName] as ComponentType<Props> | undefined;

                if (Resolved) {
                    return React.createElement(
                        Resolved as unknown as ComponentType<Record<string, unknown>>,
                        props as unknown as Record<string, unknown>
                    );
                }
            }

            const LazyComp = getOrCreateLazy(generation);
            const element = React.createElement(
                LazyComp as unknown as ComponentType<Record<string, unknown>>,
                props as unknown as Record<string, unknown>
            );

            if (!useBoundary) {
                return element;
            }

            return (
                <LazyErrorBoundary
                    fallbackRender={fallbackRender}
                    onError={handleError}
                    onReset={handleReset}
                    resetKeys={[generation]}
                >
                    <Suspense fallback={renderFallbackNode(mergedOptions.loadingComponent, loadingDelay)}>
                        {element}
                    </Suspense>
                </LazyErrorBoundary>
            );
        };

        const componentWithPreload = PickedComponent as LazyChunkComponent<Props>;
        componentWithPreload.preload = loader.preload;
        componentWithPreload.displayName = `LazyChunk(${String(exportName)})`;

        return componentWithPreload;
    };

    return {
        preload: loader.preload,
        isLoaded: loader.isLoaded,
        pick,
    };
};

/**
 * Convenience factory for a single default-exported lazy component with retry, caching, and preload().
 */
export const createLazyComponent = <P extends object = Record<string, never>>(
    importFn: () => Promise<{default: ComponentType<P>}>,
    options: LazyChunkOptions = {}
): LazyChunkComponent<P> => {
    const chunk = createLazyChunk(importFn, options);
    return chunk.pick('default');
};
