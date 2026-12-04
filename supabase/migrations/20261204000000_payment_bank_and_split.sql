-- Bank names and split payments.
--
-- Each payment already has its own row and method. It now also records which
-- bank the money went through, and a sale can be paid with several payments of
-- different methods on the same day (for example half cash, half bank
-- transfer). The sale's own payment_method becomes 'Split' when its payments
-- use more than one method.

ALTER TABLE public.sale_payments ADD COLUMN IF NOT EXISTS bank_name text;

-- Replaced below with versions that take a bank name; the old signatures must
-- go first so calls with the same leading arguments stay unambiguous.
DROP FUNCTION IF EXISTS public.set_sale_payments(bigint, jsonb, boolean, text);
DROP FUNCTION IF EXISTS public.record_sale(uuid, bigint, text, timestamp with time zone, text, jsonb, jsonb, boolean);

-- Replaces a sale's payments with the given list and settles its status.
--   p_payments     [{amount, paid_on?, method?, bank?}]
--                  paid_on defaults to the day of the sale, method to p_payment_method
--   p_pay_in_full  true adds one more payment for whatever is still owed,
--                  dated the day of the sale, by p_payment_method / p_bank_name
CREATE OR REPLACE FUNCTION public.set_sale_payments(p_sale_id bigint, p_payments jsonb, p_pay_in_full boolean DEFAULT false, p_payment_method text DEFAULT NULL, p_bank_name text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_sale public.sales%rowtype;
  v_item jsonb;
  v_due numeric;
  v_amount numeric;
  v_sum numeric := 0;
  v_sale_day date;
  v_status text;
  v_default_method text;
  v_methods text[];
begin
  -- RLS limits this to the caller's own sales
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale not found';
  end if;

  v_due := greatest(coalesce(v_sale.total_amount, 0) - coalesce(v_sale.trade_in_total, 0), 0);
  -- Sale dates are stored as midnight UTC of the day picked in the form
  v_sale_day := (coalesce(v_sale.sale_date, now()) at time zone 'UTC')::date;
  -- 'Split' describes a whole sale, never a single payment
  v_default_method := coalesce(nullif(btrim(coalesce(p_payment_method, '')), ''),
                               nullif(v_sale.payment_method, 'Split'), 'Cash');

  delete from public.sale_payments where sales_id = p_sale_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    v_amount := round(coalesce((v_item ->> 'amount')::numeric, 0), 2);
    if v_amount < 0 then
      raise exception 'A payment cannot be negative';
    end if;
    continue when v_amount = 0;

    insert into public.sale_payments (sales_id, amount, paid_on, payment_method, bank_name, user_id)
    values (p_sale_id, v_amount, coalesce((v_item ->> 'paid_on')::date, v_sale_day),
            coalesce(nullif(btrim(coalesce(v_item ->> 'method', '')), ''), v_default_method),
            nullif(btrim(coalesce(v_item ->> 'bank', '')), ''),
            v_sale.user_id);
    v_sum := v_sum + v_amount;
  end loop;

  if p_pay_in_full and v_sum < v_due then
    insert into public.sale_payments (sales_id, amount, paid_on, payment_method, bank_name, user_id)
    values (p_sale_id, v_due - v_sum, v_sale_day, v_default_method,
            nullif(btrim(coalesce(p_bank_name, '')), ''), v_sale.user_id);
    v_sum := v_due;
  end if;

  if v_sum > v_due then
    raise exception 'The payments add up to %, which is more than the % owed on this sale', v_sum, v_due;
  end if;

  v_status := case
    when v_sum >= v_due then 'Paid'
    when v_sum = 0 then 'Debt'
    else 'Partial'
  end;

  select array_agg(distinct payment_method) into v_methods
  from public.sale_payments where sales_id = p_sale_id;

  update public.sales
  set amount_paid = v_sum,
      payment_status = v_status,
      payment_method = case
        when v_methods is null then v_default_method
        when array_length(v_methods, 1) = 1 then v_methods[1]
        else 'Split'
      end
  where id = p_sale_id;

  return jsonb_build_object('status', v_status, 'amount_paid', v_sum, 'due', v_due);
end;
$function$;

-- Records a new sale together with what was paid for it, all or nothing.
CREATE OR REPLACE FUNCTION public.record_sale(p_user_id uuid, p_customer_id bigint, p_payment_method text, p_sale_date timestamp with time zone, p_notes text, p_items jsonb, p_payments jsonb DEFAULT '[]'::jsonb, p_pay_in_full boolean DEFAULT false, p_bank_name text DEFAULT NULL)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_sale_id bigint;
begin
  v_sale_id := public.create_new_sale(p_user_id, p_customer_id, p_payment_method, 'Debt', p_sale_date, p_notes, p_items);
  perform public.set_sale_payments(v_sale_id, p_payments, p_pay_in_full, p_payment_method, p_bank_name);
  return v_sale_id;
end;
$function$;

-- The shop's own bank accounts, by name only (e.g. "Meezan Bank", "HBL - Saif").
-- Picked when a payment is received by card or bank transfer.
CREATE TABLE IF NOT EXISTS public.bank_accounts (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  user_id uuid NOT NULL REFERENCES public.users (id),
  created_at timestamp with time zone DEFAULT now()
);

-- One account name per user, case-insensitive.
CREATE UNIQUE INDEX IF NOT EXISTS bank_accounts_user_name_key ON public.bank_accounts (user_id, lower(name));

ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bank_accounts_owner_all ON public.bank_accounts;
CREATE POLICY bank_accounts_owner_all ON public.bank_accounts
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
