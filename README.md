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

**Khi lên bản v56:**

- Làm đúng thứ tự: đặt `ADMIN_USER_IDS` (xem mục dưới) → dán `Code.gs` mới và triển khai phiên bản mới → đăng web mới. Chưa đặt `ADMIN_USER_IDS` thì **không ai** thấy tab Quản trị.
- Số điện thoại, Gmail quản trị viên không còn ghi trong `js/config.js`, vì ai mở web cũng xem được file này.
- Biên lai chỉ nhận ảnh. Biên lai PDF thì mở ra, chụp màn hình rồi gửi ảnh đó.
- Nếu bạn lên thẳng từ bản v54 trở về trước và lưu dữ liệu bằng Google Sheets (không dùng Supabase): mọi người phải **đăng nhập lại một lần**, vì bản mới tự tạo khóa bảo mật riêng `SESSION_SECRET` trong Script Properties. Đừng xóa hay gửi giá trị này cho ai.
- Trang tính `Rooms` có thể có thêm cột từ cột I trở đi khi phòng có nhiều dữ liệu. Đừng sửa hay xóa các cột đó.
- Ảnh biên lai được xóa sau khi khoản đó được duyệt, kể cả các khoản đã duyệt từ trước. Cần giữ ảnh nào thì tải về trước khi cập nhật.
- Email nhắc tới người **chưa có tài khoản trong phòng** bị giới hạn 10 thư mỗi ngày cho một phòng. Người đã đăng ký và vào phòng thì không bị giới hạn này.
- Trợ lý AI không trả lời: xem lý do trong Apps Script → **Executions**.

---

## Quản trị viên và xóa tài khoản người dùng

Ai là quản trị viên do thuộc tính `ADMIN_USER_IDS` trong Apps Script quyết định. Người có mã trong đó thấy tab Quản trị trên mọi máy sau khi đăng nhập, người khác thì không.

1. **Làm một lần:** lấy mã tài khoản của bạn. Dùng Google Sheets thì mở trang tính `Users`, tìm dòng có số điện thoại của bạn, mã nằm ở **cột đầu tiên**. Dùng Supabase thì mở bảng `rm_users`, mã nằm ở cột `id`. Sau đó vào Apps Script → **Project Settings → Script Properties**, thêm `ADMIN_USER_IDS` với giá trị là mã đó rồi bấm Save. Muốn thêm người khác thì vào tab Quản trị, mục **Thêm quản trị viên**, để chép mã của họ; các mã ngăn cách bằng dấu phẩy.
2. Mở tab **Quản trị Admin** → **Xóa tài khoản người dùng** → nhập số điện thoại → **Xóa tài khoản**.
3. Kiểm tra tên, Gmail, phòng trong hộp hỏi lại rồi bấm **Có, xóa tài khoản**.

Không xóa được khi người đó đang là Chủ phòng của phòng có người khác, hoặc còn khoản chi chưa tất toán.
