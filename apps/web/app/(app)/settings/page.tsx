import { Page, PageHeader } from '@udyamflow/ui';
import { SettingsIndex } from '@/components/settings/settings-nav';

export default function SettingsIndexPage() {
  return (
    <Page width="narrow">
      <PageHeader title="Settings" description="How your business works on UdyamFlow." />
      <SettingsIndex />
    </Page>
  );
}
