"use client";

import { useEffect, useState } from "react";
import { Download, Share, PlusSquare, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function PwaInstaller() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(true);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Đăng ký Service Worker cho PWA
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Bỏ qua lỗi trong môi trường dev không HTTPS
      });
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Boolean((window.navigator as any).standalone);
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent;
    const iosDetected =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIOS(iosDetected);

    const wasDismissed =
      window.sessionStorage.getItem("pwa_banner_dismissed") === "1";
    setDismissedBanner(wasDismissed);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () =>
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
        setIsStandalone(true);
      }
    } else if (isIOS) {
      setShowIOSGuide(true);
    } else {
      setShowIOSGuide(true);
    }
  };

  const dismiss = () => {
    setDismissedBanner(true);
    window.sessionStorage.setItem("pwa_banner_dismissed", "1");
  };

  if (isStandalone) return null;

  return (
    <>
      {!dismissedBanner && (deferredPrompt || isIOS) && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 px-4 py-3 text-sm text-slate-700 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-slate-900">
                Cài Lịch Trực lên màn hình chính
              </p>
              <p className="text-xs text-slate-600">
                Dùng mượt như app trên iOS & Android, không cần tải từ App Store / Google Play.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98]"
            >
              <Download className="h-3.5 w-3.5" />
              {isIOS ? "Hướng dẫn" : "Cài đặt"}
            </button>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Đóng gợi ý cài đặt"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/70 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 backdrop-blur-xs sm:items-center"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Cài đặt lên iPhone / iPad / Android
                  </h3>
                  <p className="text-xs text-slate-500">
                    Không cần App Store hay Google Play
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-700">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="mb-2 font-semibold text-slate-900">
                  Trên iPhone / iPad (Safari):
                </p>
                <ol className="space-y-2 text-xs leading-relaxed text-slate-600">
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                      1
                    </span>
                    <span>
                      Bấm vào biểu tượng{" "}
                      <strong className="inline-flex items-center gap-1 text-slate-900">
                        <Share className="inline h-3.5 w-3.5 text-blue-600" />{" "}
                        Chia sẻ
                      </strong>{" "}
                      ở thanh dưới cùng của Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                      2
                    </span>
                    <span>
                      Cuộn xuống và chọn{" "}
                      <strong className="inline-flex items-center gap-1 text-slate-900">
                        <PlusSquare className="inline h-3.5 w-3.5 text-blue-600" />{" "}
                        Thêm vào MH chính (Add to Home Screen)
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                      3
                    </span>
                    <span>
                      Nhấn <strong>Thêm</strong> ở góc phải trên cùng — ứng dụng sẽ mở toàn màn hình như app gốc!
                    </span>
                  </li>
                </ol>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="mb-1.5 font-semibold text-slate-900">
                  Trên Android (Chrome):
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Mở menu <strong>⋮</strong> góc trên phải → chọn{" "}
                  <strong>Cài đặt ứng dụng</strong> hoặc{" "}
                  <strong>Thêm vào màn hình chính</strong>.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-2xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
}
