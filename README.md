# RoomMate Hub — Hướng dẫn đăng web (Deploy)

Dự án đã được cấu hình sẵn kết nối Google Sheets & Gmail. Bạn chỉ cần đưa thư mục này lên host tĩnh có **HTTPS** là dùng được ngay (không cần build, không cần cài thêm gì).

---

## Cách đăng nhanh nhất (chọn 1 trong 3)

- **Netlify Drop (dễ nhất):** Vào https://app.netlify.com/drop → kéo thả cả thư mục `roommate-hub` vào.
- **GitHub Pages:** Đẩy thư mục lên repo GitHub → **Settings → Pages → Branch: `main` / `/root` → Save**.
- **Vercel:** Import repo GitHub hoặc chạy lệnh `vercel` trong thư mục dự án.

> **Lưu ý:** Không mở trực tiếp bằng file `file://` hoặc `localhost` nếu muốn người khác quét mã QR / mở link vào phòng từ điện thoại.

---

## Kiểm tra sau khi đăng

1. Mở link web **HTTPS** vừa tạo.
2. Đăng ký / đăng nhập → tạo phòng → bấm **Mời QR** (hệ thống tự lưu phòng lên Google Sheet).
3. Dùng điện thoại/trình duyệt khác quét mã QR hoặc mở link mời để vào cùng phòng.
4. Thử gửi **Feedback** hoặc **Email nhắc đóng tiền / OTP** để xác nhận hoạt động.

---

## Lưu ý cho chủ dự án (nếu cập nhật `Code.gs`)

Mỗi khi chỉnh sửa `google-apps-script/Code.gs`, dán đè lên Google Apps Script rồi chọn **Deploy → Manage deployments → Edit → Version: New version → Deploy** (quyền **Anyone / Bất kỳ ai**).

---

## Xóa tài khoản người dùng (tab Quản trị Admin)

1. **Làm một lần:** vào Apps Script → **Project Settings → Script Properties**, thêm `ADMIN_USER_IDS` với giá trị là mã tài khoản của bạn. Chưa biết mã thì cứ bấm xóa thử một số bất kỳ, web sẽ báo chưa có quyền và ghi sẵn mã để bạn chép. Nhiều quản trị viên thì ngăn cách bằng dấu phẩy.
2. Mở tab **Quản trị Admin** → **Xóa tài khoản người dùng** → nhập số điện thoại → **Xóa tài khoản**.
3. Kiểm tra tên, Gmail, phòng trong hộp hỏi lại rồi bấm **Có, xóa tài khoản**.

Không xóa được khi người đó đang là Chủ phòng của phòng có người khác, hoặc còn khoản chi chưa tất toán.
