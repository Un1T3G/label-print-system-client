'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useNegativeStockQuery,
  useZeroNegativeStockMutation,
} from '../hooks/use-inventory';
import { formatQty } from './InventoryStatusBadge';

interface NegativeStockModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NegativeStockModal({ isOpen, onClose }: NegativeStockModalProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [comment, setComment] = useState('Обнуление минусовых остатков');
  const [excludedBarcodes, setExcludedBarcodes] = useState<Set<string>>(() => new Set());
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [confirmProvideOpen, setConfirmProvideOpen] = useState(false);

  const { data, isLoading, isFetching, error, refetch } = useNegativeStockQuery(isOpen);
  const zeroMutation = useZeroNegativeStockMutation();

  const items = useMemo(() => data?.items ?? [], [data?.items]);

  const selectedItems = useMemo(
    () => items.filter((item) => !excludedBarcodes.has(item.barcode)),
    [items, excludedBarcodes]
  );

  const selectedSummary = useMemo(() => {
    let totalAmount = 0;
    for (const item of selectedItems) {
      totalAmount += Math.abs(item.stockQuantity) * item.arrivalCost;
    }
    return {
      count: selectedItems.length,
      totalAmount: Math.round(totalAmount),
    };
  }, [selectedItems]);

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return items;
    const q = searchQuery.toLowerCase().trim();
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const displayedItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit]
  );

  const toggleBarcode = (barcode: string) => {
    setExcludedBarcodes((prev) => {
      const next = new Set(prev);
      if (next.has(barcode)) {
        next.delete(barcode);
      } else {
        next.add(barcode);
      }
      return next;
    });
  };

  const handleToggleAllFiltered = () => {
    const allFilteredSelected = filteredItems.every((i) => !excludedBarcodes.has(i.barcode));
    setExcludedBarcodes((prev) => {
      const next = new Set(prev);
      for (const item of filteredItems) {
        if (allFilteredSelected) {
          next.add(item.barcode);
        } else {
          next.delete(item.barcode);
        }
      }
      return next;
    });
  };

  const handleAction = async (mode: 'session' | 'draft' | 'provide') => {
    if (selectedItems.length === 0) {
      toast.warning('Выберите хотя бы один товар');
      return;
    }

    try {
      const res = await zeroMutation.mutateAsync({
        mode,
        comment: comment.trim() || undefined,
        ...(excludedBarcodes.size > 0
          ? { barcodes: selectedItems.map((i) => i.barcode) }
          : {}),
      });

      setConfirmProvideOpen(false);
      onClose();
      toast.success(res.message);
      router.push(`/inventory/${res.session.id}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Ошибка обнуления остатков');
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && !zeroMutation.isPending && onClose()}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-amber-500" />
              Обнуление минусовых остатков (Оприходование)
            </DialogTitle>
            <DialogDescription>
              Загружает все товары U-Mag с остатком меньше 0 и создаёт оприходование ровно на величину минуса, чтобы вывести остаток в 0.
            </DialogDescription>
          </DialogHeader>

          {isLoading ? (
            <div className="space-y-3 py-6">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Сканируем склад U-Mag в поисках минусовых товаров...
              </div>
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-48 w-full rounded-lg" />
            </div>
          ) : error ? (
            <Alert variant="destructive">
              <ShieldAlert className="size-4" />
              <AlertTitle>Ошибка загрузки остатков</AlertTitle>
              <AlertDescription>
                {error instanceof Error ? error.message : 'Не удалось загрузить минусовые товары из U-Mag'}
              </AlertDescription>
            </Alert>
          ) : items.length === 0 ? (
            <Alert className="border-emerald-500/30 bg-emerald-500/10 my-4">
              <CheckCircle2 className="size-4 text-emerald-600" />
              <AlertTitle>Минусовых остатков нет</AlertTitle>
              <AlertDescription>
                Все товары на складе U-Mag имеют остаток 0 или больше.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="flex flex-col gap-3 min-h-0 flex-1 overflow-hidden">
              {/* Summary & Refresh */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center bg-muted/40 p-3 rounded-xl border border-border">
                <div>
                  <div className="text-xs text-muted-foreground">Найдено / выбрано</div>
                  <div className="text-base font-bold">
                    {selectedSummary.count} из {items.length} поз.
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Сумма оприходования (закуп.)</div>
                  <div className="text-base font-bold font-mono">
                    {selectedSummary.totalAmount.toLocaleString('ru-RU')} сум
                  </div>
                </div>
                <div className="flex sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isFetching || zeroMutation.isPending}
                    onClick={() => refetch()}
                  >
                    <RefreshCw className={isFetching ? 'animate-spin' : undefined} data-icon="inline-start" />
                    Обновить список
                  </Button>
                </div>
              </div>

              {/* Search & Comment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setVisibleLimit(100);
                    }}
                    placeholder="Поиск по названию или штрихкоду..."
                    className="pl-8 h-9 text-sm"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="neg-comment" className="text-xs shrink-0 text-muted-foreground">
                    Комментарий:
                  </Label>
                  <Input
                    id="neg-comment"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Комментарий для U-Mag"
                    className="h-9 text-sm"
                  />
                </div>
              </div>

              {/* Preview Table */}
              <div className="border border-border rounded-xl overflow-auto flex-1 min-h-[220px]">
                <Table>
                  <TableHeader className="sticky top-0 bg-background z-10 shadow-2xs">
                    <TableRow>
                      <TableHead className="w-10 text-center">
                        <input
                          type="checkbox"
                          checked={
                            filteredItems.length > 0 &&
                            filteredItems.every((i) => !excludedBarcodes.has(i.barcode))
                          }
                          onChange={handleToggleAllFiltered}
                          className="size-4 accent-primary cursor-pointer"
                          title="Выбрать / снять все отфильтрованные"
                        />
                      </TableHead>
                      <TableHead>Товар</TableHead>
                      <TableHead className="text-right">Сейчас в U-Mag</TableHead>
                      <TableHead className="text-right">Оприходуем</TableHead>
                      <TableHead className="text-right hidden sm:table-cell">Закуп. цена</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {displayedItems.map((item) => {
                      const isChecked = !excludedBarcodes.has(item.barcode);
                      const addQty = Math.round(Math.abs(item.stockQuantity) * 1000) / 1000;
                      return (
                        <TableRow key={item.barcode} className={!isChecked ? 'opacity-50' : undefined}>
                          <TableCell className="text-center">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleBarcode(item.barcode)}
                              className="size-4 accent-primary cursor-pointer"
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-sm leading-snug">{item.name}</div>
                            <div className="text-xs text-muted-foreground font-mono">
                              {item.barcode}
                            </div>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 font-mono">
                              {formatQty(item.stockQuantity, item.isWeight)} {item.measureUnit}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-mono">
                              +{formatQty(addQty, item.isWeight)} {item.measureUnit}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground hidden sm:table-cell whitespace-nowrap">
                            {item.arrivalCost.toLocaleString('ru-RU')} сум
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                {filteredItems.length > visibleLimit && (
                  <div className="p-3 text-center border-t border-border bg-muted/20">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setVisibleLimit((v) => v + 200)}
                    >
                      Показать ещё ({filteredItems.length - visibleLimit} осталось)
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              disabled={zeroMutation.isPending}
              className="sm:mr-auto"
            >
              Закрыть
            </Button>

            {items.length > 0 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={selectedItems.length === 0 || zeroMutation.isPending}
                  onClick={() => handleAction('session')}
                >
                  <ClipboardList data-icon="inline-start" />
                  Загрузить в инвентаризацию
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  disabled={selectedItems.length === 0 || zeroMutation.isPending}
                  onClick={() => handleAction('draft')}
                >
                  {zeroMutation.isPending ? (
                    <Loader2 className="animate-spin" data-icon="inline-start" />
                  ) : (
                    <Send data-icon="inline-start" />
                  )}
                  Черновик в U-Mag
                </Button>

                <Button
                  type="button"
                  disabled={selectedItems.length === 0 || zeroMutation.isPending}
                  onClick={() => setConfirmProvideOpen(true)}
                >
                  <CheckCircle2 data-icon="inline-start" />
                  Обнулить и провести в U-Mag
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Final confirmation for immediate provide */}
      <Dialog open={confirmProvideOpen} onOpenChange={setConfirmProvideOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Провести обнуление минусовых остатков?</DialogTitle>
            <DialogDescription>
              В U-Mag будет создано и сразу проведено оприходование по <strong>{selectedSummary.count}</strong> позициям на сумму{' '}
              <strong>{selectedSummary.totalAmount.toLocaleString('ru-RU')} сум</strong>. Все выбранные отрицательные остатки станут равны 0.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmProvideOpen(false)}
              disabled={zeroMutation.isPending}
            >
              Отмена
            </Button>
            <Button
              type="button"
              onClick={() => handleAction('provide')}
              disabled={zeroMutation.isPending}
            >
              {zeroMutation.isPending && (
                <Loader2 className="animate-spin" data-icon="inline-start" />
              )}
              Подтвердить и провести
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
