import './globals.css';

export const metadata = {
  title: '植選 Plantology · AI 客服小知',
  description: 'AI 驅動的電商客服助理 — 商品推薦、FAQ、智慧轉接',
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
