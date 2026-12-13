import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  computeDurationsAfterAddition,
  isValidDateString,
  type ShiftType,
} from "@/lib/shift-calculator";
import {
  buildComputedShiftFromDoc,
  ensureMaterializedDayEntry,
  getScheduleDataDoc,
  saveScheduleDataDoc,
  syncLegacyAssignmentsArray,
} from "@/lib/app-config-store";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await request.json().catch(() => ({}));
    const date = String(body.date || "").trim();
    const shiftType = body.shiftType as ShiftType;

    if (!isValidDateString(date)) {
      return NextResponse.json(
        { error: "Ngày trực không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }
    if (shiftType !== "day" && shiftType !== "night") {
      return NextResponse.json(
        { error: "Loại ca trực phải là 'day' (Ca Sáng) hoặc 'night' (Ca Đêm)." },
        { status: 400 }
      );
    }

    const itemsInput: Array<{
      personName?: string;
      phone?: string;
      role?: string;
      note?: string;
      saveToStaff?: boolean;
    }> = Array.isArray(body.items) ? body.items : [body];

    const validItems = itemsInput
      .map((item) => ({
        personName: String(item.personName || "").trim(),
        phone: String(item.phone || "").trim(),
        role: String(item.role || "").trim(),
        note: String(item.note || "").trim(),
        saveToStaff: Boolean(item.saveToStaff),
      }))
      .filter((item) => item.personName.length > 0);

    if (validItems.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên người được phân công trực." },
        { status: 400 }
      );
    }

    const doc = await getScheduleDataDoc();
    const entry = ensureMaterializedDayEntry(doc, date);
    const targetList =
      shiftType === "day" ? entry.daySlots! : entry.nightSlots!;

    // Tính kế hoạch chia giờ trước khi thêm: nếu ca đang diễn ra, giữ nguyên ca đã/đang trực
    const currentShiftSummary = buildComputedShiftFromDoc(doc, date, shiftType);
    const recalc = computeDurationsAfterAddition(
      date,
      shiftType,
      currentShiftSummary.slots,
      validItems.length,
      new Date()
    );

    for (const item of validItems) {
      targetList.push({
        id: crypto.randomUUID(),
        personName: item.personName,
        phone: item.phone,
        role: item.role || "Trực ca",
        note: item.note,
      });

      if (item.saveToStaff && !doc.staff.includes(item.personName)) {
        doc.staff.push(item.personName);
        if (doc.savedSchedule && Array.isArray(doc.savedSchedule.staff)) {
          if (!doc.savedSchedule.staff.includes(item.personName)) {
            doc.savedSchedule.staff.push(item.personName);
          }
        }
      }

      if (item.phone || item.role) {
        doc.staffMeta = doc.staffMeta ?? {};
        doc.staffMeta[item.personName] = {
          ...(doc.staffMeta[item.personName] ?? {}),
          ...(item.phone ? { phone: item.phone } : {}),
          ...(item.role ? { role: item.role } : {}),
        };
      }
    }

    if (recalc.durations) {
      targetList.forEach((slotItem, i) => {
        const dur = recalc.durations![i];
        if (typeof dur === "number" && dur > 0) {
          slotItem.durationMinutes = dur;
        } else {
          delete slotItem.durationMinutes;
        }
      });
    } else {
      targetList.forEach((slotItem) => {
        delete slotItem.durationMinutes;
      });
    }

    syncLegacyAssignmentsArray(entry);
    await saveScheduleDataDoc(doc, auth.admin.username);

    const summary = buildComputedShiftFromDoc(doc, date, shiftType);
    return NextResponse.json(
      {
        success: true,
        shift: summary,
        recalc,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/schedules/assignments error:", error);
    return NextResponse.json(
      { error: "Không thể thêm người trực vào lich_truc_db." },
      { status: 500 }
    );
  }
}
