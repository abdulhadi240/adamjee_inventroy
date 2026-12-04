import {
  SkeletonPage,
  SkeletonPageHeader,
  SkeletonTableCard,
} from "@/components/ui/Skeletons";

export default function DebtsLoading() {
  return (
    <SkeletonPage>
      <SkeletonPageHeader />
      <SkeletonTableCard rows={6} columns={5} toolbar={false} />
    </SkeletonPage>
  );
}
