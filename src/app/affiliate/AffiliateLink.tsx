"use client";

import { sendGTMEvent } from "@next/third-parties/google";
import type { MouseEvent } from "react";

type AffiliateLinkProps = {
  affiliateId: "coupang-home" | "coupang-goldbox";
  href: string;
  label: string;
};

export function AffiliateLink({ affiliateId, href, label }: AffiliateLinkProps) {
  function trackClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented) return;
    if (event.type === "auxclick" && event.button !== 1) return;

    sendGTMEvent({
      event: "affiliate_click",
      affiliate_partner: "coupang",
      affiliate_id: affiliateId,
      source: "affiliate_page",
    });
  }

  return (
    <a
      className="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-center text-base font-bold text-primary-foreground transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      href={href}
      rel="sponsored noopener"
      target="_blank"
      onClick={trackClick}
      onAuxClick={trackClick}
    >
      {label}
      <span aria-hidden="true">↗</span>
      <span className="sr-only"> (새 창)</span>
    </a>
  );
}
