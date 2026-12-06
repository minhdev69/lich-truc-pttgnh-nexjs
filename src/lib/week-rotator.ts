import crypto from "crypto";
import {
  buildComputedShiftFromDoc,
  ensureMaterializedDayEntry,
  extractSlotsForDate,
  syncLegacyAssignmentsArray,
  type ScheduleDataDoc,
  type SlotItemStored,
} from "@/lib/app-config-store";
import {
  addDaysToDateString,
  formatClockVietnamese,
  formatDateDDMMYYYY,
  getMondayOfWeek,
  getNextMonday,
  getVietnamDateString,
  getVietnameseWeekdayLabel,
  type ComputedShiftSummary,
} from "@/lib/shift-calculator";

export interface RotateWeekOptions {
  /** Ngày bắt đầu tuần mới (YYYY-MM-DD, mặc định Thứ 2 tuần kế tiếp theo giờ VN) */
  startDate?: string;
  /** Nếu startDate không truyền: "next_week" (mặc định cho bot cuối tuần) hoặc "current_week" */
  mode?: "next_week" | "current_week";
  /** Ngày Chủ nhật tuần trước dùng làm gốc xoay vòng (mặc định startDate - 1 ngày) */
  sundayDate?: string;
  /** Số ngày cần tạo (mặc định 7 ngày: Thứ 2 -> Chủ nhật) */
  days?: number;
  /** Ghi đè nếu tuần đích đã có lịch (mặc định true) */
  overwrite?: boolean;
  /** Nếu true: chỉ xem trước kết quả xoay vòng, không ghi vào DB */
  dryRun?: boolean;
  /** Nếu true: bỏ qua các nhân sự nằm trong danh sách absent */
  excludeAbsent?: boolean;
  /** Nếu Chủ nhật tuần trước chưa có lịch, cho phép lấy danh sách staff hiện tại làm gốc */
  fallbackToStaff?: boolean;
  /** Tùy chọn truyền trực tiếp danh sách gốc (nếu bot muốn tự truyền thứ tự Chủ nhật) */
  baseOrder?: string[];
}

export interface RotatedDayResult {
  date: string;
  weekday: string;
  skipped: boolean;
  day: ComputedShiftSummary;
  night: ComputedShiftSummary;
}

export interface RotateWeekResult {
  startDate: string;
  endDate: string;
  sundayDate: string;
  days: number;
  dryRun: boolean;
  overwrite: boolean;
  sourceType: "sunday_schedule" | "base_order" | "staff_fallback";
  sourceDayOrder: string[];
  sourceNightOrder: string[];
  updatedDates: string[];
  skippedDates: string[];
  items: RotatedDayResult[];
  summaryText: string;
}

/**
 * Xoay vòng sang phải 1 vị trí:
 * Người cuối danh sách (ca cuối ngày hôm trước) chuyển lên vị trí #1 (ca đầu 06h00 hôm sau),
 * các người còn lại tịnh tiến xuống 1 ca.
 * Khớp chính xác quy luật mẫu lịch tuần tra 23/11 -> 29/11.
 */
export function rotateRightByOne<T>(items: T[]): T[] {
  if (items.length <= 1) return [...items];
  return [items[items.length - 1], ...items.slice(0, items.length - 1)];
}

function buildSlotsFromNames(
  names: string[],
  doc: ScheduleDataDoc
): SlotItemStored[] {
  const staffMeta = doc.staffMeta ?? {};
  return names.map((name) => ({
    id: crypto.randomUUID(),
    personName: name,
    phone: staffMeta[name]?.phone || "",
    role: staffMeta[name]?.role || "Trực ca",
    note: "",
  }));
}

function cloneSlotsWithFreshIds(slots: SlotItemStored[]): SlotItemStored[] {
  return slots.map((s) => ({
    id: crypto.randomUUID(),
    personName: s.personName,
    phone: s.phone || "",
    role: s.role || "Trực ca",
    note: "",
  }));
}

function buildSummaryText(
  startDate: string,
  endDate: string,
  sundayDate: string,
  items: RotatedDayResult[]
): string {
  const lines: string[] = [
    `LỊCH TUẦN TRA (${formatDateDDMMYYYY(startDate)} – ${formatDateDDMMYYYY(endDate)})`,
    `Xoay vòng từ Chủ nhật ${formatDateDDMMYYYY(sundayDate)}:`,
    "",
  ];

  for (const item of items) {
    lines.push(`${item.weekday}, ngày ${formatDateDDMMYYYY(item.date)}`);
    const rowCount = Math.max(item.day.slots.length, item.night.slots.length);
    for (let i = 0; i < rowCount; i++) {
      const d = item.day.slots[i];
      const n = item.night.slots[i];
      const name =
        d && n && d.personName !== n.personName
          ? `${d.personName} / ${n.personName}`
          : d?.personName || n?.personName || "";
      const dayRange = d
        ? `${formatClockVietnamese(d.startTime)}–${formatClockVietnamese(d.endTime)}`
        : "—";
      const nightRange = n
        ? `${formatClockVietnamese(n.startTime)}–${formatClockVietnamese(n.endTime)}`
        : "—";
      lines.push(`  ${i + 1}. ${name}: ${dayRange} | ${nightRange}`);
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

/**
 * Tạo lịch trực 7 ngày (hoặc N ngày) tự động xoay vòng dựa vào lịch Chủ nhật tuần trước.
 * Lưu ý: hàm này mutate `workingDoc` (nếu `dryRun: true` sẽ tự clone để không thay đổi `doc` gốc).
 */
export function rotateWeekFromSunday(
  doc: ScheduleDataDoc,
  options: RotateWeekOptions = {}
): { ok: true; result: RotateWeekResult; mutatedDoc: ScheduleDataDoc } | { ok: false; error: string; status: number } {
  const todayVN = getVietnamDateString();
  const targetStartDate =
    options.startDate ||
    (options.mode === "current_week"
      ? getMondayOfWeek(todayVN)
      : getNextMonday(todayVN));

  const numDays = Math.min(Math.max(Number(options.days) || 7, 1), 31);
  const endDate = addDaysToDateString(targetStartDate, numDays - 1);
  const sundayDate =
    options.sundayDate || addDaysToDateString(targetStartDate, -1);
  const overwrite = options.overwrite !== false;
  const dryRun = Boolean(options.dryRun);
  const excludeAbsent = Boolean(options.excludeAbsent);
  const fallbackToStaff = Boolean(options.fallbackToStaff);

  const absentSet = new Set(doc.absent ?? []);
  const filterAbsent = (list: SlotItemStored[]) =>
    excludeAbsent
      ? list.filter((s) => !absentSet.has(s.personName))
      : [...list];

  let sourceType: RotateWeekResult["sourceType"] = "sunday_schedule";
  let baseDaySlots: SlotItemStored[] = [];
  let baseNightSlots: SlotItemStored[] = [];

  if (Array.isArray(options.baseOrder) && options.baseOrder.length > 0) {
    const cleaned = options.baseOrder
      .map((s) => String(s).trim())
      .filter((s) => s.length > 0);
    if (cleaned.length > 0) {
      sourceType = "base_order";
      baseDaySlots = filterAbsent(buildSlotsFromNames(cleaned, doc));
      baseNightSlots = filterAbsent(buildSlotsFromNames(cleaned, doc));
    }
  }

  if (baseDaySlots.length === 0 && baseNightSlots.length === 0) {
    const sunDay = filterAbsent(extractSlotsForDate(doc, sundayDate, "day"));
    const sunNight = filterAbsent(
      extractSlotsForDate(doc, sundayDate, "night")
    );

    if (sunDay.length > 0 || sunNight.length > 0) {
      sourceType = "sunday_schedule";
      baseDaySlots = sunDay.length > 0 ? sunDay : sunNight;
      baseNightSlots = sunNight.length > 0 ? sunNight : sunDay;
    } else if (fallbackToStaff) {
      const staffNames = (doc.staff ?? [])
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !absentSet.has(s));
      if (staffNames.length > 0) {
        sourceType = "staff_fallback";
        baseDaySlots = buildSlotsFromNames(staffNames, doc);
        baseNightSlots = buildSlotsFromNames(staffNames, doc);
      }
    }
  }

  if (baseDaySlots.length === 0 && baseNightSlots.length === 0) {
    return {
      ok: false,
      status: 400,
      error: `Không tìm thấy lịch trực ngày Chủ nhật ${formatDateDDMMYYYY(
        sundayDate
      )} (${sundayDate}) để làm gốc xoay vòng. Vui lòng kiểm tra lại lịch ngày ${sundayDate} hoặc bật fallbackToStaff.`,
    };
  }

  // Clone sâu doc nếu là dryRun để không làm thay đổi object gốc
  const workingDoc: ScheduleDataDoc = dryRun
    ? (JSON.parse(JSON.stringify(doc)) as ScheduleDataDoc)
    : doc;

  let currentDay = baseDaySlots;
  let currentNight = baseNightSlots;
  const updatedDates: string[] = [];
  const skippedDates: string[] = [];
  const items: RotatedDayResult[] = [];

  for (let i = 0; i < numDays; i++) {
    const date = addDaysToDateString(targetStartDate, i);
    // Mỗi ngày xoay vòng tiến 1 vị trí (kể cả khi ngày đó bị skip vì overwrite=false,
    // thứ tự xoay vẫn đúng theo ngày lịch!)
    currentDay = rotateRightByOne(currentDay);
    currentNight = rotateRightByOne(currentNight);

    const existingDay = extractSlotsForDate(workingDoc, date, "day");
    const existingNight = extractSlotsForDate(workingDoc, date, "night");
    const hasExisting = existingDay.length > 0 || existingNight.length > 0;

    let skipped = false;
    if (!overwrite && hasExisting) {
      skipped = true;
      skippedDates.push(date);
    } else {
      const entry = ensureMaterializedDayEntry(workingDoc, date);
      entry.daySlots = cloneSlotsWithFreshIds(currentDay);
      entry.nightSlots = cloneSlotsWithFreshIds(currentNight);
      syncLegacyAssignmentsArray(entry);
      updatedDates.push(date);
    }

    items.push({
      date,
      weekday: getVietnameseWeekdayLabel(date),
      skipped,
      day: buildComputedShiftFromDoc(workingDoc, date, "day"),
      night: buildComputedShiftFromDoc(workingDoc, date, "night"),
    });
  }

  if (!dryRun && updatedDates.length > 0) {
    workingDoc.startDate = targetStartDate;
    workingDoc.numDays = numDays;
    if (workingDoc.savedSchedule) {
      workingDoc.savedSchedule.startDate = targetStartDate;
      workingDoc.savedSchedule.numDays = numDays;
    }
  }

  return {
    ok: true,
    mutatedDoc: workingDoc,
    result: {
      startDate: targetStartDate,
      endDate,
      sundayDate,
      days: numDays,
      dryRun,
      overwrite,
      sourceType,
      sourceDayOrder: baseDaySlots.map((s) => s.personName),
      sourceNightOrder: baseNightSlots.map((s) => s.personName),
      updatedDates,
      skippedDates,
      items,
      summaryText: buildSummaryText(targetStartDate, endDate, sundayDate, items),
    },
  };
}
