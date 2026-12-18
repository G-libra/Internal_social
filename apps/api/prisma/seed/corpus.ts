/** Vietnamese sample content used only by the development seed. */

export interface DepartmentSeed {
  code: string;
  name: string;
  description: string;
  parentCode: string | null;
}

// 10 departments; BGD is the root, OPS has one child to exercise the tree.
export const DEPARTMENTS: DepartmentSeed[] = [
  { code: 'BGD', name: 'Ban Giám đốc', description: 'Định hướng chiến lược và điều hành chung của công ty.', parentCode: null },
  { code: 'NS', name: 'Phòng Nhân sự', description: 'Tuyển dụng, đào tạo, chế độ phúc lợi và văn hóa doanh nghiệp.', parentCode: 'BGD' },
  { code: 'CNTT', name: 'Phòng CNTT', description: 'Hạ tầng, phần mềm và an toàn thông tin.', parentCode: 'BGD' },
  { code: 'KT', name: 'Phòng Kế toán', description: 'Kế toán, tài chính và ngân sách.', parentCode: 'BGD' },
  { code: 'KD', name: 'Phòng Kinh doanh', description: 'Phát triển khách hàng và doanh thu.', parentCode: 'BGD' },
  { code: 'MKT', name: 'Phòng Marketing', description: 'Thương hiệu, truyền thông và sự kiện.', parentCode: 'BGD' },
  { code: 'PC', name: 'Phòng Pháp chế', description: 'Tư vấn pháp lý và tuân thủ.', parentCode: 'BGD' },
  { code: 'HC', name: 'Phòng Hành chính', description: 'Hành chính, văn phòng và mua sắm.', parentCode: 'BGD' },
  { code: 'VH', name: 'Phòng Vận hành', description: 'Vận hành dịch vụ và quy trình.', parentCode: 'BGD' },
  { code: 'CSKH', name: 'Bộ phận Chăm sóc khách hàng', description: 'Hỗ trợ và chăm sóc khách hàng.', parentCode: 'VH' },
];

export const POSITIONS = [
  'Chuyên viên', 'Chuyên viên cao cấp', 'Kỹ sư phần mềm', 'Kế toán viên', 'Nhân viên kinh doanh',
  'Chuyên viên marketing', 'Chuyên viên tuyển dụng', 'Trợ lý', 'Phó phòng', 'Quản trị hệ thống',
];

export const LOCATIONS = ['Hà Nội', 'Hải Phòng', 'Đà Nẵng', 'TP. Hồ Chí Minh', 'Cần Thơ'];

export const SKILLS = [
  'Giao tiếp', 'Làm việc nhóm', 'Quản lý dự án', 'Excel', 'TypeScript', 'SQL', 'Thiết kế',
  'Đàm phán', 'Phân tích dữ liệu', 'Viết nội dung', 'Tiếng Anh', 'Lãnh đạo',
];

export const INTERESTS = ['Chạy bộ', 'Đọc sách', 'Nhiếp ảnh', 'Du lịch', 'Bóng đá', 'Cờ vua', 'Nấu ăn', 'Âm nhạc'];

export interface GroupSeed {
  name: string;
  slug: string;
  description: string;
  privacy: 'PUBLIC' | 'PRIVATE';
}

export const GROUPS: GroupSeed[] = [
  { name: 'Công nghệ', slug: 'cong-nghe', description: 'Trao đổi công nghệ, công cụ và xu hướng mới.', privacy: 'PUBLIC' },
  { name: 'Thể thao', slug: 'the-thao', description: 'Cùng rèn luyện sức khỏe và tham gia giải đấu nội bộ.', privacy: 'PUBLIC' },
  { name: 'Văn hóa doanh nghiệp', slug: 'van-hoa-doanh-nghiep', description: 'Lan tỏa giá trị và câu chuyện văn hóa của công ty.', privacy: 'PUBLIC' },
  { name: 'Chia sẻ kiến thức', slug: 'chia-se-kien-thuc', description: 'Nơi mọi người chia sẻ bài học và kinh nghiệm làm việc.', privacy: 'PUBLIC' },
  { name: 'Câu lạc bộ sách', slug: 'cau-lac-bo-sach', description: 'Mỗi tháng một cuốn sách, cùng đọc và thảo luận.', privacy: 'PUBLIC' },
  { name: 'Bóng đá', slug: 'bong-da', description: 'Giao hữu và giải bóng đá hằng quý.', privacy: 'PUBLIC' },
  { name: 'Chạy bộ', slug: 'chay-bo', description: 'Cùng chạy buổi sáng và đăng ký giải chạy.', privacy: 'PUBLIC' },
  { name: 'Du lịch và team building', slug: 'du-lich-team-building', description: 'Kế hoạch du lịch và hoạt động gắn kết.', privacy: 'PUBLIC' },
  { name: 'Nhiếp ảnh', slug: 'nhiep-anh', description: 'Chia sẻ ảnh và kỹ thuật chụp.', privacy: 'PUBLIC' },
  { name: 'Ẩm thực', slug: 'am-thuc', description: 'Công thức, quán ăn và các buổi nấu ăn chung.', privacy: 'PUBLIC' },
  { name: 'Âm nhạc', slug: 'am-nhac', description: 'Câu lạc bộ âm nhạc và đêm nhạc nội bộ.', privacy: 'PUBLIC' },
  { name: 'Dự án Alpha', slug: 'du-an-alpha', description: 'Trao đổi nội bộ của dự án Alpha.', privacy: 'PRIVATE' },
  { name: 'Dự án Beta', slug: 'du-an-beta', description: 'Trao đổi nội bộ của dự án Beta.', privacy: 'PRIVATE' },
  { name: 'Ban chấp hành Công đoàn', slug: 'ban-chap-hanh-cong-doan', description: 'Làm việc của Ban chấp hành Công đoàn.', privacy: 'PRIVATE' },
  { name: 'Tuyển dụng nội bộ', slug: 'tuyen-dung-noi-bo', description: 'Giới thiệu ứng viên và vị trí đang mở.', privacy: 'PUBLIC' },
  { name: 'Đào tạo và phát triển', slug: 'dao-tao-phat-trien', description: 'Khóa học, chứng chỉ và lộ trình phát triển.', privacy: 'PUBLIC' },
  { name: 'An toàn thông tin', slug: 'an-toan-thong-tin', description: 'Nhắc nhở và chia sẻ về bảo mật.', privacy: 'PUBLIC' },
  { name: 'Tin học văn phòng', slug: 'tin-hoc-van-phong', description: 'Mẹo Excel, Word và công cụ văn phòng.', privacy: 'PUBLIC' },
  { name: 'Mẹ và bé', slug: 'me-va-be', description: 'Chia sẻ kinh nghiệm nuôi dạy con.', privacy: 'PRIVATE' },
  { name: 'Cờ vua và game', slug: 'co-vua-va-game', description: 'Giải trí cuối tuần cùng đồng nghiệp.', privacy: 'PUBLIC' },
];

// displayName values are ASCII; the normalized `name` is derived in the seed.
export const HASHTAGS = [
  'CongNghe', 'VanHoaDoanhNghiep', 'DaoTao', 'Sport', 'ChiaSeKienThuc', 'TeamBuilding',
  'AnToanThongTin', 'TuyenDung', 'SucKhoe', 'SachHay', 'SuKien', 'ChaoNgayMoi',
];

export const POST_TITLES = [
  'Chia sẻ buổi đào tạo tuần này', 'Thông báo lịch nghỉ lễ', 'Cập nhật tiến độ dự án quý này',
  'Tổng kết giải bóng đá nội bộ', 'Mẹo làm việc hiệu quả hơn', 'Chào mừng thành viên mới',
  'Nhắc nhở về an toàn thông tin', 'Kết quả khảo sát hài lòng nhân viên',
];

export const POST_SENTENCES = [
  'Hôm nay team mình vừa hoàn thành đợt phát hành quan trọng, cảm ơn mọi người đã đồng hành.',
  'Mình vừa tham gia buổi đào tạo rất bổ ích, sẽ chia sẻ lại tài liệu cho cả nhóm.',
  'Mọi người nhớ cập nhật thông tin cá nhân trên hệ thống trước cuối tuần này nhé.',
  'Cuối tuần này có giải chạy nội bộ, bạn nào quan tâm hãy đăng ký trong nhóm Chạy bộ.',
  'Quy trình mới đã được ban hành, mời mọi người xem chi tiết trong mục Tài liệu.',
  'Chúc mừng phòng Kinh doanh đã hoàn thành vượt chỉ tiêu quý này.',
  'Ai có kinh nghiệm triển khai hệ thống báo cáo tự động, xin góp ý giúp mình với.',
  'Một ngày làm việc hiệu quả bắt đầu từ một buổi sáng đủ năng lượng.',
  'Cảm ơn các bạn đã tham gia buổi gặp mặt đầu tháng, rất vui khi được trao đổi cùng mọi người.',
  'Đừng quên bật xác thực hai lớp cho tài khoản công việc của bạn.',
  'Team vừa thử nghiệm một công cụ mới giúp giảm thời gian xử lý hồ sơ đáng kể.',
  'Mời cả nhà góp ý cho kế hoạch team building sắp tới.',
];

export const COMMENT_SENTENCES = [
  'Cảm ơn bạn đã chia sẻ, rất hữu ích.',
  'Mình đồng ý với ý kiến này.',
  'Chúc mừng cả team!',
  'Bạn có thể gửi thêm tài liệu được không?',
  'Hay quá, lần sau mình cũng muốn tham gia.',
  'Đã ghi nhận, mình sẽ cập nhật ngay.',
  'Ý tưởng rất hay, mình ủng hộ.',
  'Cho mình xin thêm thông tin chi tiết nhé.',
  'Tuyệt vời, cảm ơn mọi người.',
  'Mình sẽ phản hồi trong hôm nay.',
];

export const CHAT_LINES = [
  'Chào bạn, bạn rảnh chút không?',
  'Mình gửi bạn file báo cáo rồi nhé.',
  'Ok, cảm ơn bạn.',
  'Chiều nay họp lúc 3 giờ đúng không?',
  'Đúng rồi, phòng họp tầng 5.',
  'Mình sẽ có mặt đúng giờ.',
  'Bạn xem giúp mình phần số liệu quý này nhé.',
  'Xong rồi, mình đã cập nhật.',
];

export const REPORT_DETAILS = [
  'Nội dung có dấu hiệu quảng cáo không liên quan đến công việc.',
  'Ngôn từ không phù hợp với môi trường làm việc.',
  'Thông tin trong bài chưa chính xác so với thông báo chính thức.',
  'Bình luận mang tính công kích cá nhân.',
  'Bài đăng lặp lại nhiều lần.',
];

export const NEWS_ITEMS: { type: 'ANNOUNCEMENT' | 'NEWS' | 'POLICY' | 'INTERNAL_INFO'; title: string; summary: string }[] = [
  { type: 'ANNOUNCEMENT', title: 'Thông báo lịch nghỉ lễ Quốc khánh', summary: 'Lịch nghỉ và lịch trực dành cho các bộ phận.' },
  { type: 'POLICY', title: 'Ban hành quy chế sử dụng thiết bị cá nhân (BYOD)', summary: 'Quy định mới về sử dụng thiết bị cá nhân cho công việc.' },
  { type: 'NEWS', title: 'Công ty đạt chứng nhận ISO 27001', summary: 'Ghi nhận nỗ lực của toàn thể cán bộ nhân viên.' },
  { type: 'INTERNAL_INFO', title: 'Cập nhật chính sách bảo hiểm sức khỏe', summary: 'Quyền lợi bảo hiểm áp dụng từ quý tới.' },
  { type: 'NEWS', title: 'Khai trương văn phòng mới tại Đà Nẵng', summary: 'Văn phòng mới đi vào hoạt động từ tháng sau.' },
  { type: 'ANNOUNCEMENT', title: 'Kế hoạch đào tạo quý IV', summary: 'Danh sách khóa học và cách đăng ký.' },
  { type: 'POLICY', title: 'Quy trình đề xuất mua sắm văn phòng phẩm', summary: 'Các bước đề xuất và phê duyệt mới.' },
  { type: 'NEWS', title: 'Kết quả hoạt động kinh doanh quý III', summary: 'Tổng hợp kết quả và định hướng quý tới.' },
  { type: 'INTERNAL_INFO', title: 'Hướng dẫn đăng ký làm việc từ xa', summary: 'Điều kiện và quy trình đăng ký.' },
  { type: 'ANNOUNCEMENT', title: 'Lịch bảo trì hệ thống cuối tuần', summary: 'Một số dịch vụ nội bộ sẽ tạm ngưng trong thời gian ngắn.' },
];

export const EVENT_TITLES = [
  'Họp mặt đầu tháng', 'Workshop An toàn thông tin', 'Giải bóng đá nội bộ', 'Đào tạo kỹ năng thuyết trình',
  'Ngày hội gia đình', 'Chạy bộ gây quỹ', 'Tổng kết quý', 'Hội thảo chuyển đổi số',
  'Buổi chia sẻ kiến thức công nghệ', 'Tiệc chào mừng nhân viên mới',
];

export const EVENT_LOCATIONS = ['Phòng họp tầng 5', 'Hội trường A', 'Sân vận động nội bộ', 'Phòng đào tạo', 'Công viên gần công ty'];

export type DocCategorySeed = 'REGULATION' | 'PROCEDURE' | 'FORM' | 'GUIDE' | 'TRAINING';

export const DOC_TITLES: Record<DocCategorySeed, string[]> = {
  REGULATION: ['Nội quy lao động', 'Quy chế tài chính', 'Quy chế bảo mật thông tin', 'Quy định về làm việc từ xa'],
  PROCEDURE: ['Quy trình tuyển dụng', 'Quy trình mua sắm', 'Quy trình thanh toán công tác phí', 'Quy trình xử lý sự cố CNTT'],
  FORM: ['Biểu mẫu xin nghỉ phép', 'Biểu mẫu đề xuất mua sắm', 'Biểu mẫu đánh giá nhân viên', 'Biểu mẫu thanh toán'],
  GUIDE: ['Hướng dẫn sử dụng hệ thống nội bộ', 'Hướng dẫn cài đặt VPN', 'Hướng dẫn đặt phòng họp', 'Hướng dẫn bảo mật tài khoản'],
  TRAINING: ['Tài liệu đào tạo nhân viên mới', 'Tài liệu đào tạo kỹ năng giao tiếp', 'Tài liệu đào tạo an toàn thông tin', 'Tài liệu đào tạo quản lý dự án'],
};
