import {Component, ErrorInfo, ReactNode} from 'react';
import {RetryComponentProps} from './RetryComponentProps';

export interface LazyErrorBoundaryProps {
    children: ReactNode;
    fallbackRender: (props: RetryComponentProps) => ReactNode;
    onError?: (error: Error, errorInfo: ErrorInfo) => void;
    onReset?: () => void;
    resetKeys?: unknown[];
}

interface LazyErrorBoundaryState {
    hasError: boolean;
    error: Error | null;
}

const areResetKeysEqual = (prevKeys?: unknown[], nextKeys?: unknown[]): boolean => {
    const a = prevKeys ?? [];
    const b = nextKeys ?? [];

    if (a.length !== b.length) {
        return false;
    }

    for (let i = 0; i < a.length; i++) {
        if (!Object.is(a[i], b[i])) {
            return false;
        }
    }

    return true;
};

/**
 * Built-in ErrorBoundary to avoid pulling an external react-error-boundary dependency.
 */
export class LazyErrorBoundary extends Component<LazyErrorBoundaryProps, LazyErrorBoundaryState> {
    public state: LazyErrorBoundaryState = {
        hasError: false,
        error: null,
    };

    public static getDerivedStateFromError(error: Error): LazyErrorBoundaryState {
        return {
            hasError: true,
            error,
        };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
        this.props.onError?.(error, errorInfo);
    }

    public componentDidUpdate(prevProps: LazyErrorBoundaryProps): void {
        if (this.state.hasError && !areResetKeysEqual(prevProps.resetKeys, this.props.resetKeys)) {
            this.setState({
                hasError: false,
                error: null,
            });
        }
    }

    protected resetErrorBoundary = (): void => {
        if (!this.state.hasError) {
            return;
        }

        this.props.onReset?.();
        this.setState({
            hasError: false,
            error: null,
        });
    };

    public render(): ReactNode {
        if (this.state.hasError && this.state.error) {
            return this.props.fallbackRender({
                error: this.state.error,
                resetErrorBoundary: this.resetErrorBoundary,
            });
        }

        return this.props.children;
    }
}
