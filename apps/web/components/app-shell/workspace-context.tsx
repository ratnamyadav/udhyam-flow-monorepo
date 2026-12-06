'use client';

import { createContext, type ReactNode, useContext } from 'react';

export type WorkspaceRole = 'owner' | 'admin' | 'member';

export type Workspace = {
  organizationId: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  isAdmin: boolean;
  /** UdyamFlow staff (platform admin) — may see platform setup details. */
  platformStaff: boolean;
  user: { name: string | null; email: string };
};

// Resolved on the server by the (app) layout, so the first paint already
// knows whether this is an owner or a member — no member view flashing
// before a role query returns.
const Ctx = createContext<Workspace | null>(null);

export function WorkspaceProvider({ value, children }: { value: Workspace; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Workspace {
  const w = useContext(Ctx);
  if (!w) throw new Error('useWorkspace must be used inside the signed-in app shell');
  return w;
}
