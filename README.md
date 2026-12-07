# Starry Sea Notes

Ghi chú dán (sticky note) cho Windows, viết bằng React + Electron.

## Đóng gói file .exe

Cần Node.js 20+ trên Windows. Chạy `build-exe.bat` (hoặc `npm install` rồi `npm run exe`).

Kết quả: `release\Starry Sea Notes 1.3.1.exe` — một file duy nhất, mang sang máy khác chạy luôn,
không cần cài Node.js hay giải nén mã nguồn.

## Ghi chú cho người phát triển

- `npm run dev` — chạy bản web ở http://localhost:3000
- `npm run desktop` — chạy bản desktop từ mã nguồn
- Dữ liệu ghi chú nằm trong `%APPDATA%\Starry Sea Notes` (localStorage). Icon file .exe nằm ở `build/exe-icon.ico` (riêng biệt với icon khay/cửa sổ `public/icon.ico`).
  Bản cũ tên
  "Notes Stary Sea" sẽ được tự động chép sang ở lần chạy đầu.
- `launcher/` là trình khởi động Go tùy chọn (mở nhanh hơn bản portable). Cách build ghi ở đầu `launcher/main.go`.
