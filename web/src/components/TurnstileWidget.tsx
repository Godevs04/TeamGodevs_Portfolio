import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: 'light' | 'dark' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
    onTurnstileApiLoad?: () => void;
  }
}

const SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileApiLoad';

export type TurnstileWidgetHandle = {
  reset: () => void;
};

type TurnstileWidgetProps = {
  siteKey: string;
  action: string;
  onToken: (token: string | null) => void;
  className?: string;
};

let scriptLoading = false;

function ensureTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile]');
    if (existing) {
      window.onTurnstileApiLoad = () => resolve();
      if (window.turnstile) resolve();
      return;
    }
    if (scriptLoading) {
      const previous = window.onTurnstileApiLoad;
      window.onTurnstileApiLoad = () => {
        previous?.();
        resolve();
      };
      return;
    }
    scriptLoading = true;
    window.onTurnstileApiLoad = () => resolve();
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.turnstile = 'true';
    script.onerror = () => reject(new Error('Failed to load Turnstile'));
    document.head.appendChild(script);
  });
}

export const isTurnstileEnabled = () =>
  Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim());

const TurnstileWidget = forwardRef<TurnstileWidgetHandle, TurnstileWidgetProps>(
  function TurnstileWidget({ siteKey, action, onToken, className }, ref) {
    const hostRef = useRef<HTMLDivElement>(null);
    const widgetIdRef = useRef<string | null>(null);
    const reactId = useId();

    useImperativeHandle(ref, () => ({
      reset: () => {
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.reset(widgetIdRef.current);
        }
        onToken(null);
      },
    }));

    useEffect(() => {
      let cancelled = false;

      void ensureTurnstileScript()
        .then(() => {
          if (cancelled || !hostRef.current || !window.turnstile) return;
          if (widgetIdRef.current) {
            window.turnstile.remove(widgetIdRef.current);
            widgetIdRef.current = null;
          }
          widgetIdRef.current = window.turnstile.render(hostRef.current, {
            sitekey: siteKey,
            action,
            theme: 'light',
            callback: (token) => onToken(token),
            'expired-callback': () => onToken(null),
            'error-callback': () => onToken(null),
          });
        })
        .catch(() => {
          onToken(null);
        });

      return () => {
        cancelled = true;
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
      };
    }, [action, onToken, siteKey]);

    return (
      <div
        ref={hostRef}
        id={`turnstile-${reactId.replace(/:/g, '')}`}
        className={className}
        data-sitekey={siteKey}
        data-action={action}
      />
    );
  }
);

export default TurnstileWidget;
