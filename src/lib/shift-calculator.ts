export type ShiftType = "day" | "night";

export const SHIFT_TOTAL_MINUTES = 12 * 60; // 720 phút (12 tiếng)
export const SLOT_STEP_MINUTES = 30; // Bước chia giờ chẵn 30 phút (24 khung × 30p = 720p)
export const TOTAL_HALF_HOUR_BLOCKS = SHIFT_TOTAL_MINUTES / SLOT_STEP_MINUTES; // 24 khung 30 phút
export const EARLY_WINDOW_MINUTES = 3 * 60; // 180 phút (06:00-09:00 & 18:00-21:00)
export const EARLY_SLOT_DISCOUNT_MINUTES = 30; // Ca đầu ngắn hơn 30 phút so với ca sau khi không chia hết
export const STANDARD_EARLY_SLOT_MINUTES = 60; // 1h00 chuẩn cho 3 ca đầu (6h-9h & 18h-21h)
export const STANDARD_SLOT_MINUTES = 90; // 1h30 chuẩn cho 6 ca còn lại (9h-18h & 21h-6h)
export const STANDARD_PEOPLE_COUNT = 9; // 3 * 60 + 6 * 90 = 720 phút (9 người chuẩn)

export const SHIFT_CONFIG: Record<
  ShiftType,
  {
    type: ShiftType;
    label: string;
    shortLabel: string;
    timeRange: string;
    earlyWindowLabel: string;
    startMinuteOfDay: number; // phút tính từ 00:00
    totalMinutes: number;
  }
> = {
  day: {
    type: "day",
    label: "Ca Sáng (Ngày)",
    shortLabel: "Ca Sáng",
    timeRange: "06:00 – 18:00",
    earlyWindowLabel: "06:00 – 09:00",
    startMinuteOfDay: 6 * 60, // 360
    totalMinutes: SHIFT_TOTAL_MINUTES,
  },
  night: {
    type: "night",
    label: "Ca Đêm",
    shortLabel: "Ca Đêm",
    timeRange: "18:00 – 06:00 (+1)",
    earlyWindowLabel: "18:00 – 21:00",
    startMinuteOfDay: 18 * 60, // 1080
    totalMinutes: SHIFT_TOTAL_MINUTES,
  },
};

export interface RawAssignment {
  _id: string;
  staffId?: string | null;
  personName: string;
  phone?: string;
  role?: string;
  note?: string;
  avatar?: string;
  order: number;
}

export interface ComputedSlot extends RawAssignment {
  index: number;
  startMinuteAbsolute: number; // phút từ 00:00 của ngày ca trực (có thể >= 1440 với ca đêm)
  endMinuteAbsolute: number;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  startIsNextDay: boolean;
  endIsNextDay: boolean;
  durationMinutes: number;
  durationLabel: string; // "1h00", "1h30", "1h11", "1h41"
  isEarlySlot: boolean; // true cho các ca đầu (khung 6h-9h Sáng & Tối, ít hơn 30 phút)
  deltaFromStandard: number; // so với chuẩn (60p cho ca đầu, 90p cho ca sau)
}

export type StaffingStatus =
  | "empty"
  | "understaffed"
  | "standard"
  | "overstaffed";

export interface ComputedShiftSummary {
  date: string;
  shiftType: ShiftType;
  label: string;
  timeRange: string;
  totalMinutes: number;
  standardMinutesPerPerson: number;
  standardEarlyMinutesPerPerson: number;
  standardPeopleCount: number;
  peopleCount: number;
  earlySlotCount: number;
  earlySlotMinutes: number;
  normalSlotMinutes: number;
  earlyDurationLabel: string;
  normalDurationLabel: string;
  averageMinutesPerPerson: number;
  averageDurationLabel: string;
  deltaMinutesFromStandard: number;
  status: StaffingStatus;
  statusMessage: string;
  slots: ComputedSlot[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface ShiftDurationPlan {
  count: number;
  earlyCount: number;
  earlyMinutesExact: number;
  normalMinutesExact: number;
  earlyMinutesRounded: number;
  normalMinutesRounded: number;
  earlyDurationLabel: string;
  normalDurationLabel: string;
  deltaFromStandardNormal: number;
}

export function formatClock(totalMinutesFromMidnight: number): {
  time: string;
  isNextDay: boolean;
} {
  const isNextDay = totalMinutesFromMidnight >= 1440;
  const wrapped = ((totalMinutesFromMidnight % 1440) + 1440) % 1440;
  const hours = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  return {
    time: `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`,
    isNextDay,
  };
}

export function formatClockVietnamese(timeHHMM: string): string {
  return timeHHMM.replace(":", "h");
}

export function formatDuration(minutes: number): string {
  const rounded = Math.round(minutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h}h00`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

export function formatDelta(deltaMinutes: number): string {
  const rounded = Math.round(deltaMinutes);
  if (rounded === 0) return "Chuẩn";
  const sign = rounded > 0 ? "+" : "-";
  const abs = Math.abs(rounded);
  if (abs >= 60) {
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return `${sign}${h}h${String(m).padStart(2, "0")}`;
  }
  return `${sign}${abs} phút`;
}

/**
 * Tính kế hoạch chia giờ theo bước chẵn 30 phút (24 khung × 30 phút = 720 phút / 12 tiếng):
 * - Đủ 9 người (chuẩn): 3 ca đầu (06h–09h & 18h–21h) = 1h00, 6 ca sau = 1h30.
 * - Vắng 1 người (8 người): cộng +30p cho các ca 1h -> tất cả 8 ca đều tròn 1h30 (06h–07h30, 07h30–09h00, ...).
 * - Vắng 2 người (7 người): 4 ca đầu = 1h30, 3 ca sau = 2h00 (cộng +30p).
 * - Vắng 3 người (6 người): tất cả 6 ca đều tròn 2h00.
 * - Thêm người (10, 11, 12 người): giảm từng nấc 30p từ các ca đầu (10 người: 6 ca 1h00 + 4 ca 1h30; 12 người: 12 ca 1h00).
 * - Mọi mốc giờ luôn tròn :00 hoặc :30, tổng luôn đúng 720 phút, không hở và không chồng chéo.
 */
export function calculateShiftDurationPlan(
  count: number,
  totalMinutes: number = SHIFT_TOTAL_MINUTES
): ShiftDurationPlan {
  if (count <= 0) {
    return {
      count: 0,
      earlyCount: 0,
      earlyMinutesExact: 0,
      normalMinutesExact: 0,
      earlyMinutesRounded: 0,
      normalMinutesRounded: 0,
      earlyDurationLabel: "—",
      normalDurationLabel: "—",
      deltaFromStandardNormal: 0,
    };
  }

  const totalBlocks = Math.floor(totalMinutes / SLOT_STEP_MINUTES);

  // Trường hợp chuẩn thực tế (1..24 người): chia trọn vẹn theo các khung 30 phút
  if (count <= totalBlocks && totalBlocks * SLOT_STEP_MINUTES === totalMinutes) {
    const baseBlocks = Math.floor(totalBlocks / count);
    const remainder = totalBlocks % count;

    if (remainder === 0) {
      // Chia đều tròn 30 phút cho tất cả các ca (vd: 8 người = 1h30, 6 người = 2h00, 12 người = 1h00)
      const uniformMinutes = baseBlocks * SLOT_STEP_MINUTES;
      const delta =
        count === STANDARD_PEOPLE_COUNT - 1
          ? SLOT_STEP_MINUTES
          : uniformMinutes - STANDARD_SLOT_MINUTES;

      return {
        count,
        earlyCount: 0,
        earlyMinutesExact: uniformMinutes,
        normalMinutesExact: uniformMinutes,
        earlyMinutesRounded: uniformMinutes,
        normalMinutesRounded: uniformMinutes,
        earlyDurationLabel: formatDuration(uniformMinutes),
        normalDurationLabel: formatDuration(uniformMinutes),
        deltaFromStandardNormal: delta,
      };
    }

    // Không chia hết cho 24 khung 30p:
    // (count - remainder) ca đầu ngắn hơn đúng 30 phút so với (remainder) ca sau
    const shortCount = count - remainder;
    const shortMinutes = baseBlocks * SLOT_STEP_MINUTES;
    const longMinutes = (baseBlocks + 1) * SLOT_STEP_MINUTES;
    const delta =
      count === STANDARD_PEOPLE_COUNT
        ? 0
        : count < STANDARD_PEOPLE_COUNT
          ? longMinutes - STANDARD_SLOT_MINUTES
          : Math.round(totalMinutes / count - totalMinutes / STANDARD_PEOPLE_COUNT);

    return {
      count,
      earlyCount: shortCount,
      earlyMinutesExact: shortMinutes,
      normalMinutesExact: longMinutes,
      earlyMinutesRounded: shortMinutes,
      normalMinutesRounded: longMinutes,
      earlyDurationLabel: formatDuration(shortMinutes),
      normalDurationLabel: formatDuration(longMinutes),
      deltaFromStandardNormal: delta,
    };
  }

  // Fallback nếu số người vượt quá 24 người trong 1 ca 12 tiếng
  const equalMinutes = totalMinutes / count;
  const rounded = Math.round(equalMinutes);
  return {
    count,
    earlyCount: 0,
    earlyMinutesExact: equalMinutes,
    normalMinutesExact: equalMinutes,
    earlyMinutesRounded: rounded,
    normalMinutesRounded: rounded,
    earlyDurationLabel: formatDuration(equalMinutes),
    normalDurationLabel: formatDuration(equalMinutes),
    deltaFromStandardNormal: rounded - STANDARD_SLOT_MINUTES,
  };
}

/**
 * Tự động chia 12 tiếng (720 phút) cho N người trực trong ca theo bước tròn 30 phút:
 * - N = 9  -> 3 ca đầu (6h–9h / 18h–21h) 1h00 + 6 ca sau 1h30 (chuẩn mẫu lịch tuần tra)
 * - N = 8  -> vắng 1 người -> +30p cho các ca 1h -> tất cả 8 ca đều tròn 1h30
 * - N = 7  -> vắng 2 người -> 4 ca đầu 1h30 + 3 ca sau 2h00
 * - N = 6  -> vắng 3 người -> tất cả 6 ca đều tròn 2h00
 * - N > 9  -> thêm người -> tự động giảm từng nấc 30p cho các ca đầu
 * Tổng thời gian các slot luôn đúng 720 phút, liền mạch không hở và không chồng chéo.
 */
export function computeShiftSlots(
  date: string,
  shiftType: ShiftType,
  rawAssignments: RawAssignment[],
  meta?: { updatedAt?: string; updatedBy?: string }
): ComputedShiftSummary {
  const config = SHIFT_CONFIG[shiftType];
  const sorted = [...rawAssignments].sort((a, b) => a.order - b.order);
  const count = sorted.length;

  const plan = calculateShiftDurationPlan(count, config.totalMinutes);

  // Tính mốc tích lũy để tổng luôn đúng 720 phút, không bị lệch làm tròn
  const boundaries: number[] = [0];
  for (let i = 1; i <= count; i++) {
    if (i === count) {
      boundaries.push(config.totalMinutes);
    } else if (i <= plan.earlyCount) {
      boundaries.push(i * plan.earlyMinutesExact);
    } else {
      boundaries.push(
        plan.earlyCount * plan.earlyMinutesExact +
          (i - plan.earlyCount) * plan.normalMinutesExact
      );
    }
  }

  const slots: ComputedSlot[] = sorted.map((item, idx) => {
    const startRel = Math.round(boundaries[idx]);
    const endRel = Math.round(boundaries[idx + 1]);
    const durationMinutes = endRel - startRel;
    const startAbs = config.startMinuteOfDay + startRel;
    const endAbs = config.startMinuteOfDay + endRel;
    const isEarlySlot = idx < plan.earlyCount;

    const startClock = formatClock(startAbs);
    const endClock = formatClock(endAbs);

    const standardTarget =
      startRel < EARLY_WINDOW_MINUTES
        ? STANDARD_EARLY_SLOT_MINUTES
        : STANDARD_SLOT_MINUTES;

    return {
      ...item,
      index: idx,
      startMinuteAbsolute: startAbs,
      endMinuteAbsolute: endAbs,
      startTime: startClock.time,
      endTime: endClock.time,
      startIsNextDay: startClock.isNextDay,
      endIsNextDay: endClock.isNextDay,
      durationMinutes,
      durationLabel: formatDuration(durationMinutes),
      isEarlySlot,
      deltaFromStandard: durationMinutes - standardTarget,
    };
  });

  const avgMinutes = count > 0 ? config.totalMinutes / count : 0;
  const deltaNormal = count > 0 ? plan.deltaFromStandardNormal : 0;
  const normalCount = count - plan.earlyCount;

  let status: StaffingStatus = "standard";
  let statusMessage = `Đủ ${STANDARD_PEOPLE_COUNT} người • 3 ca đầu (${config.earlyWindowLabel}): 1h00 • 6 ca sau: 1h30`;

  if (count === 0) {
    status = "empty";
    statusMessage = `Chưa có người trực (chuẩn ${STANDARD_PEOPLE_COUNT} người: 3 ca 1h00 + 6 ca 1h30)`;
  } else if (count < STANDARD_PEOPLE_COUNT) {
    status = "understaffed";
    const missing = STANDARD_PEOPLE_COUNT - count;
    if (plan.earlyCount === 0) {
      statusMessage =
        missing === 1
          ? `Vắng 1 người • Tất cả ${count} ca đều ${plan.normalDurationLabel} (+30p ca ${config.earlyWindowLabel})`
          : `Vắng ${missing} người • Tất cả ${count} ca đều ${plan.normalDurationLabel}`;
    } else {
      statusMessage = `Vắng ${missing} người • ${plan.earlyCount} ca đầu ${plan.earlyDurationLabel} • ${normalCount} ca sau ${plan.normalDurationLabel}`;
    }
  } else if (count > STANDARD_PEOPLE_COUNT) {
    status = "overstaffed";
    const extra = count - STANDARD_PEOPLE_COUNT;
    statusMessage =
      plan.earlyCount > 0
        ? `Thêm ${extra} người • ${plan.earlyCount} ca đầu ${plan.earlyDurationLabel} • ${normalCount} ca sau ${plan.normalDurationLabel}`
        : `Thêm ${extra} người • Tất cả ${count} ca đều ${plan.normalDurationLabel}`;
  }

  return {
    date,
    shiftType,
    label: config.label,
    timeRange: config.timeRange,
    totalMinutes: config.totalMinutes,
    standardMinutesPerPerson: STANDARD_SLOT_MINUTES,
    standardEarlyMinutesPerPerson: STANDARD_EARLY_SLOT_MINUTES,
    standardPeopleCount: STANDARD_PEOPLE_COUNT,
    peopleCount: count,
    earlySlotCount: plan.earlyCount,
    earlySlotMinutes: plan.earlyMinutesRounded,
    normalSlotMinutes: plan.normalMinutesRounded,
    earlyDurationLabel: plan.earlyDurationLabel,
    normalDurationLabel: plan.normalDurationLabel,
    averageMinutesPerPerson: Math.round(avgMinutes * 10) / 10,
    averageDurationLabel:
      count === 0
        ? "—"
        : plan.earlyCount > 0
          ? `${plan.earlyDurationLabel} / ${plan.normalDurationLabel}`
          : plan.normalDurationLabel,
    deltaMinutesFromStandard: deltaNormal,
    status,
    statusMessage,
    slots,
    updatedAt: meta?.updatedAt,
    updatedBy: meta?.updatedBy,
  };
}

/**
 * Lấy ngày hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7) định dạng YYYY-MM-DD
 */
export function getVietnamDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

/**
 * Lấy phút hiện tại trong ngày (0..1439) theo múi giờ Việt Nam
 */
export function getVietnamMinuteOfDay(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return (hour % 24) * 60 + minute;
}

export function addDaysToDateString(
  dateStr: string,
  deltaDays: number
): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function isValidDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Trả về thứ trong tuần theo UTC: 0 = Chủ nhật, 1 = Thứ 2, ..., 6 = Thứ 7
 */
export function getDayOfWeekUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Lấy ngày Thứ 2 đầu tuần chứa `dateStr` (tuần Việt Nam: Thứ 2 -> Chủ nhật)
 */
export function getMondayOfWeek(dateStr: string): string {
  const dow = getDayOfWeekUTC(dateStr); // 0=CN, 1=T2, ..., 6=T7
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  return addDaysToDateString(dateStr, diffToMonday);
}

/**
 * Lấy ngày Thứ 2 của tuần kế tiếp so với `dateStr`.
 * (Rất tiện cho bot chạy cuối tuần: Thứ 7 -> +2 ngày, Chủ nhật -> +1 ngày, Thứ 2 -> +7 ngày)
 */
export function getNextMonday(dateStr: string): string {
  const dow = getDayOfWeekUTC(dateStr); // 0=CN, 1=T2, ..., 6=T7
  const daysUntilMonday = dow === 0 ? 1 : 8 - dow;
  return addDaysToDateString(dateStr, daysUntilMonday);
}

/**
 * Nhãn thứ tiếng Việt chuẩn hành chính: "Thứ 2", ..., "Thứ 7", "Chủ nhật"
 */
export function getVietnameseWeekdayLabel(dateStr: string): string {
  const dow = getDayOfWeekUTC(dateStr);
  const map: Record<number, string> = {
    0: "Chủ nhật",
    1: "Thứ 2",
    2: "Thứ 3",
    3: "Thứ 4",
    4: "Thứ 5",
    5: "Thứ 6",
    6: "Thứ 7",
  };
  return map[dow] || "";
}

export function formatDateDDMMYYYY(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Kiểm tra slot có đang trực tại thời điểm hiện tại hay không
 */
export function isSlotCurrentlyActive(
  scheduleDate: string,
  slot: ComputedSlot,
  now: Date = new Date()
): boolean {
  const todayVN = getVietnamDateString(now);
  const minuteVN = getVietnamMinuteOfDay(now);

  if (scheduleDate === todayVN) {
    return (
      minuteVN >= slot.startMinuteAbsolute &&
      minuteVN < slot.endMinuteAbsolute
    );
  }

  // Trường hợp ca đêm của ngày hôm qua kéo sang 00:00 - 06:00 sáng hôm nay
  const yesterdayVN = addDaysToDateString(todayVN, -1);
  if (scheduleDate === yesterdayVN) {
    const shiftedMinute = minuteVN + 1440;
    return (
      shiftedMinute >= slot.startMinuteAbsolute &&
      shiftedMinute < slot.endMinuteAbsolute
    );
  }

  return false;
}
