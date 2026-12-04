import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getSummaryReport } from "@/lib/actions/summary-report";
import DateRangeFilter from "@/components/features/reports/DateRangeFilter";
import PrintButton from "@/components/features/reports/PrintButton";
import { formatCurrency, formatDate } from "@/lib/utils/formatters";

export const metadata: Metadata = { title: "One-page report" };

/** Today on the shop's own calendar, as YYYY-MM-DD. */
const shopToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(
    new Date()
  );

function Row({
  label,
  value,
  strong = false,
  indent = false,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  indent?: boolean;
  tone?: "good" | "bad" | "warn";
}) {
  const color =
    tone === "good"
      ? "text-emerald-700"
      : tone === "bad"
        ? "text-rose-600"
        : tone === "warn"
          ? "text-amber-700"
          : "text-ink";
  return (
    <div
      className={`flex items-baseline justify-between gap-4 py-1.5 ${
        strong ? "border-t border-line pt-2.5" : ""
      }`}
    >
      <span
        className={`${indent ? "pl-4 text-xs" : "text-sm"} ${
          strong ? "font-semibold text-ink" : "text-muted"
        }`}
      >
        {label}
      </span>
      <span
        className={`tabular-nums ${indent ? "text-xs" : "text-sm"} ${
          strong ? "font-semibold" : "font-medium"
        } ${color}`}
      >
        {value}
      </span>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="break-inside-avoid rounded-2xl border border-line bg-white p-5 print:rounded-none print:border-0 print:border-t print:p-0 print:pt-3">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-700">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function SummaryReportPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; end?: string }>;
}) {
  const params = await searchParams;
  const today = shopToday();
  // This month so far, unless a period was picked
  const end = params.end || today;
  const start = params.start || `${today.slice(0, 7)}-01`;

  const report = await getSummaryReport(start, end);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/reports?start=${start}&end=${end}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-navy-600"
        >
          <ArrowLeft className="size-3.5" />
          Back to reports
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFilter
            key={`${start}-${end}`}
            initialStart={start}
            initialEnd={end}
          />
          <PrintButton />
        </div>
      </div>

      {!report ? (
        <div className="card p-10 text-center text-sm text-muted">
          Couldn&apos;t load the report. Please try again.
        </div>
      ) : (
        <article className="rounded-3xl border border-line bg-white p-6 print:rounded-none print:border-0 print:p-0 md:p-8">
          <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Business summary
              </p>
              <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">
                Adamjee Computers
              </h1>
            </div>
            <div className="text-right text-xs text-muted">
              <p className="text-sm font-semibold text-ink">
                {formatDate(start)} – {formatDate(end)}
              </p>
              <p>Prepared {formatDate(today)}</p>
            </div>
          </header>

          {/* The four numbers that matter most */}
          <div className="grid grid-cols-2 gap-3 border-b border-line py-4 sm:grid-cols-4">
            {[
              { label: "Sales made", value: report.sales.value },
              { label: "Payments received", value: report.payments.total },
              { label: "Expenses", value: report.expenses.total },
              { label: "Net profit", value: report.profit.netProfit },
            ].map((item) => (
              <div key={item.label}>
                <p className="text-[11px] text-muted">{item.label}</p>
                <p
                  className={`mt-0.5 text-lg font-semibold tabular-nums ${
                    item.label === "Net profit" && item.value < 0
                      ? "text-rose-600"
                      : "text-ink"
                  }`}
                >
                  {formatCurrency(item.value)}
                </p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 pt-4 md:grid-cols-2 print:grid-cols-2 print:gap-x-8 print:gap-y-3">
            <Section title="Sales">
              <Row
                label="Invoices made"
                value={String(report.sales.count)}
              />
              <Row label="Units sold" value={String(report.sales.unitsSold)} />
              {report.sales.replacementValue > 0 && (
                <Row
                  label="Replacement items received"
                  value={formatCurrency(report.sales.replacementValue)}
                />
              )}
              <Row
                label="Value of sales made"
                value={formatCurrency(report.sales.value)}
                strong
              />
            </Section>

            <Section title="Payments received">
              {report.payments.byMethod.length === 0 && (
                <p className="py-1.5 text-sm text-muted">
                  No payments in this period.
                </p>
              )}
              {report.payments.byMethod.map((method) => (
                <div key={method.method}>
                  <Row
                    label={method.method}
                    value={formatCurrency(method.amount)}
                  />
                  {method.banks.map((bank) => (
                    <Row
                      key={bank.name}
                      label={bank.name}
                      value={formatCurrency(bank.amount)}
                      indent
                    />
                  ))}
                </div>
              ))}
              <Row
                label={`Total received (${report.payments.count} ${
                  report.payments.count === 1 ? "payment" : "payments"
                })`}
                value={formatCurrency(report.payments.total)}
                strong
              />
              <Row
                label="Still owed by customers today"
                value={formatCurrency(report.payments.owedNow)}
                tone={report.payments.owedNow > 0 ? "warn" : undefined}
              />
            </Section>

            <Section title="Profit">
              <Row
                label="Revenue earned"
                value={formatCurrency(report.profit.revenue)}
              />
              <Row
                label="Cost of goods sold"
                value={`− ${formatCurrency(report.profit.costOfGoods)}`}
              />
              <Row
                label="Gross profit"
                value={formatCurrency(report.profit.grossProfit)}
                strong
              />
              <Row
                label="Expenses"
                value={`− ${formatCurrency(report.profit.expenses)}`}
              />
              <Row
                label="Net profit"
                value={formatCurrency(report.profit.netProfit)}
                strong
                tone={report.profit.netProfit < 0 ? "bad" : "good"}
              />
            </Section>

            <Section title="Expenses">
              {report.expenses.byCategory.length === 0 && (
                <p className="py-1.5 text-sm text-muted">
                  No expenses in this period.
                </p>
              )}
              {report.expenses.byCategory.map((item) => (
                <Row
                  key={item.category}
                  label={item.category}
                  value={formatCurrency(item.amount)}
                />
              ))}
              <Row
                label={`Total expenses (${report.expenses.count} ${
                  report.expenses.count === 1 ? "entry" : "entries"
                })`}
                value={formatCurrency(report.expenses.total)}
                strong
              />
            </Section>
          </div>

          <footer className="mt-4 flex flex-wrap items-baseline justify-between gap-3 border-t border-line pt-4">
            <div>
              <p className="text-sm font-semibold text-ink">
                Money in, minus money spent
              </p>
              <p className="text-xs text-muted">
                Payments received less expenses paid in this period.
              </p>
            </div>
            <p
              className={`text-xl font-semibold tabular-nums ${
                report.payments.total - report.expenses.total < 0
                  ? "text-rose-600"
                  : "text-navy-800"
              }`}
            >
              {formatCurrency(report.payments.total - report.expenses.total)}
            </p>
          </footer>

          <p className="mt-4 text-[11px] leading-relaxed text-muted">
            Revenue and profit are counted on the days payments were received,
            so a part-paid sale counts only for the part paid. &ldquo;Sales
            made&rdquo; is the full value of invoices dated in this period,
            paid or not. Stock purchases are not expenses here; their cost is
            counted when the item is sold.
          </p>
        </article>
      )}
    </div>
  );
}
