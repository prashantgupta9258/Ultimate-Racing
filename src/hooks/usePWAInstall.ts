import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function detectDeviceFlags() {
  if (typeof window === 'undefined') {
    return { isIOS: false, isAndroid: false, isMobileOrTablet: false, isInstalled: false };
  }

  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/.test(ua);
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const anyCoarsePointer = window.matchMedia?.('(any-pointer: coarse)').matches ?? false;
  const hasTouch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  // Covers phones & tablets in landscape/portrait as well as mobile/tablet responsive previews
  const isMobileOrTabletViewport =
    window.innerWidth <= 1280 || window.innerHeight <= 680;

  const isMobileOrTablet =
    isIOS ||
    isAndroid ||
    /tablet|mobile|silk|kindle|playbook/.test(ua) ||
    coarsePointer ||
    anyCoarsePointer ||
    hasTouch ||
    isMobileOrTabletViewport;

  // Only treat as installed when actually running as a standalone installed PWA
  // (Do NOT check display-mode: fullscreen, because browser fullscreen is not an installed app)
  const isInstalled =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  return { isIOS, isAndroid, isMobileOrTablet, isInstalled };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [device, setDevice] = useState(detectDeviceFlags);

  useEffect(() => {
    const syncDevice = () => setDevice(detectDeviceFlags());
    syncDevice();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDevice((prev) => ({ ...prev, isInstalled: true }));
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('resize', syncDevice);
    window.addEventListener('orientationchange', syncDevice);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('resize', syncDevice);
      window.removeEventListener('orientationchange', syncDevice);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDevice((prev) => ({ ...prev, isInstalled: true }));
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled: device.isInstalled,
    isIOS: device.isIOS,
    isAndroid: device.isAndroid,
    isMobileOrTablet: device.isMobileOrTablet,
    install,
  };
}
