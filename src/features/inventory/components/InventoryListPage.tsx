'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Skeleton,
  Switch,
} from '@/shared/ui';
import {
  ClipboardCheck,
  Plus,
  ShieldAlert,
  Lock,
  Trash2,
  ArrowRight,
  Package,
  TrendingUp,
  TrendingDown,
  Loader2,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useCreateInventorySessionMutation,
  useDeleteInventorySessionMutation,
  useInventorySessionsQuery,
  useInventorySettingsQuery,
  useToggleConsultantInventoryMutation,
} from '../hooks/use-inventory';
import { InventoryStatusBadge } from './InventoryStatusBadge';
import { NegativeStockModal } from './NegativeStockModal';

export function InventoryListPage() {
  const router = useRouter();
  const { isAdmin } = useAuth();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isNegativeModalOpen, setIsNegativeModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newComment, setNewComment] = useState('');

  const {
    data: settings,
    isLoading: isLoadingSettings,
  } = useInventorySettingsQuery();

  const canAccess = isAdmin || Boolean(settings?.canAccess);

  const {
    data: sessionsData,
    isLoading: isLoadingSessions,
    error: sessionsError,
  } = useInventorySessionsQuery(canAccess);

  const toggleMutation = useToggleConsultantInventoryMutation();
  const createMutation = useCreateInventorySessionMutation();
  const deleteMutation = useDeleteInventorySessionMutation();

  const handleToggleConsultantAccess = async (checked: boolean) => {
    try {
      await toggleMutation.mutateAsync(checked);
      toast.success(
        checked
          ? 'Доступ к инвентаризации открыт для консультантов'
          : 'Доступ к инвентаризации для консультантов отключён'
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Ошибка изменения прав доступа');
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createMutation.mutateAsync({
        title: newTitle.trim() || undefined,
        comment: newComment.trim() || undefined,
      });
      setIsCreateOpen(false);
      setNewTitle('');
      setNewComment('');
      toast.success('Сессия инвентаризации создана');
      router.push(`/inventory/${res.session.id}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Не удалось создать инвентаризацию');
    }
  };

  const handleDeleteSession = async (id: string, title: string) => {
    if (!window.confirm(`Удалить инвентаризацию «${title}» из локальной истории?`)) {
      return;
    }
    try {
      await deleteMutation.mutateAsync(id);
      toast.success('Инвентаризация удалена');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Ошибка удаления');
    }
  };

  if (isLoadingSettings) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (!canAccess) {
    return (
      <Card className="max-w-xl mx-auto mt-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Lock className="size-5 text-muted-foreground" />
            Доступ к инвентаризации закрыт
          </CardTitle>
          <CardDescription>
            Администратор временно отключил проведение инвентаризации для консультантов.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert>
            <ShieldAlert className="size-4" />
            <AlertTitle>Требуется разрешение администратора</AlertTitle>
            <AlertDescription>
              Попросите администратора включить доступ к инвентаризации в настройках или войдите под учётной записью администратора.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  const sessions = sessionsData?.sessions || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <ClipboardCheck className="size-6 text-primary" />
            Инвентаризация
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Подсчёт фактических остатков с автоматическим оприходованием излишков и списанием недостач в U-Mag.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsNegativeModalOpen(true)}
            className="h-10 sm:h-9 text-xs sm:text-sm px-2.5 sm:px-3"
          >
            <AlertTriangle className="text-amber-500 shrink-0" data-icon="inline-start" />
            <span className="truncate">Минусы в 0</span>
          </Button>
          <Button
            onClick={() => setIsCreateOpen(true)}
            className="h-10 sm:h-9 text-xs sm:text-sm px-2.5 sm:px-3"
          >
            <Plus className="shrink-0" data-icon="inline-start" />
            <span className="truncate">Новая</span>
          </Button>
        </div>
      </div>

      {/* Admin Access Control Card */}
      {isAdmin && (
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <UserCheck className="size-5" />
              </div>
              <div>
                <div className="font-semibold text-sm flex items-center gap-2">
                  Доступ консультантов к инвентаризации
                  <Badge variant={settings?.consultantEnabled ? 'default' : 'outline'} className="text-[11px]">
                    {settings?.consultantEnabled ? 'Включено' : 'Отключено'}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Когда включено, консультанты видят раздел «Инвентаризация», могут сканировать остатки и отправлять документы в U-Mag. Вы можете отключить доступ в любой момент.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Label htmlFor="consultant-inventory-switch" className="text-xs font-medium cursor-pointer">
                {settings?.consultantEnabled ? 'Разрешено' : 'Запрещено'}
              </Label>
              <Switch
                id="consultant-inventory-switch"
                checked={Boolean(settings?.consultantEnabled)}
                disabled={toggleMutation.isPending}
                onCheckedChange={handleToggleConsultantAccess}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Sessions Error */}
      {sessionsError && (
        <Alert variant="destructive">
          <ShieldAlert className="size-4" />
          <AlertTitle>Ошибка загрузки</AlertTitle>
          <AlertDescription>
            {sessionsError instanceof Error ? sessionsError.message : 'Не удалось загрузить список инвентаризаций'}
          </AlertDescription>
        </Alert>
      )}

      {/* Sessions List */}
      {isLoadingSessions ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : sessions.length === 0 ? (
        <Card>
          <CardContent className="py-12 flex flex-col items-center justify-center text-center">
            <ClipboardCheck className="size-10 text-muted-foreground/40 mb-3" />
            <h3 className="font-semibold text-base">Инвентаризаций пока нет</h3>
            <p className="text-sm text-muted-foreground max-w-md mt-1 mb-4">
              Создайте новую инвентаризацию, отсканируйте товары и введите фактические остатки — система сама разделит излишки и недостачи для U-Mag.
            </p>
            <Button onClick={() => setIsCreateOpen(true)}>
              <Plus data-icon="inline-start" />
              Начать первую инвентаризацию
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {sessions.map((session) => {
            const canDelete = session.status === 'IN_PROGRESS' || isAdmin;
            return (
              <Card key={session.id} className="hover:border-primary/40 transition-colors">
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/inventory/${session.id}`}
                        className="font-semibold text-base hover:text-primary transition-colors truncate"
                      >
                        {session.title}
                      </Link>
                      <InventoryStatusBadge status={session.status} />
                    </div>

                    {session.comment && (
                      <p className="text-xs text-muted-foreground line-clamp-1">
                        Комментарий: {session.comment}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Создал: <strong className="text-foreground">{session.createdByName}</strong></span>
                      <span>
                        {new Date(session.createdAt).toLocaleString('ru-RU', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Package className="size-3.5" />
                        Позиций: <strong className="text-foreground">{session.itemsCount}</strong>
                      </span>
                      {session.surplusCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <TrendingUp className="size-3.5" />
                          Излишки: {session.surplusCount}
                        </span>
                      )}
                      {session.shortageCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                          <TrendingDown className="size-3.5" />
                          Недостачи: {session.shortageCount}
                        </span>
                      )}
                    </div>

                    {(session.umagDebitId || session.umagDecomId) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {session.umagDebitId && (
                          <Badge variant="outline" className="text-[11px] font-mono">
                            Оприходование №{session.umagDebitId} ({session.umagDebitState === 'PRV' ? 'Проведено' : 'Черновик'})
                          </Badge>
                        )}
                        {session.umagDecomId && (
                          <Badge variant="outline" className="text-[11px] font-mono">
                            Списание №{session.umagDecomId} ({session.umagDecomState === 'PRV' ? 'Проведено' : 'Черновик'})
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-border/60">
                    {canDelete && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-10 sm:size-8 text-muted-foreground hover:text-destructive shrink-0"
                        disabled={deleteMutation.isPending}
                        onClick={() => handleDeleteSession(session.id, session.title)}
                        title="Удалить инвентаризацию"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}

                    <Button
                      asChild
                      size="sm"
                      variant={session.status === 'IN_PROGRESS' ? 'default' : 'outline'}
                      className="flex-1 sm:flex-initial h-10 sm:h-8"
                    >
                      <Link href={`/inventory/${session.id}`}>
                        {session.status === 'IN_PROGRESS' ? 'Продолжить' : 'Открыть'}
                        <ArrowRight data-icon="inline-end" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent>
          <form onSubmit={handleCreateSession}>
            <DialogHeader>
              <DialogTitle>Новая инвентаризация</DialogTitle>
              <DialogDescription>
                Укажите название и комментарий — комментарий автоматически попадёт в документы оприходования и списания в U-Mag.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="inv-title">Название (необязательно)</Label>
                <Input
                  id="inv-title"
                  placeholder="Например: Ночная ревизия напитков"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="inv-comment">Комментарий для U-Mag (необязательно)</Label>
                <Input
                  id="inv-comment"
                  placeholder="Например: Полка №3 и склад"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending && <Loader2 className="animate-spin" data-icon="inline-start" />}
                Создать и начать сканирование
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Negative Stock Zeroing Modal */}
      <NegativeStockModal
        isOpen={isNegativeModalOpen}
        onClose={() => setIsNegativeModalOpen(false)}
      />
    </div>
  );
}
