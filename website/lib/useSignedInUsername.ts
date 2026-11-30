'use client';

import { useSyncExternalStore } from 'react';

function subscribeToNothing() {
  return () => {};
}

function readSignedInUsername(): string | null {
  const entry = document.cookie.split('; ').find((part) => part.startsWith('fireons_user='));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice('fireons_user='.length)) || null;
  } catch {
    return null;
  }
}

export function useSignedInUsername(): string | null {
  return useSyncExternalStore(subscribeToNothing, readSignedInUsername, () => null);
}
