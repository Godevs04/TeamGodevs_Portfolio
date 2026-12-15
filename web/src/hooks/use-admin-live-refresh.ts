import { useEffect } from 'react';

/**
 * Re-fetch admin boards when the tab gains focus / becomes visible,
 * and on a short interval while the page is in the foreground.
 */
export function useAdminLiveRefresh(
  load: () => void | Promise<void>,
  intervalMs = 30_000
): void {
  useEffect(() => {
    const run = () => {
      void load();
    };

    const onFocus = () => run();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') run();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') run();
    }, intervalMs);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, [load, intervalMs]);
}
