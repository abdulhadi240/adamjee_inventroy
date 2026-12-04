import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { getReportData } from "@/lib/actions/reports";
import { PageHeader } from "@/components/ui/motion";
import ProfitChart from "@/components/features/reports/ProfitChart";
import DateRangeFilter from "@/components/features/reports/DateRangeFilter";
import StatsOverview from "@/components/features/reports/StatsOverview";
import CategoryPerformanceTable from "@/components/features/reports/CategoryPerformanceTable";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; end?: string }>;
}) {
  const params = await searchParams;
  const end = params.end || new Date().toISOString().split("T")[0];
  const start =
    params.start ||
    new Date(new Date().setDate(new Date().getDate() - 30))
      .toISOString()
      .split("T")[0];

  const data = await getReportData(start, end);

  return (
    <div>
      <PageHeader
        title="Financial reports"
        description="Revenue, cost and profit, counted on the days payments were received."
        actions={
          <>
            <DateRangeFilter
              key={`${start}-${end}`}
              initialStart={start}
              initialEnd={end}
            />
            <Link
              href={`/reports/summary?start=${start}&end=${end}`}
              className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-navy-700 px-4.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-navy-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-navy-500/20"
            >
              <FileText className="size-4" />
              One-page report
            </Link>
          </>
        }
      />

      {!data ? (
        <div className="card p-10 text-center text-sm text-muted">
          Couldn&apos;t load report data. Please try again.
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <StatsOverview summary={data.summary} />
          <ProfitChart data={data.chartData} />
          <CategoryPerformanceTable data={data.categoryPerformance} />
        </div>
      )}
    </div>
  );
}
