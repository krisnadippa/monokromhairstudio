"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosHintOpen, setIsIosHintOpen] = useState(false);
  const [showIosButton, setShowIosButton] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    if (sessionStorage.getItem("monokrom_pwa_dismissed") === "1") {
      setIsDismissed(true);
      return;
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    if (isIos) {
      setShowIosButton(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  if (isDismissed || (!deferredPrompt && !showIosButton)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    if (showIosButton) {
      setIsIosHintOpen((prev) => !prev);
    }
  };

  const handleDismiss = () => {
    setIsDismissed(true);
    sessionStorage.setItem("monokrom_pwa_dismissed", "1");
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-xs">
      <div className="bg-neutral-950 text-white border-2 border-white rounded-xl shadow-[4px_4px_0px_#0a0a0a] p-3 flex items-center gap-3">
        <img
          src="/images/monokromlogo.jpeg"
          alt="Monokrom App"
          className="w-9 h-9 rounded-lg object-cover border border-neutral-700 flex-shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wider truncate">
            Aplikasi Monokrom
          </div>
          <div className="text-[10px] text-neutral-300 truncate">
            Pasang di HP / Tablet Anda
          </div>
        </div>
        <button
          type="button"
          onClick={handleInstallClick}
          className="px-2.5 py-1.5 bg-white text-neutral-950 hover:bg-neutral-200 rounded-lg text-[10px] font-extrabold uppercase tracking-wider cursor-pointer flex-shrink-0"
        >
          Pasang
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Tutup"
          className="text-neutral-400 hover:text-white text-xs font-bold px-1 cursor-pointer flex-shrink-0"
        >
          x
        </button>
      </div>
      {isIosHintOpen && (
        <div className="mt-2 bg-white text-neutral-950 border-2 border-neutral-950 rounded-xl shadow-[3px_3px_0px_#0a0a0a] p-3 text-[11px] leading-relaxed">
          Di Safari iPhone/iPad: tekan tombol <strong>Share</strong> di bawah/atas layar, lalu pilih{" "}
          <strong>Add to Home Screen</strong>.
        </div>
      )}
    </div>
  );
}
