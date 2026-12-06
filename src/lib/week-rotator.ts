import crypto from "crypto";
import {
  buildComputedShiftFromDoc,
  ensureMaterializedDayEntry,
  extractSlotsForDate,
  isStaffAbsentInDoc,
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
  /** Nếu true (mặc định): bỏ qua nhân sự đang đánh dấu Vắng mặt */
  excludeAbsent?: boolean;
  /** Nếu true (mặc định): luôn gộp các nhân sự Trực ca chưa trực ở Chủ nhật vào đúng vị trí cũ trong vòng xoay */
  includeAllActiveStaff?: boolean;
  /** Nếu Chủ nhật tuần trước chưa có lịch, tự lấy danh sách nhân sự đang Trực ca làm gốc (mặc định true) */
  fallbackToStaff?: boolean;
  /** Danh sách thứ tự gốc đã được Admin sắp xếp trước khi xoay vòng (nếu truyền sẽ giữ nguyên đúng thứ tự này) */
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
  excludedAbsentNames: string[];
  /** Các nhân sự vắng ở Chủ nhật trước (hoặc mới thêm) được đưa lại vào vòng xoay */
  addedActiveNames: string[];
  updatedDates: string[];
  skippedDates: string[];
  items: RotatedDayResult[];
  summaryText: string;
}

/**
 * Xoay vòng sang phải 1 vị trí:
 * Người cuối danh sách (ca cuối ngày hôm trước) chuyển lên vị trí #1 (ca đầu 06h00 hôm sau),
 * các người còn lại tịnh tiến xuống 1 ca.
 */
export function rotateRightByOne<T>(items: T[]): T[] {
  if (items.length <= 1) return [...items];
  return [items[items.length - 1], ...items.slice(0, items.length - 1)];
}

function buildSlotFromName(
  name: string,
  doc: ScheduleDataDoc
): SlotItemStored {
  const meta = doc.staffMeta?.[name];
  return {
    id: crypto.randomUUID(),
    personName: name,
    phone: meta?.phone || "",
    role: meta?.role || "Trực ca",
    note: "",
    avatar: meta?.avatar || "",
  };
}

function buildSlotsFromNames(
  names: string[],
  doc: ScheduleDataDoc
): SlotItemStored[] {
  return names.map((name) => buildSlotFromName(name, doc));
}

function cloneSlotsWithFreshIds(
  slots: SlotItemStored[],
  doc: ScheduleDataDoc
): SlotItemStored[] {
  return slots.map((s) => {
    const meta = doc.staffMeta?.[s.personName];
    return {
      id: crypto.randomUUID(),
      personName: s.personName,
      phone: s.phone || meta?.phone || "",
      role: meta?.role || s.role || "Trực ca",
      note: "",
      avatar: s.avatar || meta?.avatar || "",
    };
  });
}

function deduplicateSlotsByName(slots: SlotItemStored[]): SlotItemStored[] {
  const seen = new Set<string>();
  const out: SlotItemStored[] = [];
  for (const s of slots) {
    if (!seen.has(s.personName)) {
      seen.add(s.personName);
      out.push(s);
    }
  }
  return out;
}

/**
 * Tìm danh sách thứ tự gần nhất trước `sundayDate` mà `personName` có mặt
 * (ưu tiên lịch sử trực gần nhất; nếu chưa có sẽ dùng thứ tự chuẩn trong `doc.staff`).
 */
function findLastScheduledOrderForPerson(
  doc: ScheduleDataDoc,
  personName: string,
  beforeDate: string
): string[] | null {
  const days = [...(doc.savedSchedule?.days ?? [])]
    .filter((d) => d.date && d.date < beforeDate)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const d of days) {
    const names =
      Array.isArray(d.daySlots) && d.daySlots.length > 0
        ? d.daySlots.map((s) => s.personName)
        : Array.isArray(d.assignments)
          ? d.assignments
          : [];
    if (names.includes(personName)) {
      return names;
    }
  }
  return null;
}

/**
 * Tìm vị trí chèn tự nhiên (ngay sau người đứng liền trước theo vòng tròn lịch sử / danh bạ)
 * để người vắng ở cuối tuần trước trở lại ĐÚNG vị trí trong vòng xoay, KHÔNG chèn bừa vào cuối/đầu ca.
 */
function findNaturalInsertIndex(
  currentList: SlotItemStored[],
  personName: string,
  referenceCycle: string[]
): number {
  if (currentList.length === 0) return 0;
  const refIdx = referenceCycle.indexOf(personName);
  if (refIdx === -1) return currentList.length;

  const currentIndexByName = new Map<string, number>();
  currentList.forEach((s, idx) => currentIndexByName.set(s.personName, idx));

  // Duyệt ngược vòng tròn để tìm người đứng ngay trước `personName` đang có mặt trong `currentList`
  const refLen = referenceCycle.length;
  for (let step = 1; step < refLen; step++) {
    const predName = referenceCycle[(refIdx - step + refLen) % refLen];
    const predIdx = currentIndexByName.get(predName);
    if (predIdx !== undefined) {
      return predIdx + 1;
    }
  }

  return currentList.length;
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
 * Tạo lịch trực 7 ngày (hoặc N ngày) tự động xoay vòng dựa vào lịch Chủ nhật tuần trước:
 * - Nếu truyền `baseOrder`: giữ CHÍNH XÁC thứ tự đã được sắp xếp trước khi xoay vòng (không tự ý chèn thêm).
 * - Nếu không truyền `baseOrder`:
 *   + Lấy lịch Chủ nhật tuần trước làm gốc, loại bỏ nhân sự "Vắng mặt".
 *   + Với nhân sự "Trực ca" bị vắng ở cuối tuần trước: khôi phục đúng vị trí tương đối theo vòng xoay
 *     lịch sử trực gần nhất (hoặc thứ tự danh bạ `doc.staff`), không tự ý chèn vào ca bất kỳ.
 *   + Nếu Chủ nhật chưa có lịch, dùng toàn bộ nhân sự đang "Trực ca" theo đúng thứ tự danh bạ.
 */
export function rotateWeekFromSunday(
  doc: ScheduleDataDoc,
  options: RotateWeekOptions = {}
):
  | { ok: true; result: RotateWeekResult; mutatedDoc: ScheduleDataDoc }
  | { ok: false; error: string; status: number } {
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
  const excludeAbsent = options.excludeAbsent !== false;
  const includeAllActiveStaff = options.includeAllActiveStaff !== false;
  const fallbackToStaff = options.fallbackToStaff !== false;

  const allUniqueStaff = Array.from(
    new Set(
      (doc.staff ?? [])
        .map((s) => String(s).trim())
        .filter((s) => s.length > 0)
    )
  );
  const activeStaffNames = allUniqueStaff.filter(
    (name) => !excludeAbsent || !isStaffAbsentInDoc(doc, name)
  );
  const excludedAbsentNames = excludeAbsent
    ? allUniqueStaff.filter((name) => isStaffAbsentInDoc(doc, name))
    : [];

  const filterAbsent = (list: SlotItemStored[]) =>
    excludeAbsent
      ? list.filter((s) => !isStaffAbsentInDoc(doc, s.personName))
      : [...list];

  const addedActiveSet = new Set<string>();
  const mergeActiveStaffInCanonicalOrder = (
    baseList: SlotItemStored[]
  ): SlotItemStored[] => {
    const deduped = deduplicateSlotsByName(baseList);
    if (!includeAllActiveStaff) return deduped;

    const existingNames = new Set(deduped.map((s) => s.personName));
    const merged = [...deduped];

    for (const activeName of activeStaffNames) {
      if (existingNames.has(activeName)) continue;
      // Ưu tiên vị trí từ ngày trực gần nhất của người đó trước Chủ nhật; fallback thứ tự danh bạ doc.staff
      const refCycle =
        findLastScheduledOrderForPerson(doc, activeName, sundayDate) ||
        allUniqueStaff;
      const insertAt = findNaturalInsertIndex(merged, activeName, refCycle);
      merged.splice(insertAt, 0, buildSlotFromName(activeName, doc));
      existingNames.add(activeName);
      addedActiveSet.add(activeName);
    }
    return merged;
  };

  let sourceType: RotateWeekResult["sourceType"] = "sunday_schedule";
  let baseDaySlots: SlotItemStored[] = [];
  let baseNightSlots: SlotItemStored[] = [];

  // Khi Admin đã sắp xếp rõ thứ tự trước khi xoay vòng (`baseOrder`), giữ đúng 100% thứ tự đó!
  if (Array.isArray(options.baseOrder) && options.baseOrder.length > 0) {
    const cleaned = Array.from(
      new Set(
        options.baseOrder
          .map((s) => String(s).trim())
          .filter((s) => s.length > 0)
      )
    );
    if (cleaned.length > 0) {
      sourceType = "base_order";
      const slots = buildSlotsFromNames(cleaned, doc);
      baseDaySlots = slots;
      baseNightSlots = slots;
    }
  }

  if (baseDaySlots.length === 0 && baseNightSlots.length === 0) {
    const sunDayRaw = extractSlotsForDate(doc, sundayDate, "day");
    const sunNightRaw = extractSlotsForDate(doc, sundayDate, "night");

    if (sunDayRaw.length > 0 || sunNightRaw.length > 0) {
      sourceType = "sunday_schedule";
      const filteredDay = filterAbsent(sunDayRaw);
      const filteredNight = filterAbsent(sunNightRaw);
      const primaryDay = filteredDay.length > 0 ? filteredDay : filteredNight;
      const primaryNight =
        filteredNight.length > 0 ? filteredNight : filteredDay;
      baseDaySlots = mergeActiveStaffInCanonicalOrder(primaryDay);
      baseNightSlots = mergeActiveStaffInCanonicalOrder(primaryNight);
    } else if (fallbackToStaff && activeStaffNames.length > 0) {
      sourceType = "staff_fallback";
      baseDaySlots = buildSlotsFromNames(activeStaffNames, doc);
      baseNightSlots = buildSlotsFromNames(activeStaffNames, doc);
    }
  }

  if (baseDaySlots.length === 0 && baseNightSlots.length === 0) {
    return {
      ok: false,
      status: 400,
      error: `Không có nhân sự đang ở trạng thái "Trực ca" (hoặc lịch Chủ nhật ${formatDateDDMMYYYY(
        sundayDate
      )} đang trống) để xoay vòng.`,
    };
  }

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
      entry.daySlots = cloneSlotsWithFreshIds(currentDay, workingDoc);
      entry.nightSlots = cloneSlotsWithFreshIds(currentNight, workingDoc);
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
      excludedAbsentNames,
      addedActiveNames: Array.from(addedActiveSet),
      updatedDates,
      skippedDates,
      items,
      summaryText: buildSummaryText(targetStartDate, endDate, sundayDate, items),
    },
  };
}
