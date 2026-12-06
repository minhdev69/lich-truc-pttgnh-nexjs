import { NextResponse } from "next/server";
import {
  addDaysToDateString,
  getVietnamDateString,
  isSlotCurrentlyActive,
  isValidDateString,
} from "@/lib/shift-calculator";
import {
  buildComputedShiftFromDoc,
  getAvailableScheduleDates,
  getScheduleDataDoc,
} from "@/lib/app-config-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const doc = await getScheduleDataDoc();
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate");
    const daysParam = searchParams.get("days");

    // Chế độ xem nhiều ngày (tuần)
    if (startDate) {
      if (!isValidDateString(startDate)) {
        return NextResponse.json(
          { error: "Định dạng startDate không hợp lệ (YYYY-MM-DD)." },
          { status: 400 }
        );
      }
      const days = Math.min(Math.max(Number(daysParam) || 7, 1), 31);
      const dates: string[] = [];
      for (let i = 0; i < days; i++) {
        dates.push(addDaysToDateString(startDate, i));
      }

      const items = dates.map((date) => ({
        date,
        day: buildComputedShiftFromDoc(doc, date, "day"),
        night: buildComputedShiftFromDoc(doc, date, "night"),
      }));

      return NextResponse.json({
        startDate,
        days,
        items,
        savedStartDate: doc.savedSchedule?.startDate || doc.startDate || null,
        availableDates: getAvailableScheduleDates(doc),
      });
    }

    // Chế độ xem 1 ngày cụ thể (mặc định hôm nay theo giờ VN)
    const todayVN = getVietnamDateString();
    const dateParam = searchParams.get("date") || todayVN;
    if (!isValidDateString(dateParam)) {
      return NextResponse.json(
        { error: "Định dạng ngày không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const day = buildComputedShiftFromDoc(doc, dateParam, "day");
    const night = buildComputedShiftFromDoc(doc, dateParam, "night");

    // Xác định ai đang trực vào thời điểm hiện tại
    const now = new Date();
    const yesterdayVN = addDaysToDateString(todayVN, -1);
    const todayDay =
      dateParam === todayVN
        ? day
        : buildComputedShiftFromDoc(doc, todayVN, "day");
    const todayNight =
      dateParam === todayVN
        ? night
        : buildComputedShiftFromDoc(doc, todayVN, "night");
    const yesterdayNight = buildComputedShiftFromDoc(doc, yesterdayVN, "night");

    let activeNow: {
      date: string;
      shiftType: "day" | "night";
      shiftLabel: string;
      slot: (typeof todayDay.slots)[number];
    } | null = null;

    const candidates = [
      { summary: yesterdayNight, date: yesterdayVN },
      { summary: todayDay, date: todayVN },
      { summary: todayNight, date: todayVN },
    ];

    for (const c of candidates) {
      const found = c.summary.slots.find((slot) =>
        isSlotCurrentlyActive(c.date, slot, now)
      );
      if (found) {
        activeNow = {
          date: c.date,
          shiftType: c.summary.shiftType,
          shiftLabel: c.summary.label,
          slot: found,
        };
        break;
      }
    }

    return NextResponse.json({
      date: dateParam,
      day,
      night,
      todayVN,
      activeNow,
      savedStartDate: doc.savedSchedule?.startDate || doc.startDate || null,
      availableDates: getAvailableScheduleDates(doc),
    });
  } catch (error) {
    console.error("GET /api/schedules error:", error);
    return NextResponse.json(
      { error: "Không thể tải lịch trực từ lich_truc_db." },
      { status: 500 }
    );
  }
}
