-- Partial payments: how much of a sale has been received so far.
-- Only meaningful for 'Partial' sales; 'Paid' means everything due was
-- received and 'Debt' means nothing was.
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_paid numeric(15, 2);

-- Sets a sale's payment status and amount received, keeping the two consistent.
-- "Due" is the sale total minus any replacement received from the customer.
--   'Paid'    -> amount_paid = due
--   'Debt'    -> amount_paid = 0
--   'Partial' -> amount_paid as given; nothing received becomes 'Debt',
--                and the full amount (or more) becomes 'Paid'
CREATE OR REPLACE FUNCTION public.set_sale_payment(p_sale_id bigint, p_payment_status text, p_amount_paid numeric DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
  v_due numeric;
  v_status text := coalesce(nullif(btrim(coalesce(p_payment_status, '')), ''), 'Paid');
  v_paid numeric;
begin
  -- RLS limits this to the caller's own sales
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale not found';
  end if;

  v_due := greatest(coalesce(v_sale.total_amount, 0) - coalesce(v_sale.trade_in_total, 0), 0);

  if v_status = 'Partial' then
    v_paid := round(coalesce(p_amount_paid, 0), 2);
    if v_paid < 0 then
      raise exception 'The amount received cannot be negative';
    end if;
    if v_paid = 0 then
      v_status := 'Debt';
    elsif v_paid >= v_due then
      v_status := 'Paid';
      v_paid := v_due;
    end if;
  elsif v_status = 'Paid' then
    v_paid := v_due;
  else
    v_paid := 0;
  end if;

  update public.sales set payment_status = v_status, amount_paid = v_paid where id = p_sale_id;

  return jsonb_build_object('status', v_status, 'amount_paid', v_paid, 'due', v_due);
end;
$function$;
