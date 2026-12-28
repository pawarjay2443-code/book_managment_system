"use client";

import React, { useEffect, useState } from "react";
import { Download, Share, PlusSquare, X } from "lucide-react";
import { toast } from "sonner";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "bms_pwa_install_dismissed_v1";
const DISMISS_DAYS = 30;

function isDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    const elapsedDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
    return elapsedDays < DISMISS_DAYS;
  } catch {
    return false;
  }
}

function saveDismissal() {
  try {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const displayModeStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const iosStandalone =
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return displayModeStandalone || iosStandalone;
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  const isWebkit = /WebKit/i.test(ua);
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && isWebkit && !isOtherBrowser;
}

export function PwaManager() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    // Register service worker safely on HTTPS or localhost
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      (window.location.protocol === "https:" ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1")
    ) {
      let refreshing = false;

      const onControllerChange = () => {
        if (refreshing) return;
        refreshing = true;
        toast.info("Book Management System updated to the latest version.");
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => {
          // Check for updated service worker when returning to the app
          registration.addEventListener("updatefound", () => {
            const nextWorker = registration.installing;
            if (!nextWorker) return;
            nextWorker.addEventListener("statechange", () => {
              if (
                nextWorker.state === "installed" &&
                navigator.serviceWorker.controller
              ) {
                nextWorker.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
        })
        .catch(() => {
          // Keep app functional if SW registration fails
        });

      return () => {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      };
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isStandaloneMode() || isDismissedRecently()) {
      setDismissed(true);
      return;
    }

    setDismissed(false);

    if (isIosSafari()) {
      setShowIosGuide(true);
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      if (!isStandaloneMode() && !isDismissedRecently()) {
        setDeferredPrompt(e as BeforeInstallPromptEvent);
        setShowIosGuide(false);
        setDismissed(false);
      }
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosGuide(false);
      setDismissed(true);
      toast.success("Book Management System installed successfully!");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    saveDismissal();
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosGuide(false);
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDismissed(true);
        setDeferredPrompt(null);
      } else {
        handleDismiss();
      }
    } catch {
      handleDismiss();
    } finally {
      setInstalling(false);
    }
  };

  if (dismissed || (!deferredPrompt && !showIosGuide)) {
    return null;
  }

  return (
    <div
      className="no-print fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 sm:left-auto sm:right-4 sm:bottom-4 z-40 sm:max-w-sm"
      role="region"
      aria-label="Install app"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-lg p-3.5 sm:p-4 flex items-start gap-3">
        <div className="h-10 w-10 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
          <Download className="h-5 w-5" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-900 leading-tight">
            Install Book Manager
          </p>

          {deferredPrompt ? (
            <>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Install this app on your device for quick full-screen access.
              </p>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleInstallClick}
                  disabled={installing}
                  className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 touch-manipulation"
                >
                  <Download className="h-3.5 w-3.5" />
                  {installing ? "Installing..." : "Install App"}
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="h-9 px-3 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-medium transition-colors cursor-pointer touch-manipulation"
                >
                  Not now
                </button>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-600 mt-1.5 space-y-1.5 leading-relaxed">
              <p>Add to your iPhone Home Screen:</p>
              <p className="flex items-center gap-1.5">
                <span>1. Tap</span>
                <Share className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                <strong>Share</strong>
                <span>in Safari</span>
              </p>
              <p className="flex items-center gap-1.5">
                <span>2. Select</span>
                <PlusSquare className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                <strong>Add to Home Screen</strong>
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          className="p-1.5 -mt-1 -mr-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0 touch-manipulation"
          aria-label="Dismiss install prompt"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
