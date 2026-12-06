"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  X,
  RefreshCw,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Bot,
  Copy,
  Check,
  FileDown,
  ArrowUp,
  ArrowDown,
  Trash2,
  RotateCcw,
} from "lucide-react";
import {
  addDaysToDateString,
  computeShiftSlots,
  formatClockVietnamese,
  formatDateDDMMYYYY,
  getMondayOfWeek,
  getNextMonday,
  getVietnameseWeekdayLabel,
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
  sourceType?: "sunday_schedule" | "base_order" | "staff_fallback";
  sourceDayOrder: string[];
  excludedAbsentNames?: string[];
  addedActiveNames?: string[];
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

function rotateRight<T>(arr: T[]): T[] {
  if (arr.length <= 1) return [...arr];
  return [arr[arr.length - 1], ...arr.slice(0, arr.length - 1)];
}

function rotateLeft<T>(arr: T[]): T[] {
  if (arr.length <= 1) return [...arr];
  return [...arr.slice(1), arr[0]];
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
  const [excludeAbsent, setExcludeAbsent] = useState<boolean>(true);
  const fallbackToStaff = true;

  const [loading, setLoading] = useState<boolean>(false);
  const [fetchingOrder, setFetchingOrder] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  // Thứ tự trực ngày đầu tuần (Thứ 2) để Admin sắp xếp trực quan trước khi xoay vòng
  const [mondayOrder, setMondayOrder] = useState<string[]>([]);
  const [returningNames, setReturningNames] = useState<string[]>([]);
  const [excludedAbsentNames, setExcludedAbsentNames] = useState<string[]>([]);
  const [sourceType, setSourceType] = useState<
    "sunday_schedule" | "base_order" | "staff_fallback"
  >("sunday_schedule");
  const [orderEdited, setOrderEdited] = useState<boolean>(false);

  const [showBotGuide, setShowBotGuide] = useState<boolean>(false);
  const [copiedCurl, setCopiedCurl] = useState<boolean>(false);

  const sundayDate = addDaysToDateString(startDate, -1);
  const endDate = addDaysToDateString(startDate, 6);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://your-domain";
  const botCurlSnippet = `curl -X POST "${origin}/api/schedules/rotate-week" \\
  -H "Authorization: Bearer YOUR_BOT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"overwrite": true, "format": "json"}'`;

  const loadSuggestedOrder = useCallback(async () => {
    setError("");
    setFetchingOrder(true);
    try {
      const res = await fetch("/api/schedules/rotate-week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate,
          sundayDate: addDaysToDateString(startDate, -1),
          days: 7,
          overwrite,
          excludeAbsent,
          fallbackToStaff,
          dryRun: true,
        }),
      });
      const data = (await res.json()) as RotatePreviewResponse & {
        error?: string;
      };
      if (!res.ok) {
        setMondayOrder([]);
        setReturningNames([]);
        setExcludedAbsentNames([]);
        setError(data.error || "Không thể tải danh sách thứ tự xoay vòng.");
        return;
      }

      // Thứ tự Thứ 2 = xoay phải 1 vị trí từ danh sách gốc Chủ nhật
      const computedMonday =
        data.items?.[0]?.day?.slots?.map((s) => s.personName) ||
        rotateRight(data.sourceDayOrder || []);

      setMondayOrder(computedMonday);
      setReturningNames(data.addedActiveNames || []);
      setExcludedAbsentNames(data.excludedAbsentNames || []);
      setSourceType(data.sourceType || "sunday_schedule");
      setOrderEdited(false);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setFetchingOrder(false);
    }
  }, [startDate, overwrite, excludeAbsent, fallbackToStaff]);

  useEffect(() => {
    loadSuggestedOrder();
  }, [loadSuggestedOrder]);

  // Tính trực tiếp khung giờ Thứ 2 khi Admin thay đổi thứ tự
  const mondayShiftPreview = useMemo(() => {
    const raw = mondayOrder.map((name, idx) => ({
      _id: `preview_${idx}`,
      personName: name,
      order: idx,
    }));
    return computeShiftSlots(startDate, "day", raw);
  }, [mondayOrder, startDate]);

  // Tính trực tiếp tóm tắt 7 ngày (Thứ 2 -> Chủ nhật) theo thứ tự Admin đang sắp xếp
  const weekSummaryPreview = useMemo(() => {
    if (mondayOrder.length === 0) return [];
    const rows: Array<{
      date: string;
      weekday: string;
      firstPerson: string;
      lastPerson: string;
    }> = [];
    let cur = [...mondayOrder];
    for (let i = 0; i < 7; i++) {
      if (i > 0) cur = rotateRight(cur);
      const d = addDaysToDateString(startDate, i);
      rows.push({
        date: d,
        weekday: getVietnameseWeekdayLabel(d),
        firstPerson: cur[0] || "—",
        lastPerson: cur[cur.length - 1] || "—",
      });
    }
    return rows;
  }, [mondayOrder, startDate]);

  const returningSet = useMemo(
    () => new Set(returningNames),
    [returningNames]
  );

  const movePerson = (idx: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= mondayOrder.length) return;
    setMondayOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setOrderEdited(true);
  };

  const movePersonToIndex = (fromIdx: number, toIdx: number) => {
    if (
      toIdx < 0 ||
      toIdx >= mondayOrder.length ||
      fromIdx === toIdx
    ) {
      return;
    }
    setMondayOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setOrderEdited(true);
  };

  const removePersonFromRotation = (idx: number) => {
    setMondayOrder((prev) => prev.filter((_, i) => i !== idx));
    setOrderEdited(true);
  };

  const handleApply = async () => {
    if (mondayOrder.length === 0) {
      setError("Danh sách xoay vòng đang trống.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      // Truyền baseOrder = rotateLeft(mondayOrder) để khi backend xoay phải 1 vị trí sang Thứ 2
      // sẽ khớp CHÍNH XÁC 100% thứ tự Thứ 2 mà Admin vừa sắp xếp!
      const baseOrderForSunday = rotateLeft(mondayOrder);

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
          baseOrder: baseOrderForSunday,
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
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
              <RefreshCw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Sắp xếp thứ tự &amp; Xoay vòng tuần mới
              </h3>
              <p className="text-xs text-slate-500">
                Kiểm tra &amp; sắp xếp đúng thứ tự trước khi xoay vòng cả 7 ngày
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
              onClick={() => setStartDate(defaultNextMon)}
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
              onClick={() => setStartDate(currentSelectedMon)}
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
                  if (e.target.value) setStartDate(e.target.value);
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

          <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Ghi đè tuần đích nếu đã có lịch
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <input
                type="checkbox"
                checked={excludeAbsent}
                onChange={(e) => setExcludeAbsent(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Trừ nhân sự &quot;Vắng mặt&quot;
            </label>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Cảnh báo rõ nếu có người vắng ở Chủ nhật tuần trước quay lại trực */}
        {returningNames.length > 0 && (
          <div className="mb-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <strong>
                Có {returningNames.length} nhân sự vắng ở cuối tuần trước
              </strong>{" "}
              ({returningNames.join(", ")}): Hệ thống đã khôi phục theo thứ tự
              cũ — hãy kiểm tra hoặc dùng nút <strong>↑ ↓</strong> / chọn ca
              bên dưới để đặt đúng vị trí trước khi xoay vòng.
            </div>
          </div>
        )}

        {excludedAbsentNames.length > 0 && (
          <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            Đã bỏ qua nhân sự đang đánh dấu <strong>Vắng mặt</strong>:{" "}
            <span className="font-semibold text-amber-800">
              {excludedAbsentNames.join(", ")}
            </span>
          </div>
        )}

        {/* BƯỚC 1: Sắp xếp thứ tự trực ngày đầu tuần (Thứ 2) trước khi xoay vòng */}
        <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
                Bước 1: Sắp xếp thứ tự trực {getVietnameseWeekdayLabel(startDate)}{" "}
                ({formatDateDDMMYYYY(startDate)}) • {mondayOrder.length} người
              </h4>
              <p className="text-[11px] text-slate-500">
                {sourceType === "staff_fallback"
                  ? "Khởi tạo từ danh bạ nhân sự Trực ca"
                  : `Gợi ý nối tiếp từ CN ${formatDateDDMMYYYY(sundayDate)}`}
                {orderEdited ? " • Đã chỉnh thứ tự thủ công" : ""}
              </p>
            </div>
            <button
              type="button"
              disabled={fetchingOrder}
              onClick={loadSuggestedOrder}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <RotateCcw
                className={`h-3 w-3 ${fetchingOrder ? "animate-spin" : ""}`}
              />
              Tải lại gợi ý
            </button>
          </div>

          {fetchingOrder ? (
            <div className="space-y-1.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-9 animate-pulse rounded-xl bg-slate-200/70"
                />
              ))}
            </div>
          ) : mondayOrder.length === 0 ? (
            <div className="rounded-xl bg-white py-6 text-center text-xs text-slate-500">
              Chưa có nhân sự nào trong danh sách xoay vòng.
            </div>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
              {mondayOrder.map((personName, idx) => {
                const slot = mondayShiftPreview.slots[idx];
                const isReturning = returningSet.has(personName);
                return (
                  <div
                    key={`${personName}_${idx}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                      isReturning
                        ? "border-amber-300 bg-amber-50/90"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <select
                        value={idx}
                        onChange={(e) =>
                          movePersonToIndex(idx, Number(e.target.value))
                        }
                        title="Chọn nhanh vị trí ca"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 tabular-nums text-[11px] font-extrabold text-slate-800 outline-none focus:border-blue-500"
                      >
                        {mondayOrder.map((_, optIdx) => (
                          <option key={optIdx} value={optIdx}>
                            #{optIdx + 1}
                          </option>
                        ))}
                      </select>

                      {slot && (
                        <span className="hidden shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 tabular-nums text-[10px] font-bold text-slate-700 sm:inline">
                          {formatClockVietnamese(slot.startTime)}–
                          {formatClockVietnamese(slot.endTime)}
                        </span>
                      )}

                      <span className="truncate font-bold text-slate-900">
                        {personName}
                      </span>

                      {isReturning && (
                        <span className="shrink-0 rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          Vắng CN trước
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePerson(idx, "up")}
                        title="Đẩy lên ca trước"
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === mondayOrder.length - 1}
                        onClick={() => movePerson(idx, "down")}
                        title="Đẩy xuống ca sau"
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePersonFromRotation(idx)}
                        title="Bỏ khỏi tuần xoay vòng này"
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* BƯỚC 2: Xem trước kết quả xoay vòng cả 7 ngày (tự cập nhật tức thì) */}
        {weekSummaryPreview.length > 0 && (
          <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Xem trước vòng xoay 7 ngày (cập nhật theo thứ tự trên)</span>
            </div>
            <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-700 sm:grid-cols-2">
              {weekSummaryPreview.map((it) => (
                <div
                  key={it.date}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/85 px-2.5 py-1"
                >
                  <span className="font-semibold text-slate-800">
                    {it.weekday} ({formatDateDDMMYYYY(it.date).slice(0, 5)})
                  </span>
                  <span className="truncate text-slate-600">
                    #1: <strong>{it.firstPerson}</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Nút Áp dụng xoay vòng */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
          >
            Hủy
          </button>

          <button
            type="button"
            disabled={loading || fetchingOrder || mondayOrder.length === 0}
            onClick={handleApply}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {loading
              ? "Đang xoay vòng & lưu..."
              : `Áp dụng xoay vòng tuần ${formatDateDDMMYYYY(startDate)} – ${formatDateDDMMYYYY(endDate)}`}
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
                • Khi gọi tự động không truyền <code>baseOrder</code>, API tự khôi phục đúng vị trí vòng xoay lịch sử (không chèn bừa người vắng cuối tuần trước vào ca bất kỳ).
                <br />• Có thể truyền kèm <code>baseOrder: [...]</code> nếu muốn chỉ định chính xác thứ tự gốc.
                <br />• Truyền <code>{`"format": "docx"`}</code> để nhận thẳng file Word <code>.docx</code>.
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
