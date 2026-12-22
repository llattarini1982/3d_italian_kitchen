/** What this browser can do. Checked by feature, never by assuming a phone supports WebXR. */
export type ARSupport = 'webxr' | 'quicklook' | 'sceneviewer' | 'none';

export async function detectAR(): Promise<ARSupport> {
  try {
    if (navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar'))) return 'webxr';
  } catch {
    // Blocked by a permissions policy or not implemented: try the native viewers.
  }
  // iPhone and iPad Safari (and other iOS browsers that pass links to Quick Look).
  if (document.createElement('a').relList?.supports?.('ar')) return 'quicklook';
  if (/android/i.test(navigator.userAgent)) return 'sceneviewer';
  return 'none';
}

/** Android's native viewer. It opens in 3D, with an AR button, on phones without ARCore too. */
export function sceneViewerUrl(glb: string, title: string): string {
  const file = new URL(glb, location.href).href;
  const query = new URLSearchParams({ file, mode: 'ar_preferred', title, resizable: 'true' });
  return `intent://arvr.google.com/scene-viewer/1.1?${query}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(location.href)};end;`;
}

export function hasWebGL(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}
