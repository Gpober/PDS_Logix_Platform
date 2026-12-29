import { CrmHeader } from '@/components/crm/ui';
import { SocialDesk } from '@/components/crm/SocialDesk';

export const dynamic = 'force-dynamic';

export default function SocialPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <CrmHeader title="Social Media" />
      <SocialDesk />
    </div>
  );
}
