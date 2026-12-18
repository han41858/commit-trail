import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { debug } from './debug';

const DebugUI = lazy(() => import('./DebugPanel'));

// A failed panel download must not unmount the app: keep the error inside the debug UI.
// Browsers cache a failed dynamic import for the page, so recovery needs a reload rather than an in-page retry.
class DebugLoadBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.debug(
      '[Commit Trail debug] panel failed to load',
      error instanceof Error ? error.name : 'error',
    );
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <DebugLoadError />;
  }
}

function DebugLoadError() {
  const { t } = useI18n();
  return (
    <div className="debug-load-error" data-debug-ui role="alert">
      {t('debug.loadError')}
      <button type="button" onClick={() => location.reload()}>
        {t('debug.reload')}
      </button>
      <button type="button" onClick={() => debug.setMode('off')}>
        {t('debug.dismiss')}
      </button>
    </div>
  );
}

// Stays in the main bundle: only the activation shortcut and mode wiring. The UI loads when debug mode turns on.
export function DebugRoot({
  developer,
  panelHost,
}: {
  developer: boolean;
  panelHost: RefObject<HTMLElement | null>;
}) {
  const mode = useSyncExternalStore(debug.subscribeMode, debug.getMode);
  useEffect(() => {
    if (!developer) return;
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.code === 'KeyD') {
        event.preventDefault();
        debug.toggle();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [developer]);
  useEffect(() => {
    if (mode === 'off') return;
    const visibility = () => debug.setHidden(document.hidden);
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [mode === 'off']);
  if (mode === 'off') return null;
  return (
    <DebugLoadBoundary>
      <Suspense fallback={null}>
        <DebugUI mode={mode} panelHost={panelHost} />
      </Suspense>
    </DebugLoadBoundary>
  );
}
