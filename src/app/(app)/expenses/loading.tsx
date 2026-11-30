import {
  SkeletonPage,
  SkeletonPageHeader,
  SkeletonTableCard,
} from "@/components/ui/Skeletons";

export default function ExpensesLoading() {
  return (
    <SkeletonPage>
      <SkeletonPageHeader />
      <SkeletonTableCard rows={8} columns={5} toolbar={false} />
    </SkeletonPage>
  );
}
