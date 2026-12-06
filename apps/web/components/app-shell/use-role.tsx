'use client';

import { Notice } from '@udyamflow/ui';
import { useWorkspace } from './workspace-context';

// Role of the signed-in user in the active workspace, resolved on the server
// (see app/(app)/layout.tsx). The server enforces owner/admin-only
// mutations regardless — this only decides which controls to show.
export function useActiveRole() {
  const w = useWorkspace();
  return {
    role: w.role,
    organizationId: w.organizationId,
    isAdmin: w.isAdmin,
    isLoading: false,
  };
}

/** Shown to members in place of forms only owners and admins can use. */
export function MemberNote({
  what = 'change these settings',
  className,
}: {
  what?: string;
  className?: string;
}) {
  return (
    <Notice title="Only owners and admins can change this" className={className}>
      You're a member of this workspace, so you can see this page but not {what}. Ask an owner or
      admin if something needs updating.
    </Notice>
  );
}
