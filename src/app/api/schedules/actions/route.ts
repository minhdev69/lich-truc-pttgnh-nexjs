import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  addDaysToDateString,
  formatDateDDMMYYYY,
  getMondayOfWeek,
  isValidDateString,
  parseCustomTimeRange,
  SHIFT_TOTAL_MINUTES,
  type ShiftType,
} from "@/lib/shift-calculator";
import {
  buildComputedShiftFromDoc,
  ensureMaterializedDayEntry,
  extractSlotsForDate,
  getScheduleDataDoc,
  isStaffAbsentInDoc,
  saveScheduleDataDoc,
  syncLegacyAssignmentsArray,
  type SlotItemStored,
} from "@/lib/app-config-store";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    const doc = await getScheduleDataDoc();

    if (action === "save_day") {
      const date = String(body.date || "").trim();
      if (!isValidDateString(date)) {
        return NextResponse.json(
          { error: "Ngày trực không hợp lệ (YYYY-MM-DD)." },
          { status: 400 }
        );
      }

      if (!Array.isArray(body.daySlots) || !Array.isArray(body.nightSlots)) {
        return NextResponse.json(
          { error: "Dữ liệu danh sách Ca Sáng / Ca Đêm không hợp lệ." },
          { status: 400 }
        );
      }

      const staffMeta = doc.staffMeta ?? {};

      const sanitizeSlots = (
        rawList: unknown[],
        shiftType: ShiftType
      ): SlotItemStored[] => {
        const cleaned = rawList
          .map((item) => {
            const obj = (item ?? {}) as Record<string, unknown>;
            const personName = String(obj.personName ?? "").trim();
            if (!personName) return null;
            const meta = staffMeta[personName];
            const rawId = String(obj.id ?? obj._id ?? "").trim();
            const id =
              rawId && !rawId.startsWith("slot_") ? rawId : crypto.randomUUID();
            const phone = String(obj.phone ?? "").trim() || meta?.phone || "";
            const role = String(obj.role ?? "").trim() || meta?.role || "Trực ca";
            const note = String(obj.note ?? "").trim();
            const avatar = String(obj.avatar ?? "").trim() || meta?.avatar || "";
            const rawDur =
              typeof obj.durationMinutes === "number" &&
              Number.isFinite(obj.durationMinutes) &&
              obj.durationMinutes > 0
                ? Math.round(obj.durationMinutes)
                : undefined;
            const parsedCustomRange = parseCustomTimeRange(
              shiftType,
              typeof obj.customStartTime === "string" ? obj.customStartTime : null,
              typeof obj.customEndTime === "string" ? obj.customEndTime : null
            );

            return {
              id,
              personName,
              phone,
              role,
              note,
              avatar,
              ...(rawDur ? { durationMinutes: rawDur } : {}),
              ...(parsedCustomRange
                ? {
                    customStartTime: parsedCustomRange.startTime,
                    customEndTime: parsedCustomRange.endTime,
                  }
                : {}),
            } as SlotItemStored;
          })
          .filter((x): x is SlotItemStored => x !== null);

        // Chỉ giữ durationMinutes tùy chỉnh nếu tất cả slot đều có và tổng <= 720 phút
        const allHaveDur =
          cleaned.length > 0 &&
          cleaned.every(
            (s) => typeof s.durationMinutes === "number" && s.durationMinutes > 0
          );
        const sumDur = allHaveDur
          ? cleaned.reduce((acc, s) => acc + (s.durationMinutes || 0), 0)
          : 0;
        if (!allHaveDur || sumDur <= 0 || sumDur > SHIFT_TOTAL_MINUTES) {
          cleaned.forEach((s) => {
            delete s.durationMinutes;
          });
        }
        return cleaned;
      };

      const entry = ensureMaterializedDayEntry(doc, date);
      entry.daySlots = sanitizeSlots(body.daySlots, "day");
      entry.nightSlots = sanitizeSlots(body.nightSlots, "night");

      // Lưu các nhân sự mới (nếu người dùng tick "Lưu vào danh bạ nhân sự")
      const newStaffInput = Array.isArray(body.newStaff) ? body.newStaff : [];
      for (const item of newStaffInput) {
        const obj = (item ?? {}) as Record<string, unknown>;
        const personName = String(obj.personName ?? "").trim();
        if (!personName) continue;
        const phone = String(obj.phone ?? "").trim();
        const role = String(obj.role ?? "").trim();

        if (!doc.staff.includes(personName)) {
          doc.staff.push(personName);
          if (doc.savedSchedule && Array.isArray(doc.savedSchedule.staff)) {
            if (!doc.savedSchedule.staff.includes(personName)) {
              doc.savedSchedule.staff.push(personName);
            }
          }
        }
        if (phone || role) {
          doc.staffMeta = doc.staffMeta ?? {};
          doc.staffMeta[personName] = {
            ...(doc.staffMeta[personName] ?? {}),
            ...(phone ? { phone } : {}),
            ...(role ? { role } : {}),
          };
        }
      }

      syncLegacyAssignmentsArray(entry);
      await saveScheduleDataDoc(doc, auth.admin.username);

      return NextResponse.json({
        success: true,
        date,
        day: buildComputedShiftFromDoc(doc, date, "day"),
        night: buildComputedShiftFromDoc(doc, date, "night"),
        message: `Đã lưu lịch trực ngày ${formatDateDDMMYYYY(date)} thành công.`,
      });
    }

    if (action === "copy_from_date") {
      const sourceDate = String(body.sourceDate || "");
      const targetDate = String(body.targetDate || "");
      const shiftType = body.shiftType as ShiftType | undefined;

      if (!isValidDateString(sourceDate) || !isValidDateString(targetDate)) {
        return NextResponse.json(
          { error: "Ngày nguồn hoặc ngày đích không hợp lệ." },
          { status: 400 }
        );
      }

      const types: ShiftType[] =
        shiftType === "day" || shiftType === "night"
          ? [shiftType]
          : ["day", "night"];

      const targetEntry = ensureMaterializedDayEntry(doc, targetDate);
      let copiedCount = 0;

      for (const st of types) {
        const sourceSlots = extractSlotsForDate(doc, sourceDate, st);
        if (sourceSlots.length === 0) continue;

        const cloned = sourceSlots.map((s) => ({
          id: crypto.randomUUID(),
          personName: s.personName,
          phone: s.phone || "",
          role: s.role || "Trực ca",
          note: s.note || "",
        }));

        if (st === "day") {
          targetEntry.daySlots = cloned;
        } else {
          targetEntry.nightSlots = cloned;
        }
        copiedCount += cloned.length;
      }

      if (copiedCount === 0) {
        return NextResponse.json(
          {
            error: `Ngày ${sourceDate} chưa có dữ liệu phân công để sao chép.`,
          },
          { status: 400 }
        );
      }

      syncLegacyAssignmentsArray(targetEntry);
      await saveScheduleDataDoc(doc, auth.admin.username);

      return NextResponse.json({
        success: true,
        message: `Đã sao chép ${copiedCount} lượt trực từ ngày ${sourceDate}.`,
        date: targetDate,
        day: buildComputedShiftFromDoc(doc, targetDate, "day"),
        night: buildComputedShiftFromDoc(doc, targetDate, "night"),
      });
    }

    if (action === "clear_shift") {
      const date = String(body.date || "");
      const shiftType = body.shiftType as ShiftType;
      if (
        !isValidDateString(date) ||
        (shiftType !== "day" && shiftType !== "night")
      ) {
        return NextResponse.json(
          { error: "Tham số ngày hoặc ca trực không hợp lệ." },
          { status: 400 }
        );
      }

      const entry = ensureMaterializedDayEntry(doc, date);
      if (shiftType === "day") {
        entry.daySlots = [];
      } else {
        entry.nightSlots = [];
      }
      syncLegacyAssignmentsArray(entry);
      await saveScheduleDataDoc(doc, auth.admin.username);

      return NextResponse.json({
        success: true,
        shift: buildComputedShiftFromDoc(doc, date, shiftType),
      });
    }

    if (action === "clear_week") {
      const startDateInput = String(body.startDate || "").trim();
      const dateInput = String(body.date || "").trim();
      let startDate = "";

      if (startDateInput) {
        if (!isValidDateString(startDateInput)) {
          return NextResponse.json(
            { error: "Định dạng startDate không hợp lệ (YYYY-MM-DD)." },
            { status: 400 }
          );
        }
        startDate = startDateInput;
      } else if (dateInput) {
        if (!isValidDateString(dateInput)) {
          return NextResponse.json(
            { error: "Định dạng date không hợp lệ (YYYY-MM-DD)." },
            { status: 400 }
          );
        }
        startDate = getMondayOfWeek(dateInput);
      } else {
        return NextResponse.json(
          { error: "Thiếu ngày bắt đầu tuần cần xóa (startDate)." },
          { status: 400 }
        );
      }

      const days = Math.min(Math.max(Number(body.days) || 7, 1), 31);
      const shiftType = body.shiftType as ShiftType | "both" | undefined;
      const targetDates: string[] = [];
      for (let i = 0; i < days; i++) {
        targetDates.push(addDaysToDateString(startDate, i));
      }
      const targetDateSet = new Set(targetDates);
      const endDate = targetDates[targetDates.length - 1];

      if (shiftType === "day" || shiftType === "night") {
        for (const d of targetDates) {
          const entry = ensureMaterializedDayEntry(doc, d);
          if (shiftType === "day") {
            entry.daySlots = [];
          } else {
            entry.nightSlots = [];
          }
          syncLegacyAssignmentsArray(entry);
        }
      } else {
        if (doc.savedSchedule && Array.isArray(doc.savedSchedule.days)) {
          doc.savedSchedule.days = doc.savedSchedule.days.filter(
            (entry) => !targetDateSet.has(entry.date)
          );
        }
        if (Array.isArray(doc.specialDays)) {
          doc.specialDays = doc.specialDays.filter(
            (entry) => !targetDateSet.has(entry.date)
          );
        }
      }

      await saveScheduleDataDoc(doc, auth.admin.username);

      const shiftLabel =
        shiftType === "day"
          ? "Ca Sáng"
          : shiftType === "night"
            ? "Ca Đêm"
            : "cả Ca Sáng & Ca Đêm";

      return NextResponse.json({
        success: true,
        startDate,
        endDate,
        clearedDates: targetDates,
        message: `Đã xóa lịch ${shiftLabel} tuần ${formatDateDDMMYYYY(
          startDate
        )} – ${formatDateDDMMYYYY(endDate)} (${days} ngày).`,
      });
    }

    if (action === "fill_standard") {
      const date = String(body.date || "");
      const shiftType = body.shiftType as ShiftType;
      if (
        !isValidDateString(date) ||
        (shiftType !== "day" && shiftType !== "night")
      ) {
        return NextResponse.json(
          { error: "Tham số ngày hoặc ca trực không hợp lệ." },
          { status: 400 }
        );
      }

      const activeNames = (doc.staff ?? []).filter(
        (name) => name.trim().length > 0 && !isStaffAbsentInDoc(doc, name)
      );

      if (activeNames.length === 0) {
        return NextResponse.json(
          {
            error:
              "Không có nhân sự nào ở trạng thái Trực ca trong lich_truc_db.",
          },
          { status: 400 }
        );
      }

      const staffMeta = doc.staffMeta ?? {};
      const entry = ensureMaterializedDayEntry(doc, date);
      const created = activeNames.map((name) => ({
        id: crypto.randomUUID(),
        personName: name,
        phone: staffMeta[name]?.phone || "",
        role: "Trực ca",
        note: "",
        avatar: staffMeta[name]?.avatar || "",
      }));

      if (shiftType === "day") {
        entry.daySlots = created;
      } else {
        entry.nightSlots = created;
      }

      syncLegacyAssignmentsArray(entry);
      await saveScheduleDataDoc(doc, auth.admin.username);

      return NextResponse.json({
        success: true,
        shift: buildComputedShiftFromDoc(doc, date, shiftType),
      });
    }

    return NextResponse.json(
      { error: "Hành động không được hỗ trợ." },
      { status: 400 }
    );
  } catch (error) {
    console.error("POST /api/schedules/actions error:", error);
    return NextResponse.json(
      { error: "Lỗi xử lý thao tác nhanh trên lịch trực." },
      { status: 500 }
    );
  }
}
