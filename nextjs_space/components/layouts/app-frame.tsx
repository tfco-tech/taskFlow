'use client';

import { useState } from 'react';
import { PanelLeft } from 'lucide-react';
import { AppSidebar } from '@/components/app-sidebar';
import { NewsAlertsHost } from '@/components/news-alerts-host';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/brand-mark';
import { useTranslation } from '@/context/locale-context';

interface AppFrameProps {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    departmentId: string | null;
    isSuperAdmin?: boolean;
    teamAccess?: string;
  };
  children: React.ReactNode;
}

export function AppFrame({ user, children }: AppFrameProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useTranslation();

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:inline-flex focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md"
      >
        {t('common.skipToContent')}
      </a>

      <AppSidebar
        user={user}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-md lg:hidden">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(true)}
            aria-label={t('common.openMenu')}
            aria-expanded={mobileOpen}
          >
            <PanelLeft className="h-5 w-5" />
          </Button>
          <BrandMark size="sm" className="min-w-0" />
        </header>

        <main
          id="main-content"
          className="flex-1 overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-6"
          tabIndex={-1}
        >
          <div className="w-full">{children}</div>
        </main>
      </div>

      <NewsAlertsHost userId={user.id} />
    </div>
  );
}
