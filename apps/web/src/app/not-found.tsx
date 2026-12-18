import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md space-y-3 pt-24 text-center">
      <p className="text-5xl font-bold text-primary">404</p>
      <p>Không tìm thấy trang bạn yêu cầu.</p>
      <Link href="/" className="text-primary underline">Về trang chủ</Link>
    </div>
  );
}
