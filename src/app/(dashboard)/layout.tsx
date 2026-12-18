'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth';
import { usePrintCart, PrinterSettingsModal } from '@/features/print';
import { useInventorySettingsQuery } from '@/features/inventory';
import {
  PackageSearch,
  Printer,
  Sliders,
  LogOut,
  Store,
  ShieldAlert,
  UserCheck,
  Truck,
  ClipboardCheck,
  Menu,
  X,
} from 'lucide-react';
import {
  Button,
  Badge,
  ThemeToggle,
  Avatar,
  AvatarFallback,
} from '@/shared/ui';
import { cn } from '@/shared/lib/utils';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, isAdmin, isLoading } = useAuth();
  const { totalLabelsCount } = usePrintCart();
  const { data: inventorySettings } = useInventorySettingsQuery();
  const [isPrinterSettingsOpen, setIsPrinterSettingsOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const canAccessInventory = isAdmin || Boolean(inventorySettings?.canAccess);

  const storeNavItems = [
    {
      label: 'Каталог товаров',
      href: '/products',
      icon: PackageSearch,
      badge: null as number | null,
      visible: true,
    },
    {
      label: 'Очередь печати',
      href: '/print',
      icon: Printer,
      badge: totalLabelsCount > 0 ? totalLabelsCount : null,
      visible: true,
    },
    {
      label: 'Инвентаризация',
      href: '/inventory',
      icon: ClipboardCheck,
      badge: null as number | null,
      visible: canAccessInventory,
    },
  ].filter((item) => item.visible);

  const adminNavItems = isAdmin
    ? [
        {
          label: 'Приемки',
          href: '/admin/supplies',
          icon: Truck,
          badge: null as number | null,
        },
        {
          label: 'Шаблоны печати',
          href: '/admin/templates',
          icon: Sliders,
          badge: null as number | null,
        },
      ]
    : [];

  const bottomNavItems = [
    ...storeNavItems,
    ...adminNavItems.map((item) => ({ ...item, isAdminBadge: true })),
  ];

  const getInitials = (name?: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const handleLogout = async () => {
    await logout();
    setIsMobileDrawerOpen(false);
    router.push('/products');
    router.refresh();
  };

  const renderSidebarBody = (onNavigate?: () => void) => (
    <>
      <div className="flex flex-col gap-5 min-h-0 flex-1">
        {/* Brand Header */}
        <Link
          href="/products"
          onClick={onNavigate}
          className="flex items-center gap-3 px-1.5 pt-1 group"
        >
          <div className="size-10 rounded-2xl bg-primary flex items-center justify-center text-primary-foreground shadow-sm transition-transform duration-150 group-hover:scale-[1.03]">
            <Store className="size-5" />
          </div>
          <div className="min-w-0">
            <span className="font-bold text-sm leading-tight text-foreground block truncate">
              <span className="text-primary">ALPAMIS</span> Market
            </span>
            <span className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
              <span className="inline-block size-1.5 rounded-full bg-emerald-500" />
              Umag #41796
            </span>
          </div>
        </Link>

        {/* Grouped Navigation */}
        <div className="flex-1 overflow-y-auto thin-scroll space-y-5 pr-0.5">
          <div>
            <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Магазин
            </div>
            <nav className="flex flex-col gap-1">
              {storeNavItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== '/products' && pathname.startsWith(item.href));
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      'flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.98]',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-foreground/80 hover:bg-secondary hover:text-foreground'
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="size-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== null && (
                      <Badge
                        variant={isActive ? 'secondary' : 'default'}
                        className={cn(
                          'h-5 min-w-5 px-1.5 justify-center text-[11px]',
                          isActive && 'bg-white/20 text-white'
                        )}
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {adminNavItems.length > 0 && (
            <div>
              <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Администрирование
              </div>
              <nav className="flex flex-col gap-1">
                {adminNavItems.map((item) => {
                  const isActive =
                    pathname === item.href || pathname.startsWith(item.href);
                  const Icon = item.icon;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onNavigate}
                      className={cn(
                        'flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.98]',
                        isActive
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-foreground/80 hover:bg-secondary hover:text-foreground'
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="size-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] px-1.5 py-0 uppercase font-semibold',
                          isActive && 'border-white/30 bg-white/15 text-white'
                        )}
                      >
                        Админ
                      </Badge>
                    </Link>
                  );
                })}
              </nav>
            </div>
          )}
        </div>
      </div>

      {/* Sidebar Footer */}
      <div className="pt-3 mt-3 border-t border-border/70 flex flex-col gap-2.5">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onNavigate?.();
            setIsPrinterSettingsOpen(true);
          }}
          className="w-full justify-start gap-2.5 h-10 rounded-xl"
        >
          <Printer className="size-4 text-primary shrink-0" />
          <span className="truncate">Сервер печати (IP)</span>
        </Button>

        {!isLoading && user ? (
          <div className="rounded-2xl bg-secondary/75 border border-border/70 p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar size="sm">
                  <AvatarFallback className="bg-primary/15 text-primary text-xs font-semibold">
                    {getInitials(user.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground truncate">
                    {user.name}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    {isAdmin ? (
                      <>
                        <ShieldAlert className="size-3 text-primary shrink-0" />
                        <span>Администратор</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="size-3 shrink-0" />
                        <span>Консультант</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <ThemeToggle className="shrink-0 rounded-xl" />
            </div>

            <div className="flex items-center gap-1.5">
              {!isAdmin && (
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="flex-1 h-8 text-xs justify-start text-muted-foreground hover:text-foreground"
                >
                  <Link href="/login?admin=1" onClick={onNavigate}>
                    <ShieldAlert data-icon="inline-start" />
                    Вход Админ
                  </Link>
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                className={cn(
                  'h-8 text-xs text-destructive hover:bg-destructive/12 hover:text-destructive',
                  isAdmin ? 'w-full justify-start' : 'px-2.5'
                )}
              >
                <LogOut data-icon="inline-start" />
                {isAdmin ? 'Выйти в консультанта' : 'Сброс'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <Button asChild size="sm" variant="outline" className="flex-1">
              <Link href="/login" onClick={onNavigate}>
                Войти
              </Link>
            </Button>
            <ThemeToggle />
          </div>
        )}
      </div>
    </>
  );

  return (
    <div className="ambient-mesh min-h-screen w-full text-foreground">
      <div className="mx-auto flex max-w-[1600px] flex-col lg:flex-row gap-3 lg:gap-4 p-3 md:p-4">
        {/* Desktop Floating Glass Sidebar */}
        <aside className="glass-panel sticky top-4 hidden h-[calc(100vh-2rem)] w-[268px] shrink-0 rounded-3xl p-3.5 lg:flex lg:flex-col justify-between">
          {renderSidebarBody()}
        </aside>

        {/* Mobile Floating Glass Top Header */}
        <header className="glass-panel sticky top-3 z-40 flex items-center justify-between rounded-2xl px-3 py-2 lg:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setIsMobileDrawerOpen(true)}
              aria-label="Открыть меню"
              className="rounded-xl shrink-0"
            >
              <Menu className="size-5" />
            </Button>
            <Link href="/products" className="flex items-center gap-2 min-w-0">
              <div className="size-8 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-xs shrink-0">
                <Store className="size-4" />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-sm leading-tight text-foreground block truncate">
                  <span className="text-primary">ALPAMIS</span> Market
                </span>
                <span className="text-[10px] text-muted-foreground flex items-center gap-1 leading-none">
                  <span className="inline-block size-1.5 rounded-full bg-emerald-500" />
                  {isAdmin ? 'Админ' : 'Консультант'}
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setIsPrinterSettingsOpen(true)}
              title="Настройки сервера печати (IP)"
              className="rounded-xl"
            >
              <Printer className="size-4" />
            </Button>
            <ThemeToggle className="size-8 rounded-xl" />
          </div>
        </header>

        {/* Main Content Workspace */}
        <main className="flex-1 min-w-0 pb-24 md:pb-4">
          {children}
        </main>
      </div>

      {/* Mobile Slide-Over Glass Drawer */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/35"
            onClick={() => setIsMobileDrawerOpen(false)}
          />
          <aside className="glass-panel fixed inset-y-0 left-0 z-50 w-[276px] max-w-[85vw] rounded-r-3xl p-4 flex flex-col justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setIsMobileDrawerOpen(false)}
              aria-label="Закрыть меню"
              className="absolute top-3.5 right-3.5 rounded-xl"
            >
              <X className="size-4" />
            </Button>
            {renderSidebarBody(() => setIsMobileDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* Mobile Bottom Glass Tab Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 glass-panel border-x-0 border-b-0 rounded-t-2xl">
        <div className="flex items-stretch justify-around safe-area-inset-bottom">
          {bottomNavItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== '/products' && pathname.startsWith(item.href));
            const Icon = item.icon;
            const isAdminItem = 'isAdminBadge' in item && item.isAdminBadge;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 py-2.5 min-h-[56px] text-xs font-medium transition-colors duration-150',
                  isActive ? 'text-primary' : 'text-muted-foreground'
                )}
              >
                <div className="relative">
                  <Icon
                    className={cn(
                      'size-5 transition-transform duration-150',
                      isActive && 'scale-110'
                    )}
                  />
                  {item.badge !== null && typeof item.badge === 'number' && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 flex items-center justify-center px-1 text-[9px] font-bold text-primary-foreground bg-primary rounded-full">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                  {isAdminItem && (
                    <span className="absolute -top-1 -right-2 size-2 bg-amber-500 rounded-full" />
                  )}
                </div>
                <span className="text-[10px] leading-tight truncate max-w-full px-1 text-center">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Printer Server IP Settings Modal */}
      <PrinterSettingsModal
        isOpen={isPrinterSettingsOpen}
        onClose={() => setIsPrinterSettingsOpen(false)}
      />
    </div>
  );
}
