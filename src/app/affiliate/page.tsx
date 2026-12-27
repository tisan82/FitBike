import type { Metadata } from "next";
import Link from "next/link";

const title = "제휴 쇼핑";
const description = "핏바이크에서 쿠팡 홈과 골드박스 제휴 링크를 통해 쇼핑할 수 있습니다.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/affiliate" },
  robots: { index: false, follow: true },
  openGraph: { title, description, url: "/affiliate" },
  twitter: { title, description },
};

const affiliateLinks = [
  {
    id: "coupang-home",
    name: "쿠팡 홈",
    description: "라이딩 용품부터 생활용품까지 다양한 상품을 검색하고 둘러보세요.",
    href: "https://link.coupang.com/a/jO4r93YCey",
    label: "쿠팡 홈 바로가기",
  },
  {
    id: "coupang-goldbox",
    name: "쿠팡 골드박스",
    description: "쿠팡 골드박스에서 운영하는 특가 상품을 확인하세요.",
    href: "https://link.coupang.com/a/jO4tReTbxY",
    label: "골드박스 바로가기",
  },
] as const;

export default function AffiliatePage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-8 sm:py-14">
      <nav aria-label="현재 위치" className="mb-4 flex items-center gap-2 text-sm text-foreground-secondary">
        <Link className="inline-flex min-h-11 items-center hover:text-primary" href="/">홈</Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page" className="font-semibold text-foreground">제휴 쇼핑</span>
      </nav>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      <p className="mt-3 text-base leading-7 text-foreground-secondary">
        라이딩 용품부터 일상에 필요한 상품까지 쿠팡에서 둘러보세요.
      </p>

      <aside aria-label="제휴 광고 안내" className="mt-6 rounded-xl border border-border bg-surface-secondary p-4 text-sm leading-6">
        <p className="font-semibold">제휴 광고 안내</p>
        <p className="mt-1 text-foreground">
          이 페이지는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.
        </p>
      </aside>

      <section aria-label="쿠팡 제휴 쇼핑" className="mt-6 grid gap-4 sm:grid-cols-2">
        {affiliateLinks.map((item) => (
          <article key={item.id} className="flex flex-col rounded-2xl border border-border bg-surface p-5 sm:p-6">
            <div aria-hidden="true" className="mb-5 flex min-h-20 items-center justify-center rounded-xl bg-surface-secondary px-3 text-xl font-bold tracking-tight text-foreground">
              {item.id === "coupang-home" ? "쿠팡" : "GOLD BOX"}
            </div>
            <h2 className="text-lg font-bold sm:text-xl">{item.name}</h2>
            <p className="mt-2 flex-1 text-base leading-7 text-foreground-secondary">{item.description}</p>
            <a
              className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-center text-base font-bold text-primary-foreground transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              href={item.href}
              rel="sponsored noopener"
              target="_blank"
            >
              {item.label}
              <span aria-hidden="true">↗</span>
              <span className="sr-only"> (새 창)</span>
            </a>
          </article>
        ))}
      </section>

      <div className="mt-6 space-y-2 border-t border-border pt-5 text-sm leading-6 text-foreground-secondary">
        <p>구매·결제·배송·반품 조건은 쿠팡에서 확인할 수 있습니다.</p>
        <p>
          오토바이 부품을 구매하기 전{" "}
          <Link className="font-semibold text-primary underline underline-offset-4" href="/bike-selector">내 바이크의 모델·연식별 부품 규격</Link>
          을 확인하세요.
        </p>
      </div>
    </main>
  );
}
