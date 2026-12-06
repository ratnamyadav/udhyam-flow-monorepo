'use client';

import { signOut } from '@udyamflow/auth/client';
import { Button, type ButtonProps, useToast } from '@udyamflow/ui';
import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function SignOutButton({
  variant = 'ghost',
  size = 'sm',
  className,
}: Pick<ButtonProps, 'variant' | 'size' | 'className'>) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      pending={pending}
      onClick={async () => {
        setPending(true);
        const res = await signOut().catch(() => null);
        if (!res || res.error) {
          setPending(false);
          toast.error("Couldn't sign you out. Check your connection and try again.");
          return;
        }
        router.replace('/sign-in');
        router.refresh();
      }}
    >
      {pending ? null : <LogOut aria-hidden />}
      Sign out
    </Button>
  );
}
