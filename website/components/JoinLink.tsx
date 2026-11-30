'use client';

import { Children, type ReactNode } from 'react';
import Link from 'next/link';
import { appRoutes } from '@/lib/config';
import { useSignedInUsername } from '@/lib/useSignedInUsername';

const JOIN_LABEL = 'Join Fireons';

export default function JoinLink({ className, children }: { className?: string; children: ReactNode }) {
  const username = useSignedInUsername();

  if (!username) {
    return (
      <Link href={appRoutes.join} className={className}>
        {children}
      </Link>
    );
  }

  return (
    <a href={appRoutes.app} className={className}>
      {Children.map(children, (child) =>
        typeof child === 'string' && child.trim() === JOIN_LABEL ? 'Open app' : child
      )}
    </a>
  );
}
