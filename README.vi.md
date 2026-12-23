# Watch Movie Faster

[English](README.md) | **Tiếng Việt**

[![Ko-fi](https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/hoangminhduc)

Userscript (Tampermonkey) tự đổi tốc độ video: chạy chậm khi có thoại, chạy nhanh khi không có thoại. Điều khiển bằng bàn phím số.

## Video ví dụ
![Demo](docs/demo.gif)

Video minh họa được dựng lại theo cách script chạy (không phải quay màn hình). [Xem bản có tiếng (MP4)](docs/demo.mp4)

Cảnh phim: trích từ *Tears of Steel*, (CC) Blender Foundation | [mango.blender.org](https://mango.blender.org), giấy phép [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Đã đổi tốc độ, thêm nhãn và phụ đề.

## Tính năng
- Nhận diện thoại theo phụ đề rời hoặc bằng AI (Silero VAD), dự phòng bằng đo âm lượng.
- Chế độ học tiếng Anh: phụ đề tiếng Anh, kèm nghĩa tiếng Việt của từ khó, nhớ các từ đã biết.
- Tự chọn phụ đề (tiếng Việt, không có thì tiếng Anh), bật phụ đề gốc của trình duyệt và sync phụ đề.
- Thống kê thời gian tiết kiệm.

Phần tự bấm menu phụ đề chỉ chạy trên trang có cấu trúc menu mà script được viết cho. Các phần khác chạy trên mọi trang có thẻ `<video>` (trừ khi trang chặn đọc âm thanh).

## Cài đặt
1. Cài tiện ích Tampermonkey.
2. Mở [link cài đặt](https://raw.githubusercontent.com/ducco1230/watch-movie-faster/main/video-speed-buttons.user.js) rồi bấm Install (hoặc tạo script mới và dán nội dung file vào).
3. Tải lại trang xem phim.

## Phím tắt (bàn phím số)
| Phím | Chức năng |
|---|---|
| `5` | Hiện danh sách phím |
| `+` / `-` | Tốc độ khi có thoại |
| `Shift` + `+` / `-` | Tốc độ khi không thoại |
| `*` | Bật/tắt tự nhận diện thoại |
| `0` | Đổi cách nhận diện (phụ đề gộp / 1 phụ đề / AI) |
| `7` / `8` | Về tốc độ thoại muộn / sớm hơn |
| `.` | Bật/tắt toàn bộ script |
| `2` | Bật/tắt chế độ học tiếng Anh |
| `3` | Đổi mức lọc từ khó |
| `6` | Đánh dấu từ đã biết |
| `1` / `4` | Lớp phụ đề riêng / đổi ngôn ngữ của lớp đó |
| `9` | Xem câu phụ đề script đang đọc |
| `Enter` / `Shift` + `Enter` | Xem / xóa thống kê |
| `/` | Debug |
| `Shift` + `*` | Đổi ngôn ngữ (Việt / English) |

Các tùy chọn khác nằm ở phần `Cài đặt` đầu file.

## Kết nối mạng
- Thư viện AI tải từ cdn.jsdelivr.net.
- Danh sách từ phổ biến lấy từ [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords).
- Dịch từ dùng bộ dịch có sẵn của Chrome. Nếu không dùng được, từng từ khó được gửi tới Google Dịch.

## Ủng hộ ☕
Script chia sẻ hoàn toàn miễn phí. Nếu thấy hữu ích và muốn mời mình ly cà phê thì tùy tâm, không donate vẫn dùng đầy đủ.

- Ko-fi: https://ko-fi.com/hoangminhduc
