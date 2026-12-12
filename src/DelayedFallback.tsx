import React, {ReactNode, useEffect, useState} from 'react';

export interface DelayedFallbackProps {
    delay?: number;
    fallback: ReactNode;
}

/**
 * Delays showing a loading fallback to avoid 1-frame spinner flicker on fast/cached loads.
 */
export const DelayedFallback: React.FC<DelayedFallbackProps> = ({delay = 0, fallback}) => {
    const [visible, setVisible] = useState<boolean>(delay <= 0);

    useEffect(() => {
        if (delay <= 0) {
            setVisible(true);
            return;
        }

        setVisible(false);

        const timerId = window.setTimeout(() => {
            setVisible(true);
        }, delay);

        return () => {
            window.clearTimeout(timerId);
        };
    }, [delay]);

    if (!visible) {
        return null;
    }

    return <>{fallback}</>;
};
