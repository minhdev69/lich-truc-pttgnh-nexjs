import { NextResponse } from "next/server";
import { requireAdminOrBot } from "@/lib/auth";
import {
  getScheduleDataDoc,
  saveScheduleDataDoc,
} from "@/lib/app-config-store";
import { isValidDateString } from "@/lib/shift-calculator";
import {
  rotateWeekFromSunday,
  type RotateWeekOptions,
} from "@/lib/week-rotator";
import { generatePatrolScheduleDocx } from "@/lib/docx-generator";

export const dynamic = "force-dynamic";

function parseBooleanFlag(
  value: unknown,
  defaultValue: boolean
): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "true" || v === "1" || v === "yes") return true;
    if (v === "false" || v === "0" || v === "no") return false;
  }
  return defaultValue;
}

async function handleRotateRequest(
  request: Request,
  rawOptions: Record<string, unknown>
) {
  const auth = await requireAdminOrBot(request);
  if (auth.error) return auth.error;

  try {
    const startDate =
      typeof rawOptions.startDate === "string" && rawOptions.startDate.trim()
        ? rawOptions.startDate.trim()
        : undefined;
    const sundayDate =
      typeof rawOptions.sundayDate === "string" && rawOptions.sundayDate.trim()
        ? rawOptions.sundayDate.trim()
        : undefined;

    if (startDate && !isValidDateString(startDate)) {
      return NextResponse.json(
        { error: "Định dạng startDate không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }
    if (sundayDate && !isValidDateString(sundayDate)) {
      return NextResponse.json(
        { error: "Định dạng sundayDate không hợp lệ (YYYY-MM-DD)." },
        { status: 400 }
      );
    }

    const mode =
      rawOptions.mode === "current_week" ? "current_week" : "next_week";
    const days = rawOptions.days ? Number(rawOptions.days) : 7;
    const overwrite = parseBooleanFlag(rawOptions.overwrite, true);
    const dryRun = parseBooleanFlag(rawOptions.dryRun, false);
    const excludeAbsent = parseBooleanFlag(rawOptions.excludeAbsent, true);
    const includeAllActiveStaff = parseBooleanFlag(
      rawOptions.includeAllActiveStaff,
      true
    );
    const fallbackToStaff = parseBooleanFlag(rawOptions.fallbackToStaff, true);
    const format =
      typeof rawOptions.format === "string" &&
      rawOptions.format.trim().toLowerCase() === "docx"
        ? "docx"
        : "json";
    const baseOrder = Array.isArray(rawOptions.baseOrder)
      ? rawOptions.baseOrder.map((x) => String(x))
      : undefined;

    const options: RotateWeekOptions = {
      startDate,
      mode,
      sundayDate,
      days,
      overwrite,
      dryRun,
      excludeAbsent,
      includeAllActiveStaff,
      fallbackToStaff,
      baseOrder,
    };

    const doc = await getScheduleDataDoc();
    const outcome = rotateWeekFromSunday(doc, options);

    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error },
        { status: outcome.status }
      );
    }

    if (!dryRun && outcome.result.updatedDates.length > 0) {
      await saveScheduleDataDoc(outcome.mutatedDoc, auth.actor);
    }

    if (format === "docx") {
      const buffer = generatePatrolScheduleDocx({
        startDate: outcome.result.startDate,
        endDate: outcome.result.endDate,
        days: outcome.result.items.map((it) => ({
          date: it.date,
          day: it.day,
          night: it.night,
        })),
      });
      const filename = `lich_tuan_tra_${outcome.result.startDate}_den_${outcome.result.endDate}.docx`;
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const origin = new URL(request.url).origin;
    const docxDownloadPath = `/api/schedules/export-docx?startDate=${outcome.result.startDate}&days=${outcome.result.days}`;

    return NextResponse.json({
      success: true,
      triggeredBy: auth.actor,
      via: auth.via,
      message: dryRun
        ? `Xem trước lịch xoay vòng ${outcome.result.startDate} → ${outcome.result.endDate} từ Chủ nhật ${outcome.result.sundayDate}.`
        : `Đã tự động xoay vòng ${outcome.result.updatedDates.length}/${outcome.result.days} ngày (${outcome.result.startDate} → ${outcome.result.endDate}) dựa trên lịch Chủ nhật ${outcome.result.sundayDate}.`,
      docxDownloadPath,
      docxDownloadUrl: `${origin}${docxDownloadPath}`,
      ...outcome.result,
    });
  } catch (error) {
    console.error("rotate-week API error:", error);
    return NextResponse.json(
      { error: "Lỗi khi thực hiện tự xoay vòng lịch trực tuần." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/schedules/rotate-week
 * Gọi bởi Admin UI hoặc Bot cuối tuần (với header `Authorization: Bearer <BOT_API_KEY>` hoặc `x-api-key`).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return handleRotateRequest(request, body);
}

/**
 * GET /api/schedules/rotate-week
 * Hỗ trợ các dịch vụ Cron / Bot chỉ gọi HTTP GET (vd: Vercel Cron, GitHub Actions, UptimeRobot).
 * Tham số query: ?startDate=YYYY-MM-DD&sundayDate=YYYY-MM-DD&days=7&overwrite=true&dryRun=false&format=json|docx&apiKey=...
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const options: Record<string, unknown> = {
    startDate: searchParams.get("startDate") ?? undefined,
    sundayDate: searchParams.get("sundayDate") ?? undefined,
    mode: searchParams.get("mode") ?? undefined,
    days: searchParams.get("days") ?? undefined,
    overwrite: searchParams.get("overwrite") ?? undefined,
    dryRun: searchParams.get("dryRun") ?? undefined,
    excludeAbsent: searchParams.get("excludeAbsent") ?? undefined,
    includeAllActiveStaff:
      searchParams.get("includeAllActiveStaff") ?? undefined,
    fallbackToStaff: searchParams.get("fallbackToStaff") ?? undefined,
    format: searchParams.get("format") ?? undefined,
  };
  return handleRotateRequest(request, options);
}
