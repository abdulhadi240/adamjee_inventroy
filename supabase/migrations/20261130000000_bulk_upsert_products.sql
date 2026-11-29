-- Bulk inventory import: saves a reviewed list of items in one transaction.
--
-- Each entry of p_items:
--   {product_id?, product_name, product_type, product_category, quantity, buy_price,
--    sell_price?, supplier_id?, product_image?}
--
--   product_id set   -> the existing product gets `quantity` more units, its cost
--                       price becomes buy_price, and sell_price is changed only
--                       when one is given.
--   product_id empty -> a new product is created.
--   supplier_id      -> optional supplier for that line; overrides p_supplier_id.
--   product_image    -> optional URL of an uploaded image.
--   bundle           -> optional {type, components: [{name, model, quantity, unit_cost}]}.
--                       The line is saved as `quantity` separate bundles (one per
--                       unit, numbered when there are several), each with those
--                       parts, so parts can later be sold out of a single unit.
--
-- Categories that do not exist yet are added to the categories list.
-- Row level security keeps every statement to the caller's own rows.
CREATE OR REPLACE FUNCTION public.bulk_upsert_products(p_items jsonb, p_supplier_id bigint DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_item jsonb;
  v_product_id bigint;
  v_name text;
  v_category text;
  v_image text;
  v_qty int;
  v_cost numeric;
  v_sell numeric;
  v_supplier_id bigint;
  v_item_supplier_id bigint;
  v_line_supplier_id bigint;
  v_bundle jsonb;
  v_bundle_id bigint;
  v_bundles int := 0;
  v_unit int;
  v_created int := 0;
  v_updated int := 0;
begin
  if v_user_id is null then
    raise exception 'Not authorized';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Nothing to import';
  end if;

  -- RLS hides other users' suppliers, so an unknown id falls back to "no supplier"
  select id into v_supplier_id from public.suppliers where id = p_supplier_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_name := btrim(coalesce(v_item ->> 'product_name', ''));
    v_category := btrim(coalesce(v_item ->> 'product_category', ''));
    v_image := btrim(coalesce(v_item ->> 'product_image', ''));
    v_qty := (v_item ->> 'quantity')::int;
    v_cost := round(coalesce((v_item ->> 'buy_price')::numeric, 0), 2);
    v_sell := round((v_item ->> 'sell_price')::numeric, 2);
    v_product_id := (v_item ->> 'product_id')::bigint;

    if v_name = '' then
      raise exception 'Every item needs a name';
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity for "%" must be greater than zero', v_name;
    end if;
    if v_cost < 0 or coalesce(v_sell, 0) < 0 then
      raise exception 'Prices for "%" cannot be negative', v_name;
    end if;

    -- A supplier chosen for this line; null when the line has none of its own
    v_item_supplier_id := null;
    if (v_item ->> 'supplier_id') is not null then
      select id into v_item_supplier_id from public.suppliers
      where id = (v_item ->> 'supplier_id')::bigint;
    end if;

    v_line_supplier_id := case when (v_item ? 'supplier_id') then v_item_supplier_id else v_supplier_id end;
    v_bundle := v_item -> 'bundle';

    if v_bundle is not null and jsonb_typeof(v_bundle) = 'object' then
      -- One bundle per unit. create_bundle makes the product, the bundle and
      -- its parts, and files the product under the bundle type.
      for v_unit in 1..v_qty loop
        v_bundle_id := public.create_bundle(
          case when v_qty > 1 then v_name || ' #' || v_unit else v_name end,
          v_bundle ->> 'type',
          v_cost,
          coalesce(v_sell, 0),
          v_line_supplier_id,
          v_item ->> 'product_type',
          coalesce(v_bundle -> 'components', '[]'::jsonb)
        );
        if v_image <> '' then
          update public.products set product_image = v_image
          where id = (select product_id from public.bundles where id = v_bundle_id);
        end if;
      end loop;
      v_bundles := v_bundles + v_qty;
      continue;
    end if;

    if v_category <> '' then
      insert into public.categories (name, user_id)
      values (v_category, v_user_id)
      on conflict (user_id, lower(name)) do nothing;
    end if;

    if v_product_id is not null then
      update public.products
      set amount_stock = amount_stock + v_qty,
          buy_price = v_cost,
          sell_price = coalesce(v_sell, sell_price),
          -- Only changed when the line sets them
          supplier_id = coalesce(v_item_supplier_id, supplier_id),
          product_image = case when v_image <> '' then v_image else product_image end,
          -- A product removed from inventory earlier comes back when restocked
          archived_at = null
      where id = v_product_id;
      if not found then
        raise exception 'The product chosen for "%" no longer exists', v_name;
      end if;
      v_updated := v_updated + 1;
    else
      insert into public.products (product_name, product_type, product_category, amount_stock, buy_price, sell_price, product_image, supplier_id, user_id)
      values (v_name, btrim(coalesce(v_item ->> 'product_type', '')), v_category,
              v_qty, v_cost, coalesce(v_sell, 0), v_image, v_line_supplier_id, v_user_id);
      v_created := v_created + 1;
    end if;
  end loop;

  return jsonb_build_object('created', v_created, 'updated', v_updated, 'bundles', v_bundles);
end;
$function$;
