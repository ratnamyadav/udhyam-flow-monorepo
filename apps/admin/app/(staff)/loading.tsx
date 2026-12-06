import { Card, Page, Skeleton, SkeletonList } from '@udyamflow/ui';

export default function StaffLoading() {
  return (
    <Page>
      <div className="mb-6 space-y-3 sm:mb-8">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-5 w-full max-w-md" />
      </div>
      <Card>
        <SkeletonList rows={6} label="Loading page" />
      </Card>
    </Page>
  );
}
