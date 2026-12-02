import { z } from "zod";
import { getServiceRegionCategoryOptions } from "@/services/service-shop.service";

const querySchema = z.object({ parentCategoryId: z.coerce.number().int().positive().optional() });
export async function GET(request: Request) {
  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "INVALID_QUERY" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try { return Response.json(await getServiceRegionCategoryOptions(parsed.data.parentCategoryId ?? null), { headers: { "Cache-Control": "private, max-age=60" } }); }
  catch { return Response.json({ error: "SERVICE_SHOP_REGIONS_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
