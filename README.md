# Lịch Trực 24/7 (Next.js + MongoDB + PWA)

Ứng dụng quản lý, xếp lịch tuần tra trực ca dùng trực tiếp trên **Web, Mobile Android & iOS (PWA)**, hỗ trợ **chế độ xem bảng mặc định**, **xuất file Word (.docx) theo mẫu hành chính**, và **API tự động xoay vòng lịch tuần mới cho Bot chạy cuối tuần**.

## Tính năng chính

- **Chế độ xem kiểu bảng làm mặc định ở Lịch chính**:
  - Hiển thị trực quan cột `TT | Họ và tên | Ca Sáng (06h–18h) | Ca Đêm (18h–06h)` kèm nút chuyển đổi sang chế độ **Thẻ 2 ca**.
- **Quy tắc chia giờ 12h/ca (bước chẵn 30 phút, ca 6h–9h 1 tiếng)**:
  - **Ca Sáng**: `06:00 – 18:00` (12 tiếng)
  - **Ca Đêm**: `18:00 – 06:00 hôm sau` (12 tiếng)
  - **Chuẩn 9 người**: 3 ca đầu (`06h–07h`, `07h–08h`, `08h–09h` & `18h–19h`, `19h–20h`, `20h–21h`) = **1h00**, 6 ca sau = **1h30**.
  - **Vắng 1 người (8 người)**: cộng **+30 phút** cho các ca 1h → tất cả 8 ca đều tròn **1h30** (`06h00–07h30`, `07h30–09h00`, ..., `16h30–18h00`).
  - **Vắng thêm / thêm người**: tự động chia theo nấc tròn **30 phút** (không bao giờ lẻ phút): 7 người → 4 ca `1h30` + 3 ca `2h00`; 6 người → 6 ca `2h00`; 10 người → 6 ca `1h00` + 4 ca `1h30`; 12 người → 12 ca `1h00`.
- **Xuất file Word (`.docx`) chuẩn mẫu Lịch Tuần Tra**:
  - Endpoint: `GET /api/schedules/export-docx?startDate=YYYY-MM-DD&days=7`
  - Xuất đầy đủ Quốc hiệu, tên đơn vị (`TRẠI TẠM GIAM SỐ 1 / PTTG NGỌC HIỂN`), bảng 7 ngày, phần `Lưu ý:` và khối ký duyệt.
- **Tự xoay vòng lịch tuần mới dựa vào Chủ nhật tuần trước + API cho Bot cuối tuần**:
  - Chỉ cần lịch **Chủ nhật tuần trước** (`sundayDate = startDate - 1 ngày`), hệ thống tự động xoay vòng tiến 1 ca mỗi ngày cho cả 7 ngày tuần mới (Thứ 2 → Chủ nhật).
  - Admin có thể bấm trực tiếp nút **Tự xoay vòng tuần** trên giao diện (có hỗ trợ **Xem trước** trước khi lưu).
  - Bot / Cron cuối tuần có thể gọi tự động qua API với `BOT_API_KEY`.

## API cho Bot tự chạy mỗi cuối tuần

Cấu hình biến môi trường `BOT_API_KEY` (hoặc `CRON_SECRET`) trong `.env.local`.

### 1. Xoay vòng tuần kế tiếp và nhận kết quả JSON (kèm link tải `.docx` & văn bản tóm tắt)

```bash
curl -X POST "https://your-domain/api/schedules/rotate-week" \
  -H "Authorization: Bearer YOUR_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"overwrite": true, "format": "json"}'
```

> Khi không truyền `startDate`, API tự động lấy **Thứ 2 tuần kế tiếp** (theo giờ Việt Nam) làm tuần đích và lấy **Chủ nhật liền trước** làm gốc xoay vòng.

### 2. Xoay vòng tuần kế tiếp và tải ngay file `.docx` trong 1 lần gọi

```bash
curl -X POST "https://your-domain/api/schedules/rotate-week" \
  -H "Authorization: Bearer YOUR_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"overwrite": true, "format": "docx"}' \
  --output lich_tuan_tra_tuan_toi.docx
```

### 3. Gọi qua HTTP `GET` (dùng cho Vercel Cron / UptimeRobot / GitHub Actions)

```bash
curl "https://your-domain/api/schedules/rotate-week?overwrite=true&apiKey=YOUR_BOT_API_KEY"
```

Các tham số tùy chọn:
- `startDate` (`YYYY-MM-DD`): Ngày bắt đầu tuần mới (mặc định: Thứ 2 tuần kế tiếp).
- `sundayDate` (`YYYY-MM-DD`): Ngày Chủ nhật làm gốc xoay vòng (mặc định: `startDate - 1 ngày`).
- `days` (số nguyên `1..31`, mặc định `7`).
- `overwrite` (`true` | `false`, mặc định `true`). Đặt `false` nếu muốn bỏ qua ngày đã có lịch.
- `dryRun` (`true` | `false`, mặc định `false`): Chỉ xem trước, không ghi vào MongoDB.
- `excludeAbsent` (`true` | `false`, mặc định `false`): Loại trừ người trong danh sách `absent`.
- `format` (`json` | `docx`, mặc định `json`).

### 4. Xuất file `.docx` cho bất kỳ tuần nào

```bash
curl "https://your-domain/api/schedules/export-docx?startDate=2026-11-23&days=7" \
  --output lich_tuan_tra_2026-11-23_den_2026-11-29.docx
```

## Chạy ứng dụng

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.

## Build Production

```bash
npm run build
npm run start
```
