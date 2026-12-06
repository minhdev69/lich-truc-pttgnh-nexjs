import zlib from "zlib";
import {
  formatClockVietnamese,
  formatDateDDMMYYYY,
  getVietnameseWeekdayLabel,
  type ComputedShiftSummary,
} from "@/lib/shift-calculator";

export interface DocxScheduleDayInput {
  date: string;
  day: ComputedShiftSummary;
  night: ComputedShiftSummary;
}

export interface DocxExportOptions {
  startDate: string;
  endDate: string;
  days: DocxScheduleDayInput[];
  unitTop?: string;
  unitSub?: string;
  location?: string;
  title?: string;
  noteText?: string;
  leftSigner?: string;
  rightSigner?: string;
}

const DEFAULT_UNIT_TOP = "TRẠI TẠM GIAM SỐ 1";
const DEFAULT_UNIT_SUB = "PTTG NGỌC HIỂN";
const DEFAULT_LOCATION = "Phan Ngọc Hiển";
const DEFAULT_TITLE = "LỊCH TUẦN TRA";
const DEFAULT_NOTE =
  "- Trực ban: Trong ngày kiểm tra thường xuyên, nhắc nhở CSNV tuần tra canh gác và thực hiện nghiêm điều lệnh CAND. Sau hết ca trực phải ký nhận bàn giao ca vào sổ trực. Nếu phát hiện đồng chí nào không ký nhận ca hoặc bỏ trực. Trực ban có trách nhiệm yêu cầu đồng chí đó viết bản kiểm điểm và tự nhận hình thức xử lí theo qui định của ngành.";
const DEFAULT_LEFT_SIGNER = "PHÊ DUYỆT CỦA BCH PHÂN TRẠI";
const DEFAULT_RIGHT_SIGNER = "NGƯỜI LẬP DANH SÁCH";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ============================================================================
// Pure Node.js ZIP builder (DEFLATE) để tạo file .docx chuẩn OOXML không phụ thuộc gói ngoài
// ============================================================================
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  // Timestamp cố định hợp lệ cho DOS time/date
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawBuf = Buffer.from(entry.content, "utf8");
    const compressedBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    // Local File Header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // general purpose bit flag (UTF-8)
    localHeader.writeUInt16LE(8, 8); // compression method: DEFLATE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressedBuf);

    // Central Directory Header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // flags (UTF-8)
    centralHeader.writeUInt16LE(8, 10); // method DEFLATE
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// ============================================================================
// OOXML Document Parts khớp mẫu lich_tuan_tra_2026-11-23_den_2026-11-29.docx
// ============================================================================

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>
        <w:color w:val="000000"/>
        <w:sz w:val="28"/>
        <w:szCs w:val="28"/>
        <w:lang w:val="vi-VN"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="table" w:styleId="TableGrid">
    <w:name w:val="Table Grid"/>
    <w:tblPr>
      <w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>
      </w:tblBorders>
    </w:tblPr>
  </w:style>
</w:styles>`;

const SETTINGS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:defaultTabStop w:val="720"/>
  <w:compat>
    <w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>
  </w:compat>
</w:settings>`;

function runXml(
  text: string,
  opts: {
    sizeHalfPt?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
  } = {}
): string {
  const sz = opts.sizeHalfPt ?? 28;
  const rPrParts = [
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>`,
    opts.bold ? "<w:b/><w:bCs/>" : "",
    opts.italic ? "<w:i/><w:iCs/>" : "",
    opts.underline ? `<w:u w:val="single"/>` : "",
    `<w:color w:val="000000"/>`,
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
  ].join("");

  return `<w:r><w:rPr>${rPrParts}</w:rPr><w:t xml:space="preserve">${escapeXml(
    text
  )}</w:t></w:r>`;
}

function paragraphXml(
  contentXml: string,
  opts: {
    align?: "left" | "center" | "right" | "both";
    before?: number;
    after?: number;
    line?: number;
    keepNext?: boolean;
    indLeft?: number;
    indRight?: number;
    bottomBorder?: boolean;
  } = {}
): string {
  const pPrParts: string[] = [];
  if (opts.keepNext) pPrParts.push("<w:keepNext/>");
  if (opts.bottomBorder) {
    pPrParts.push(
      `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr>`
    );
  }
  const before = opts.before ?? 0;
  const after = opts.after ?? 0;
  const line = opts.line ?? 240;
  pPrParts.push(
    `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`
  );
  if (opts.indLeft !== undefined || opts.indRight !== undefined) {
    const l = opts.indLeft ? ` w:left="${opts.indLeft}"` : "";
    const r = opts.indRight ? ` w:right="${opts.indRight}"` : "";
    pPrParts.push(`<w:ind${l}${r}/>`);
  }
  if (opts.align) {
    pPrParts.push(`<w:jc w:val="${opts.align}"/>`);
  }

  return `<w:p><w:pPr>${pPrParts.join("")}</w:pPr>${contentXml}</w:p>`;
}

const NO_BORDERS_XML = `<w:tblBorders>
  <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
</w:tblBorders>`;

const GRID_BORDERS_XML = `<w:tblBorders>
  <w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/>
  <w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>
  <w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>
  <w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>
  <w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/>
  <w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>
</w:tblBorders>`;

function buildHeaderTable(unitTop: string, unitSub: string): string {
  // Khớp chiều rộng bảng đầu trang mẫu (nhô nhẹ sang trái để quốc hiệu nằm gọn 1 dòng 14pt)
  const leftW = 4150;
  const rightW = 6050;
  const totalW = leftW + rightW;

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalW}" w:type="dxa"/>
      <w:tblInd w:w="-820" w:type="dxa"/>
      ${NO_BORDERS_XML}
      <w:tblCellMar>
        <w:top w:w="0" w:type="dxa"/>
        <w:left w:w="40" w:type="dxa"/>
        <w:bottom w:w="0" w:type="dxa"/>
        <w:right w:w="40" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="${leftW}"/>
      <w:gridCol w:w="${rightW}"/>
    </w:tblGrid>
    <w:tr>
      <w:tc>
        <w:tcPr><w:tcW w:w="${leftW}" w:type="dxa"/></w:tcPr>
        ${paragraphXml(runXml(unitTop, { sizeHalfPt: 27 }), { align: "center" })}
        ${paragraphXml(runXml(unitSub, { sizeHalfPt: 27, bold: true }), { align: "center" })}
        ${paragraphXml(runXml("", { sizeHalfPt: 4 }), {
          align: "center",
          indLeft: 1150,
          indRight: 1150,
          before: 0,
          after: 40,
          line: 80,
          bottomBorder: true,
        })}
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/></w:tcPr>
        ${paragraphXml(
          runXml("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", {
            sizeHalfPt: 27,
            bold: true,
          }),
          { align: "center" }
        )}
        ${paragraphXml(
          runXml("Độc lập - Tự do - Hạnh phúc", {
            sizeHalfPt: 27,
            bold: true,
            underline: true,
          }),
          { align: "center", after: 40 }
        )}
      </w:tc>
    </w:tr>
  </w:tbl>`;
}

function buildDayTable(dayInput: DocxScheduleDayInput): string {
  const colWidths = [672, 3443, 2332, 2331]; // tổng = 8778 dxa (vừa khít A4 margin 3.5cm / 2cm)
  const totalW = colWidths.reduce((a, b) => a + b, 0);
  const timeSpanW = colWidths[2] + colWidths[3];

  const headerRow = `<w:tr>
    <w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>
    <w:tc>
      <w:tcPr><w:tcW w:w="${colWidths[0]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
      ${paragraphXml(runXml("TT", { sizeHalfPt: 28, bold: true }), {
        align: "center",
        before: 40,
        after: 40,
      })}
    </w:tc>
    <w:tc>
      <w:tcPr><w:tcW w:w="${colWidths[1]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
      ${paragraphXml(runXml("Họ và tên", { sizeHalfPt: 28, bold: true }), {
        align: "center",
        before: 40,
        after: 40,
      })}
    </w:tc>
    <w:tc>
      <w:tcPr>
        <w:tcW w:w="${timeSpanW}" w:type="dxa"/>
        <w:gridSpan w:val="2"/>
        <w:vAlign w:val="center"/>
      </w:tcPr>
      ${paragraphXml(runXml("Thời gian", { sizeHalfPt: 28, bold: true }), {
        align: "center",
        before: 40,
        after: 40,
      })}
    </w:tc>
  </w:tr>`;

  const daySlots = dayInput.day.slots;
  const nightSlots = dayInput.night.slots;
  const rowCount = Math.max(daySlots.length, nightSlots.length);

  let bodyRows = "";
  if (rowCount === 0) {
    bodyRows = `<w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${totalW}" w:type="dxa"/>
          <w:gridSpan w:val="4"/>
          <w:vAlign w:val="center"/>
        </w:tcPr>
        ${paragraphXml(
          runXml("Chưa có phân công lịch trực cho ngày này", {
            sizeHalfPt: 26,
            italic: true,
          }),
          { align: "center", before: 60, after: 60 }
        )}
      </w:tc>
    </w:tr>`;
  } else {
    for (let i = 0; i < rowCount; i++) {
      const d = daySlots[i];
      const n = nightSlots[i];
      const nameText =
        d && n && d.personName !== n.personName
          ? `${d.personName} / ${n.personName}`
          : d?.personName || n?.personName || "";

      const dayTimeText = d
        ? `${formatClockVietnamese(d.startTime)} – ${formatClockVietnamese(d.endTime)}`
        : "";
      const nightTimeText = n
        ? `${formatClockVietnamese(n.startTime)} – ${formatClockVietnamese(n.endTime)}`
        : "";

      bodyRows += `<w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        <w:tc>
          <w:tcPr><w:tcW w:w="${colWidths[0]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
          ${paragraphXml(runXml(String(i + 1), { sizeHalfPt: 28 }), {
            align: "center",
            before: 30,
            after: 30,
          })}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="${colWidths[1]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
          ${paragraphXml(runXml(nameText, { sizeHalfPt: 28 }), {
            align: "left",
            before: 30,
            after: 30,
          })}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="${colWidths[2]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
          ${paragraphXml(runXml(dayTimeText, { sizeHalfPt: 28 }), {
            align: "center",
            before: 30,
            after: 30,
          })}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="${colWidths[3]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
          ${paragraphXml(runXml(nightTimeText, { sizeHalfPt: 28 }), {
            align: "center",
            before: 30,
            after: 30,
          })}
        </w:tc>
      </w:tr>`;
    }
  }

  return `<w:tbl>
    <w:tblPr>
      <w:tblStyle w:val="TableGrid"/>
      <w:tblW w:w="${totalW}" w:type="dxa"/>
      ${GRID_BORDERS_XML}
      <w:tblCellMar>
        <w:top w:w="20" w:type="dxa"/>
        <w:left w:w="100" w:type="dxa"/>
        <w:bottom w:w="20" w:type="dxa"/>
        <w:right w:w="100" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="${colWidths[0]}"/>
      <w:gridCol w:w="${colWidths[1]}"/>
      <w:gridCol w:w="${colWidths[2]}"/>
      <w:gridCol w:w="${colWidths[3]}"/>
    </w:tblGrid>
    ${headerRow}
    ${bodyRows}
  </w:tbl>`;
}

function buildSignatureTable(leftSigner: string, rightSigner: string): string {
  const leftW = 4500;
  const rightW = 4278;
  const totalW = leftW + rightW;

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalW}" w:type="dxa"/>
      ${NO_BORDERS_XML}
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="${leftW}"/>
      <w:gridCol w:w="${rightW}"/>
    </w:tblGrid>
    <w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr><w:tcW w:w="${leftW}" w:type="dxa"/></w:tcPr>
        ${paragraphXml(runXml(leftSigner, { sizeHalfPt: 24, bold: true }), {
          align: "center",
          before: 60,
          after: 0,
        })}
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/></w:tcPr>
        ${paragraphXml(runXml(rightSigner, { sizeHalfPt: 24, bold: true }), {
          align: "center",
          before: 60,
          after: 0,
        })}
      </w:tc>
    </w:tr>
  </w:tbl>`;
}

/**
 * Tạo file Word (.docx) Lịch Tuần Tra theo đúng mẫu tham khảo
 * `lich_tuan_tra_YYYY-MM-DD_den_YYYY-MM-DD.docx`.
 */
export function generatePatrolScheduleDocx(options: DocxExportOptions): Buffer {
  const unitTop = options.unitTop || DEFAULT_UNIT_TOP;
  const unitSub = options.unitSub || DEFAULT_UNIT_SUB;
  const location = options.location || DEFAULT_LOCATION;
  const title = options.title || DEFAULT_TITLE;
  const noteText = options.noteText || DEFAULT_NOTE;
  const leftSigner = options.leftSigner || DEFAULT_LEFT_SIGNER;
  const rightSigner = options.rightSigner || DEFAULT_RIGHT_SIGNER;

  const [startY, startM, startD] = options.startDate.split("-");
  const datePlaceLine = `${location}, ngày ${startD} tháng ${startM} năm ${startY}`;
  const rangeLine = `(Từ ngày ${formatDateDDMMYYYY(
    options.startDate
  )} đến ngày ${formatDateDDMMYYYY(options.endDate)})`;

  const bodyParts: string[] = [];

  // 1. Quốc hiệu & Tên đơn vị
  bodyParts.push(buildHeaderTable(unitTop, unitSub));

  // 2. Địa danh, ngày tháng năm
  bodyParts.push(
    paragraphXml(runXml(datePlaceLine, { sizeHalfPt: 24, italic: true }), {
      align: "right",
      before: 80,
      after: 80,
    })
  );

  // 3. Tiêu đề LỊCH TUẦN TRA & khoảng ngày
  bodyParts.push(
    paragraphXml(runXml(title, { sizeHalfPt: 28, bold: true }), {
      align: "center",
      before: 40,
      after: 20,
    })
  );
  bodyParts.push(
    paragraphXml(runXml(rangeLine, { sizeHalfPt: 24 }), {
      align: "center",
      before: 0,
      after: 120,
    })
  );

  // 4. Bảng lịch trực từng ngày
  options.days.forEach((dayItem, idx) => {
    const dayHeading = `${getVietnameseWeekdayLabel(
      dayItem.date
    )}, ngày ${formatDateDDMMYYYY(dayItem.date)}`;
    bodyParts.push(
      paragraphXml(runXml(dayHeading, { sizeHalfPt: 28, bold: true }), {
        align: "left",
        before: idx === 0 ? 40 : 180,
        after: 60,
        keepNext: true,
      })
    );
    bodyParts.push(buildDayTable(dayItem));
  });

  // 5. Lưu ý cuối văn bản
  bodyParts.push(
    paragraphXml(runXml("Lưu ý:", { sizeHalfPt: 28, bold: true }), {
      align: "left",
      before: 200,
      after: 40,
      keepNext: true,
    })
  );
  bodyParts.push(
    paragraphXml(runXml(noteText, { sizeHalfPt: 28, italic: true }), {
      align: "both",
      before: 0,
      after: 260,
      line: 260,
    })
  );

  // 6. Khối ký duyệt
  bodyParts.push(buildSignatureTable(leftSigner, rightSigner));

  // Cấu hình trang A4 chuẩn theo mẫu tham khảo
  const sectPr = `<w:sectPr>
    <w:pgSz w:w="11907" w:h="16840" w:code="9"/>
    <w:pgMar w:top="709" w:right="1134" w:bottom="1418" w:left="1985" w:header="720" w:footer="720" w:gutter="0"/>
  </w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join("\n")}
    ${sectPr}
  </w:body>
</w:document>`;

  return buildZipBuffer([
    { name: "[Content_Types].xml", content: CONTENT_TYPES_XML },
    { name: "_rels/.rels", content: ROOT_RELS_XML },
    { name: "word/_rels/document.xml.rels", content: DOCUMENT_RELS_XML },
    { name: "word/styles.xml", content: STYLES_XML },
    { name: "word/settings.xml", content: SETTINGS_XML },
    { name: "word/document.xml", content: documentXml },
  ]);
}
