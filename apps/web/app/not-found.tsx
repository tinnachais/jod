import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page">
      <h1>ไม่พบหน้านี้</h1>
      <p className="muted">ลานจอดนี้อาจถูกนำออก หรือยังไม่ได้เผยแพร่</p>
      <Link className="btn" href="/">ค้นหาที่จอด</Link>
    </main>
  );
}
