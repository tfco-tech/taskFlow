'use client';

import { SessionProvider } from 'next-auth/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LocaleProvider } from '@/context/locale-context';
import { LiveUpdatesProvider } from '@/context/live-updates-context';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <LocaleProvider>
        <LiveUpdatesProvider>
          <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        </LiveUpdatesProvider>
      </LocaleProvider>
    </SessionProvider>
  );
}
