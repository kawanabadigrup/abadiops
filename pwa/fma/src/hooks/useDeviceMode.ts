import { useEffect, useState } from 'react';

export type UiModePreference = 'auto' | 'desktop' | 'mobile';
export type EffectiveUiMode = 'desktop' | 'mobile';

const UI_MODE_STORAGE_KEY = 'fma_ui_mode';
const DESKTOP_MEDIA_QUERY = '(min-width: 960px)';

function readStoredPreference(): UiModePreference {
  try {
    const raw = localStorage.getItem(UI_MODE_STORAGE_KEY);
    if (raw === 'desktop' || raw === 'mobile' || raw === 'auto') return raw;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function readIsDesktopViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

export function useDeviceMode(): {
  isDesktopViewport: boolean;
  modePreference: UiModePreference;
  effectiveMode: EffectiveUiMode;
  setModePreference: (pref: UiModePreference) => void;
} {
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(readIsDesktopViewport);
  const [modePreference, setModePrefState] = useState<UiModePreference>(readStoredPreference);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    setIsDesktopViewport(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setIsDesktopViewport(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setModePreference = (pref: UiModePreference) => {
    setModePrefState(pref);
    try {
      localStorage.setItem(UI_MODE_STORAGE_KEY, pref);
    } catch {
      // ignore storage errors
    }
  };

  const effectiveMode: EffectiveUiMode =
    modePreference === 'auto'
      ? isDesktopViewport
        ? 'desktop'
        : 'mobile'
      : modePreference;

  return { isDesktopViewport, modePreference, effectiveMode, setModePreference };
}
