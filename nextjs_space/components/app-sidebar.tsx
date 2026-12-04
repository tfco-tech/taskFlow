'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
  Activity,
  LayoutDashboard,
  ListTodo,
  Building2,
  Users,
  LogOut,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  LayoutGrid,
  Newspaper,
  Handshake,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { LanguageSwitcher } from '@/components/language-switcher';
import { NotificationsBell } from '@/components/notifications-bell';
import { BrandMark } from '@/components/brand-mark';
import { SidebarProducts } from '@/components/sidebar-products';
import { ThemeToggle } from '@/components/theme-toggle';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { hasAdminAccess } from '@/lib/admin-access';
import { canAccessTeamTab } from '@/lib/team-access';
import { canUseOffers } from '@/lib/offer-stages';

interface SidebarProps {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    departmentId: string | null;
    isSuperAdmin?: boolean;
    teamAccess?: string;
    canRequestOffers?: boolean;
    isAffiliateManager?: boolean;
  };
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function AppSidebar({ user, mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [newsUnread, setNewsUnread] = useState(0);
  const { t, roleLabels } = useTranslation();

  const refreshNewsUnread = useCallback(() => {
    fetch('/api/news/alerts')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.unreadCount === 'number') {
          setNewsUnread(data.unreadCount);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshNewsUnread();
  }, [refreshNewsUnread]);

  useLiveRefresh(['news'], refreshNewsUnread);

  useEffect(() => {
    onMobileClose?.();
    // Close drawer on route change only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onMobileClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onMobileClose]);

  const links = [
    { href: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { href: '/tasks', label: t('nav.tasks'), icon: ListTodo },
    { href: '/news', label: t('nav.news'), icon: Newspaper, badge: newsUnread },
    ...(canUseOffers(user) ? [{ href: '/offers', label: t('nav.offers'), icon: Handshake }] : []),
    ...(canAccessTeamTab(user)
      ? [{ href: '/team', label: t('nav.team'), icon: GitBranch }]
      : []),
    ...(hasAdminAccess(user)
      ? [
          { href: '/products', label: t('nav.products'), icon: LayoutGrid },
          { href: '/departments', label: t('nav.departments'), icon: Building2 },
          { href: '/users', label: t('nav.users'), icon: Users },
          { href: '/system', label: t('nav.system'), icon: Activity },
        ]
      : []),
  ];
  const canManageProducts = hasAdminAccess(user);

  const navWidth = collapsed ? 'w-16' : 'w-64';

  const sidebarInner = (
    <>
      <div className="flex items-center justify-between gap-2 p-4 border-b border-border">
        {!collapsed ? (
          <>
            <BrandMark className="min-w-0" />
            <div className="flex items-center gap-1 shrink-0">
              <Button
                variant="ghost"
                size="icon-sm"
                className="lg:hidden"
                onClick={onMobileClose}
                aria-label={t('common.close')}
              >
                <X className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="hidden lg:inline-flex"
                onClick={() => setCollapsed(true)}
                aria-label={t('common.collapse')}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            </div>
          </>
        ) : (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setCollapsed(false)}
            className="mx-auto"
            aria-label={t('common.expand')}
            title="silence | TaskFlow"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </div>

      <nav className="flex-1 p-2 space-y-1 overflow-y-auto" aria-label="Main">
        {links.map((link) => {
          const Icon = link.icon;
          const badge = ('badge' in link ? link.badge : 0) ?? 0;
          const isActive = pathname === link.href || pathname?.startsWith(link.href + '/');
          const linkEl = (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'relative flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors duration-fast ease-standard',
                isActive
                  ? 'bg-primary/10 text-primary font-medium'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <span className="relative shrink-0">
                <Icon className="h-5 w-5" aria-hidden />
                {collapsed && badge > 0 && (
                  <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-primary" />
                )}
              </span>
              {!collapsed && (
                <>
                  <span className="flex-1 truncate">{link.label}</span>
                  {badge > 0 && (
                    <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </>
              )}
            </Link>
          );
          if (collapsed) {
            return (
              <Tooltip key={link.href}>
                <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                <TooltipContent side="right">
                  {link.label}
                  {badge > 0 ? ` (${badge})` : ''}
                </TooltipContent>
              </Tooltip>
            );
          }
          return linkEl;
        })}
        <SidebarProducts collapsed={collapsed} showManageLink={canManageProducts} />
      </nav>

      <div className="p-3 border-t border-border space-y-3">
        <div className={cn('flex items-center gap-2', collapsed ? 'flex-col' : 'justify-between')}>
          <NotificationsBell collapsed={collapsed} />
          <ThemeToggle />
        </div>
        <LanguageSwitcher collapsed={collapsed} />
        {!collapsed && (
          <div className="px-2">
            <p className="text-sm font-medium truncate">{user?.name ?? ''}</p>
            <p className="text-xs text-muted-foreground truncate">
              {user?.isSuperAdmin ? t('users.superAdminBadge') : (roleLabels[user?.role ?? ''] ?? user?.role ?? '')}
            </p>
          </div>
        )}
        <Button
          variant="ghost"
          size={collapsed ? 'icon-sm' : 'sm'}
          className={cn(
            'w-full text-muted-foreground hover:text-destructive',
            !collapsed && 'justify-start gap-2'
          )}
          onClick={() => signOut({ redirectTo: '/login' })}
          aria-label={t('nav.logout')}
        >
          <LogOut className="h-4 w-4" />
          {!collapsed && t('nav.logout')}
        </Button>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col bg-card border-r border-border h-screen sticky top-0 transition-[width] duration-base ease-standard shrink-0',
          navWidth
        )}
      >
        {sidebarInner}
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          'fixed inset-0 z-50 lg:hidden transition-opacity duration-base ease-standard',
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        )}
        aria-hidden={!mobileOpen}
      >
        {mobileOpen && (
          <>
            <button
              type="button"
              className="absolute inset-0 bg-background/70 backdrop-blur-[4px]"
              onClick={onMobileClose}
              aria-label={t('common.close')}
            />
            <aside
              className="absolute inset-y-0 left-0 flex w-64 flex-col bg-card border-r border-border shadow-lg"
              role="dialog"
              aria-modal="true"
              aria-label={t('common.openMenu')}
            >
              <MobileSidebarContent
                user={user}
                links={links}
                pathname={pathname}
                onClose={onMobileClose}
                t={t}
                roleLabels={roleLabels}
                canManageProducts={canManageProducts}
              />
            </aside>
          </>
        )}
      </div>
    </>
  );
}

function MobileSidebarContent({
  user,
  links,
  pathname,
  onClose,
  t,
  roleLabels,
  canManageProducts,
}: {
  user: SidebarProps['user'];
  links: {
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[];
  pathname: string | null;
  onClose?: () => void;
  t: (key: string) => string;
  roleLabels: Record<string, string>;
  canManageProducts: boolean;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-2 p-4 border-b border-border">
        <BrandMark className="min-w-0" />
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('common.close')}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <nav className="flex-1 p-2 space-y-1 overflow-y-auto" aria-label="Main">
        {links.map((link) => {
          const Icon = link.icon;
          const badge = link.badge ?? 0;
          const isActive = pathname === link.href || pathname?.startsWith(link.href + '/');
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors duration-fast ease-standard',
                isActive
                  ? 'bg-primary/10 text-primary font-medium'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <Icon className="h-5 w-5 flex-shrink-0" aria-hidden />
              <span className="flex-1 truncate">{link.label}</span>
              {badge > 0 && (
                <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </Link>
          );
        })}
        <SidebarProducts collapsed={false} showManageLink={canManageProducts} />
      </nav>
      <div className="p-3 border-t border-border space-y-3">
        <div className="flex items-center justify-between gap-2">
          <NotificationsBell collapsed={false} />
          <ThemeToggle />
        </div>
        <LanguageSwitcher collapsed={false} />
        <div className="px-2">
          <p className="text-sm font-medium truncate">{user?.name ?? ''}</p>
          <p className="text-xs text-muted-foreground truncate">
            {user?.isSuperAdmin ? t('users.superAdminBadge') : (roleLabels[user?.role ?? ''] ?? user?.role ?? '')}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2 text-muted-foreground hover:text-destructive"
          onClick={() => signOut({ redirectTo: '/login' })}
        >
          <LogOut className="h-4 w-4" />
          {t('nav.logout')}
        </Button>
      </div>
    </>
  );
}
