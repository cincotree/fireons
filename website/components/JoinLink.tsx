'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { appRoutes } from '@/lib/config';
import { useSignedInUsername } from '@/lib/useSignedInUsername';

export default function JoinLink({ className, children }: { className?: string; children?: ReactNode }) {
  const username = useSignedInUsername();

  if (!username) {
    return (
      <Link href={appRoutes.join} className={className}>
        Join Fireons
        {children}
      </Link>
    );
  }

  return (
    <a href={appRoutes.app} className={className}>
      Open app
      {children}
    </a>
  );
}
