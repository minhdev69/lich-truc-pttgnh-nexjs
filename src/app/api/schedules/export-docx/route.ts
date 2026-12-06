import { NextResponse } from "next/server";
import {
  addDaysToDateString,
  getMondayOfWeek,
  getVietnamDateString,
  isValidDateString,
} from "@/lib/shift-calculator";
import {
  buildComputedShiftFromDoc,
  getScheduleDataDoc,
} from "@/lib/app-config-store";
import { generatePatrolScheduleDocx } from "@/lib/docx-generator";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const startDateParam = searchParams.get("startDate");
    const dateParam = searchParams.get("date");
    const daysParam = searchParams.get("days");

    let startDate: string;
    if (startDateParam) {
      if (!isValidDateString(startDateParam)) {
        return NextResponse.json(
          { error: "Định dạng startDate không hợp lệ (YYYY-MM-DD)." },
          { status: 400 }
        );
      }
      startDate = startDateParam;
    } else if (dateParam) {
      if (!isValidDateString(dateParam)) {
        return NextResponse.json(
          { error: "Định dạng date không hợp lệ (YYYY-MM-DD)." },
          { status: 400 }
        );
      }
      startDate = getMondayOfWeek(dateParam);
    } else {
      startDate = getMondayOfWeek(getVietnamDateString());
    }

    const numDays = Math.min(Math.max(Number(daysParam) || 7, 1), 31);
    const endDate = addDaysToDateString(startDate, numDays - 1);

    const doc = await getScheduleDataDoc();
    const days = Array.from({ length: numDays }, (_, idx) => {
      const date = addDaysToDateString(startDate, idx);
      return {
        date,
        day: buildComputedShiftFromDoc(doc, date, "day"),
        night: buildComputedShiftFromDoc(doc, date, "night"),
      };
    });

    const buffer = generatePatrolScheduleDocx({
      startDate,
      endDate,
      days,
      unitTop: searchParams.get("unitTop") || undefined,
      unitSub: searchParams.get("unitSub") || undefined,
      location: searchParams.get("location") || undefined,
      title: searchParams.get("title") || undefined,
    });

    const filename = `lich_tuan_tra_${startDate}_den_${endDate}.docx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/schedules/export-docx error:", error);
    return NextResponse.json(
      { error: "Không thể xuất file Word (.docx) lịch trực." },
      { status: 500 }
    );
  }
}
