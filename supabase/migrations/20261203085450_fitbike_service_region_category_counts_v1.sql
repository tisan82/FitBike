CREATE FUNCTION public.get_service_region_category_counts_v1()
RETURNS TABLE (category_id bigint, shop_count bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
WITH active_categories AS (
    SELECT c.category_id, c.depth, c.category_name, c.parent_category_id
    FROM public.service_region_category c
    LEFT JOIN public.service_region_category p ON p.category_id = c.parent_category_id
    LEFT JOIN public.service_region_category gp ON gp.category_id = p.parent_category_id
    WHERE c.is_active
      AND (c.depth = 1 OR (p.category_id IS NOT NULL AND p.is_active))
      AND (c.depth < 3 OR (gp.category_id IS NOT NULL AND gp.is_active))
),
matched AS (
    SELECT m.category_id, COUNT(DISTINCT s.service_shop_id) AS shop_count
    FROM public.service_region_category_mapping m
    JOIN active_categories c ON c.category_id = m.category_id
    JOIN public."20_service_shop" s ON s.sido_name = m.sido_name
       AND (m.sigungu_name IS NULL OR m.sigungu_name = s.sigungu_name)
       AND (m.subdistrict_name IS NULL OR m.subdistrict_name = s.subdistrict_name)
       AND (m.dong_name IS NULL OR m.dong_name = s.dong_name)
    WHERE s.is_active AND s.verification_status IN ('VERIFIED', 'DISCOVERED')
    GROUP BY m.category_id
)
SELECT c.category_id, COALESCE(m.shop_count, 0::bigint) AS shop_count
FROM active_categories c
LEFT JOIN matched m ON m.category_id = c.category_id
ORDER BY c.category_id;
$function$;
REVOKE ALL ON FUNCTION public.get_service_region_category_counts_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_service_region_category_counts_v1() TO anon, authenticated;