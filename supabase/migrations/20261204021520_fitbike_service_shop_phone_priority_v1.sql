DO $migration$
DECLARE
  v_signature regprocedure := 'public.service_shop_search_v2(text,text,text,text,text,text,double precision,double precision,double precision,double precision,double precision,double precision,double precision,integer,integer,bigint)'::regprocedure;
  v_definition text;
  v_new_definition text;
  v_old text := 'from filtered f order by case when p_mode = ''nearby'' then f.calculated_distance_km end nulls last, f.shop_name, f.service_shop_id';
  v_new text := 'from filtered f order by case when nullif(btrim(f.phone), '''') is not null then 0 else 1 end, case when p_mode = ''nearby'' then f.calculated_distance_km end nulls last, f.shop_name, f.service_shop_id';
BEGIN
  v_definition := pg_get_functiondef(v_signature);
  IF v_definition IS NULL OR (length(v_definition) - length(replace(v_definition, v_old, ''))) <> length(v_old) THEN
    RAISE EXCEPTION 'Unexpected service_shop_search_v2 definition; migration aborted';
  END IF;
  v_new_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_new_definition;
  IF pg_get_functiondef(v_signature) IS DISTINCT FROM v_new_definition THEN
    RAISE EXCEPTION 'Unexpected service_shop_search_v2 replacement; migration aborted';
  END IF;
END;
$migration$;