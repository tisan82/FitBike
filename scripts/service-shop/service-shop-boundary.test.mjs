import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("public service-shop DTO excludes review and rating fields", async () => {
  const [types, service] = await Promise.all([
    read("src/features/service-shop/types/service-shop.types.ts"),
    read("src/services/service-shop.service.ts"),
  ]);
  for (const forbidden of ["externalRating", "externalReviewCount", "reviewSummary", "reviewKeywords", "businessHours"]) {
    assert.equal(types.includes(forbidden), false);
    assert.equal(service.includes(forbidden), false);
  }
});

test("nearby coordinates use POST and migration preserves RLS", async () => {
  const [route, migration] = await Promise.all([
    read("src/app/api/v1/service-shops/route.ts"),
    read("supabase/migrations/20261201090000_nationwide_service_shop_map.sql"),
  ]);
  assert.match(route, /parsed\.data\.mode === "nearby"/);
  assert.match(route, /export async function POST/);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /revoke all on function public\.service_shop_search_v1[\s\S]+from public/i);
  assert.match(migration, /is_active = true and verification_status in \('VERIFIED', 'DISCOVERED'\)/i);
});

test("customer region controls stop at city and district", async () => {
  const explorer = await read("src/features/service-shop/components/ServiceShopExplorer.tsx");
  assert.match(explorer, /aria-label="광역 시도"/);
  assert.match(explorer, /aria-label="시군구"/);
  assert.doesNotMatch(explorer, /aria-label="일반구"/);
  assert.doesNotMatch(explorer, /aria-label="읍면동"/);
});

test("nearby search has a migration-free public-data fallback", async () => {
  const service = await read("src/services/service-shop.service.ts");
  assert.match(service, /searchNearbyWithoutRpc/);
  assert.match(service, /\.gte\("latitude"/);
  assert.match(service, /distance_km: distance\(row\)/);
});
