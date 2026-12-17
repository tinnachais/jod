import Explore from '@/components/Explore';

export default function Home() {
  return (
    <main style={{ display: 'contents' }}>
      <h1 className="sr-only">ค้นหาที่จอดรถ</h1>
      <Explore />
    </main>
  );
}
