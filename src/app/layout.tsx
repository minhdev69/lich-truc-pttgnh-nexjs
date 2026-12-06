import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lịch Trực • Quản lý & Phân công ca trực 24/7",
  description:
    "Ứng dụng xếp lịch trực Ca Sáng (06:00-18:00) và Ca Đêm (18:00-06:00), tự động tính toán và cân bằng thời gian trực theo nhân sự. Hỗ trợ Web, Mobile & iOS PWA.",
  applicationName: "Lịch Trực",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Lịch Trực",
  },
  formatDetection: {
    telephone: true,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#1d4ed8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen antialiased selection:bg-blue-200 selection:text-blue-900">
        {children}
      </body>
    </html>
  );
}
