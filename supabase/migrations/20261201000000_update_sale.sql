-- Editing a sale: replaces its items and details in one transaction.
--
-- p_items uses the same shape as create_new_sale ('product' and 'third_party'
-- lines). The sale's existing lines are removed first, which puts their stock
-- back, and the new lines are then taken out of stock again, so only the
-- difference moves.
--
-- Left as they are:
--   - lines sold out of a bundle (bundle_component_id set); those are managed
--     from the bundle page, and still count toward the total
--   - items received from the customer in replacement (sale_trade_ins)
--
-- A product that was already on the sale keeps the cost recorded when it was
-- first sold, so past profit figures do not shift when a sale is edited.
CREATE OR REPLACE FUNCTION public.update_sale(p_sale_id bigint, p_customer_id bigint, p_payment_method text, p_payment_status text, p_sale_date timestamp with time zone, p_notes text, p_items jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
  v_item jsonb;
  v_kind text;
  v_qty int;
  v_price numeric;
  v_cost numeric;
  v_name text;
  v_product public.products%rowtype;
  v_old_costs jsonb;
  v_total numeric := 0;
  v_locked_total numeric := 0;
  v_locked_lines int := 0;
  v_sold_lines int := 0;
  v_customer_id bigint;
begin
  -- RLS limits this to the caller's own sales
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale not found';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Invalid items';
  end if;

  -- RLS hides other users' customers, so an unknown id falls back to "walk-in" (null)
  select id into v_customer_id from public.customers where id = p_customer_id;

  select coalesce(jsonb_object_agg(product_id::text, cost_at_sale), '{}'::jsonb)
  into v_old_costs
  from public.sales_items
  where sales_id = p_sale_id and bundle_component_id is null and product_id is not null;

  -- Removing a line puts its stock back (sales_items_restore_stock trigger)
  delete from public.sales_items
  where sales_id = p_sale_id and bundle_component_id is null;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_kind := coalesce(v_item ->> 'kind', 'product');
    v_qty := (v_item ->> 'quantity')::int;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;

    if v_kind = 'third_party' then
      v_name := btrim(coalesce(v_item ->> 'description', ''));
      if v_name = '' then
        raise exception 'A third-party item needs a description';
      end if;
      v_price := round(coalesce((v_item ->> 'price')::numeric, 0), 2);
      v_cost := round(coalesce((v_item ->> 'cost')::numeric, 0), 2);
      if v_price < 0 or v_cost < 0 then
        raise exception 'Price and cost for "%" cannot be negative', v_name;
      end if;

      insert into public.sales_items (sales_id, product_id, quantity, price_at_sale, cost_at_sale, description, third_party_name)
      values (p_sale_id, null, v_qty, v_price, v_cost, v_name, nullif(btrim(coalesce(v_item ->> 'third_party_name', '')), ''));

    elsif v_kind = 'product' then
      select * into v_product from public.products
      where id = (v_item ->> 'product_id')::bigint
      for update;
      if not found then
        raise exception 'Product % not found', v_item ->> 'product_id';
      end if;
      if v_product.amount_stock < v_qty then
        raise exception 'Insufficient stock for "%": % available, % requested',
          v_product.product_name, v_product.amount_stock, v_qty;
      end if;

      v_price := coalesce(round((v_item ->> 'price')::numeric, 2), v_product.sell_price);
      if v_price < 0 then
        raise exception 'Price for "%" cannot be negative', v_product.product_name;
      end if;

      insert into public.sales_items (sales_id, product_id, quantity, price_at_sale, cost_at_sale)
      values (p_sale_id, v_product.id, v_qty, v_price,
              coalesce((v_old_costs ->> v_product.id::text)::numeric, v_product.buy_price));

      update public.products set amount_stock = amount_stock - v_qty where id = v_product.id;

    else
      raise exception 'Replacement items cannot be changed when editing a sale';
    end if;

    v_total := v_total + v_qty * v_price;
    v_sold_lines := v_sold_lines + 1;
  end loop;

  select coalesce(sum(quantity * price_at_sale), 0), count(*)
  into v_locked_total, v_locked_lines
  from public.sales_items
  where sales_id = p_sale_id and bundle_component_id is not null;

  if v_sold_lines + v_locked_lines = 0 then
    raise exception 'A sale needs at least one item. Delete the sale instead.';
  end if;

  v_total := v_total + v_locked_total;
  if v_sale.trade_in_total > v_total then
    raise exception 'The sale total (%) cannot be less than the replacement received (%)', v_total, v_sale.trade_in_total;
  end if;

  update public.sales
  set total_amount = v_total,
      customer_id = v_customer_id,
      payment_method = p_payment_method,
      payment_status = coalesce(p_payment_status, payment_status),
      sale_date = coalesce(p_sale_date, sale_date),
      notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_sale_id;

  return p_sale_id;
end;
$function$;
