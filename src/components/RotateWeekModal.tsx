"use client";

import { useState } from "react";
import {
  X,
  RefreshCw,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  Bot,
  Copy,
  Check,
  Eye,
  FileDown,
} from "lucide-react";
import {
  addDaysToDateString,
  formatDateDDMMYYYY,
  getMondayOfWeek,
  getNextMonday,
} from "@/lib/shift-calculator";

interface RotatePreviewDay {
  date: string;
  weekday: string;
  skipped: boolean;
  day: {
    peopleCount: number;
    slots: Array<{ personName: string; startTime: string; endTime: string }>;
  };
}

interface RotatePreviewResponse {
  startDate: string;
  endDate: string;
  sundayDate: string;
  sourceDayOrder: string[];
  updatedDates: string[];
  skippedDates: string[];
  items: RotatePreviewDay[];
  message: string;
}

interface RotateWeekModalProps {
  selectedDate: string;
  todayVN: string;
  onClose: () => void;
  onRotated: (startDate: string, message: string) => Promise<void> | void;
}

export function RotateWeekModal({
  selectedDate,
  todayVN,
  onClose,
  onRotated,
}: RotateWeekModalProps) {
  const defaultNextMon = getNextMonday(todayVN);
  const currentSelectedMon = getMondayOfWeek(selectedDate);

  const [startDate, setStartDate] = useState<string>(defaultNextMon);
  const [overwrite, setOverwrite] = useState<boolean>(true);
  const [excludeAbsent, setExcludeAbsent] = useState<boolean>(false);
  const [fallbackToStaff, setFallbackToStaff] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [preview, setPreview] = useState<RotatePreviewResponse | null>(null);
  const [showBotGuide, setShowBotGuide] = useState<boolean>(false);
  const [copiedCurl, setCopiedCurl] = useState<boolean>(false);

  const sundayDate = addDaysToDateString(startDate, -1);
  const endDate = addDaysToDateString(startDate, 6);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-domain";
  const botCurlSnippet = `curl -X POST "${origin}/api/schedules/rotate-week" \\
  -H "Authorization: Bearer YOUR_BOT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"overwrite": true, "format": "json"}'`;

  const handlePreview = async () => {
    setError("");
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/schedules/rotate-week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate,
          sundayDate,
          days: 7,
          overwrite,
          excludeAbsent,
          fallbackToStaff,
          dryRun: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPreview(null);
        setError(data.error || "Không thể xem trước lịch xoay vòng.");
        return;
      }
      setPreview(data);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleApply = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/schedules/rotate-week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate,
          sundayDate,
          days: 7,
          overwrite,
          excludeAbsent,
          fallbackToStaff,
          dryRun: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tạo lịch xoay vòng.");
        return;
      }
      await onRotated(
        data.startDate || startDate,
        data.message || "Đã tự động xoay vòng lịch trực tuần mới."
      );
      onClose();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(botCurlSnippet);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-4 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
              <RefreshCw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Tự xoay vòng lịch tuần mới
              </h3>
              <p className="text-xs text-slate-500">
                Tự động xoay vòng 7 ngày dựa trên lịch Chủ nhật tuần trước đó
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Chọn nhanh tuần đích */}
        <div className="mb-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setStartDate(defaultNextMon);
                setPreview(null);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                startDate === defaultNextMon
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Tuần tới ({formatDateDDMMYYYY(defaultNextMon)})
            </button>
            <button
              type="button"
              onClick={() => {
                setStartDate(currentSelectedMon);
                setPreview(null);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                startDate === currentSelectedMon
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Tuần đang xem ({formatDateDDMMYYYY(currentSelectedMon)})
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Ngày bắt đầu (Thứ 2)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setStartDate(e.target.value);
                    setPreview(null);
                  }
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 tabular-nums text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-col justify-center rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs text-blue-900">
              <div className="flex items-center gap-1.5 font-bold">
                <CalendarDays className="h-3.5 w-3.5 text-blue-600" />
                <span>Gốc: Chủ nhật {formatDateDDMMYYYY(sundayDate)}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-blue-700">
                Tạo tuần {formatDateDDMMYYYY(startDate)} →{" "}
                {formatDateDDMMYYYY(endDate)} (7 ngày)
              </p>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-slate-700">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Ghi đè nếu các ngày trong tuần đích đã có lịch
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <input
                type="checkbox"
                checked={excludeAbsent}
                onChange={(e) => setExcludeAbsent(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Loại trừ nhân sự đang đánh dấu nghỉ (absent)
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <input
                type="checkbox"
                checked={fallbackToStaff}
                onChange={(e) => setFallbackToStaff(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Nếu Chủ nhật chưa có lịch, lấy danh sách nhân sự mặc định làm gốc
            </label>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Kết quả xem trước xoay vòng */}
        {preview && (
          <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
            <div className="mb-2 flex items-center gap-1.5 font-bold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                Xem trước xoay vòng ({preview.sourceDayOrder.length} người từ CN{" "}
                {formatDateDDMMYYYY(preview.sundayDate)})
              </span>
            </div>
            <div className="space-y-1 text-[11px] text-slate-700">
              {preview.items.map((it) => {
                const firstPerson = it.day.slots[0]?.personName || "—";
                const lastPerson =
                  it.day.slots[it.day.slots.length - 1]?.personName || "—";
                return (
                  <div
                    key={it.date}
                    className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1.5"
                  >
                    <span className="font-semibold text-slate-800">
                      {it.weekday} ({formatDateDDMMYYYY(it.date)})
                    </span>
                    <span className="text-slate-600">
                      Ca #1 (06h): <strong>{firstPerson}</strong> • Ca cuối:{" "}
                      {lastPerson}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Nút Xem trước & Áp dụng */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={previewLoading || loading}
            onClick={handlePreview}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <Eye className="h-4 w-4" />
            {previewLoading ? "Đang tính..." : "Xem trước"}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleApply}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {loading
              ? "Đang xoay vòng & lưu..."
              : `Tạo lịch tuần ${formatDateDDMMYYYY(startDate)} – ${formatDateDDMMYYYY(endDate)}`}
          </button>
        </div>

        {/* Hướng dẫn API cho Bot cuối tuần */}
        <div className="mt-4 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowBotGuide((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            <span className="inline-flex items-center gap-1.5">
              <Bot className="h-4 w-4 text-indigo-600" />
              API tự động cho Bot gọi mỗi cuối tuần
            </span>
            <span className="text-[11px] text-blue-600">
              {showBotGuide ? "Ẩn" : "Xem hướng dẫn"}
            </span>
          </button>

          {showBotGuide && (
            <div className="mt-2 space-y-2 rounded-2xl border border-slate-200 bg-slate-900 p-3.5 text-[11px] text-slate-200">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-emerald-400">
                  POST / GET /api/schedules/rotate-week
                </span>
                <button
                  type="button"
                  onClick={handleCopyCurl}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
                >
                  {copiedCurl ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Chép curl
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-slate-950 p-2.5 font-mono text-[10px] text-sky-200">
                {botCurlSnippet}
              </pre>
              <p className="text-[10px] leading-relaxed text-slate-400">
                • Không cần truyền <code>startDate</code>: Bot tự tính Thứ 2 tuần kế tiếp và lấy lịch Chủ nhật liền trước làm gốc xoay vòng.
                <br />• Truyền <code>{`"format": "docx"`}</code> để vừa xoay vòng lưu DB vừa nhận ngay file Word <code>.docx</code> gửi lên Telegram/Zalo/Discord.
                <br />• Cấu hình biến <code>BOT_API_KEY</code> trong <code>.env.local</code>.
              </p>
              <a
                href={`/api/schedules/export-docx?startDate=${startDate}&days=7`}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:underline"
              >
                <FileDown className="h-3.5 w-3.5" />
                Tải nhanh file .docx tuần {formatDateDDMMYYYY(startDate)} –{" "}
                {formatDateDDMMYYYY(endDate)}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
