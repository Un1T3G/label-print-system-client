'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/features/auth';
import { BarcodeScannerPanel, useBarcodeScannerListener } from '@/features/products';
import { useDebounce } from '@/shared/lib/use-debounce';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/shared/ui';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Lock,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { lookupStockByBarcode } from '../api/client';
import {
  useDeleteInventoryItemMutation,
  useInventorySessionQuery,
  useInventorySettingsQuery,
  useRefreshInventoryStockMutation,
  useStockSearchQuery,
  useSubmitInventoryMutation,
  useUpdateInventorySessionMutation,
  useUpsertInventoryItemMutation,
} from '../hooks/use-inventory';
import type { InventoryItemDto, UmagStockProductDto } from '../types';
import { formatQty, InventoryStatusBadge } from './InventoryStatusBadge';

interface InventorySessionPageProps {
  sessionId: string;
}

type FilterTab = 'all' | 'surplus' | 'shortage' | 'matched';

export function InventorySessionPage({ sessionId }: InventorySessionPageProps) {
  const { isAdmin } = useAuth();
  const { data: settings, isLoading: isLoadingSettings } = useInventorySettingsQuery();
  const canAccess = isAdmin || Boolean(settings?.canAccess);

  const {
    data: sessionData,
    isLoading: isLoadingSession,
    error: sessionError,
  } = useInventorySessionQuery(sessionId, canAccess);

  const session = sessionData?.session;
  const isEditable = session?.status === 'IN_PROGRESS';

  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebounce(searchQuery, 300);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isLookingUpBarcode, setIsLookingUpBarcode] = useState(false);
  const [autoIncrementOnScan, setAutoIncrementOnScan] = useState(true);

  const [selectedProduct, setSelectedProduct] = useState<UmagStockProductDto | null>(null);
  const [qtyInput, setQtyInput] = useState('1');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [tableFilter, setTableFilter] = useState('');

  const [commentDraft, setCommentDraft] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [submitModalMode, setSubmitModalMode] = useState<'draft' | 'provide' | null>(null);

  const qtyInputRef = useRef<HTMLInputElement>(null);
  const lastHandledScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  const effectiveTitle = titleDraft ?? session?.title ?? '';
  const effectiveComment = commentDraft ?? session?.comment ?? '';

  const { data: stockSearchData, isFetching: isSearchingStock } = useStockSearchQuery(
    debouncedQuery,
    Boolean(isEditable && canAccess)
  );

  const upsertMutation = useUpsertInventoryItemMutation(sessionId);
  const deleteItemMutation = useDeleteInventoryItemMutation(sessionId);
  const updateSessionMutation = useUpdateInventorySessionMutation(sessionId);
  const refreshStockMutation = useRefreshInventoryStockMutation(sessionId);
  const submitMutation = useSubmitInventoryMutation(sessionId);

  const addProductQuantity = useCallback(
    async (
      product: UmagStockProductDto,
      qty: number,
      mode: 'add' | 'set' = 'add'
    ) => {
      try {
        const res = await upsertMutation.mutateAsync({
          barcode: product.barcode,
          productId: product.productId,
          name: product.name,
          measureUnit: product.measureUnit,
          isWeight: product.isWeight,
          expectedQty: product.stockQuantity,
          arrivalCost: product.arrivalCost,
          sellingPrice: product.sellingPrice,
          ...(mode === 'set' ? { setActualQty: qty } : { deltaQty: qty }),
        });

        const diffLabel =
          res.item.diffQty > 0
            ? `+${formatQty(res.item.diffQty, res.item.isWeight)}`
            : res.item.diffQty < 0
            ? formatQty(res.item.diffQty, res.item.isWeight)
            : '0';

        toast.success(
          `${res.item.name}: факт ${formatQty(res.item.actualQty, res.item.isWeight)} ${res.item.measureUnit}`,
          {
            description: `Остаток в U-Mag: ${formatQty(res.item.expectedQty, res.item.isWeight)} ${res.item.measureUnit} (разница: ${diffLabel})`,
          }
        );
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Не удалось сохранить товар');
      }
    },
    [upsertMutation]
  );

  const handleBarcodeScanned = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || !isEditable) return;

      const now = Date.now();
      if (
        lastHandledScanRef.current.code === code &&
        now - lastHandledScanRef.current.ts < 600
      ) {
        return;
      }
      lastHandledScanRef.current = { code, ts: now };

      setIsScannerOpen(false);
      setIsLookingUpBarcode(true);

      try {
        const { product } = await lookupStockByBarcode(code);
        if (!product) {
          toast.error(`Товар со штрихкодом ${code} не найден в U-Mag`);
          return;
        }

        setSearchQuery('');

        if (autoIncrementOnScan && !product.isWeight) {
          await addProductQuantity(product, 1, 'add');
          setSelectedProduct(product);
          setQtyInput('1');
        } else {
          setSelectedProduct(product);
          setQtyInput(product.isWeight ? '' : '1');
          setTimeout(() => {
            qtyInputRef.current?.focus();
            qtyInputRef.current?.select();
          }, 50);
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Ошибка поиска товара');
      } finally {
        setIsLookingUpBarcode(false);
      }
    },
    [addProductQuantity, autoIncrementOnScan, isEditable]
  );

  useBarcodeScannerListener({
    enabled: Boolean(isEditable && canAccess && !isScannerOpen && !submitModalMode),
    onScan: handleBarcodeScanned,
  });

  const handleSelectSearchResult = (product: UmagStockProductDto) => {
    setSearchQuery('');
    setSelectedProduct(product);
    setQtyInput(product.isWeight ? '' : '1');
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 50);
  };

  const handleManualQtySubmit = async (mode: 'add' | 'set') => {
    if (!selectedProduct) return;
    const normalized = Number(qtyInput.replace(',', '.'));
    if (Number.isNaN(normalized) || normalized < 0) {
      toast.warning('Введите корректное количество');
      return;
    }
    if (mode === 'add' && normalized === 0) {
      toast.warning('Количество для прибавления должно быть больше 0');
      return;
    }

    await addProductQuantity(selectedProduct, normalized, mode);
    if (!selectedProduct.isWeight) {
      setQtyInput('1');
    } else {
      setQtyInput('');
    }
  };

  const handleInlineActualChange = async (item: InventoryItemDto, rawVal: string) => {
    const parsed = Number(rawVal.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed < 0) return;
    if (Math.abs(parsed - item.actualQty) < 0.0001) return;

    try {
      await upsertMutation.mutateAsync({
        barcode: item.barcode,
        productId: item.productId,
        name: item.name,
        measureUnit: item.measureUnit,
        isWeight: item.isWeight,
        expectedQty: item.expectedQty,
        arrivalCost: item.arrivalCost,
        sellingPrice: item.sellingPrice,
        setActualQty: parsed,
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Ошибка обновления количества');
    }
  };

  const handleSaveMeta = async () => {
    if (!session || !isEditable) return;
    const nextTitle = effectiveTitle.trim() || session.title;
    const nextComment = effectiveComment.trim();
    if (nextTitle === session.title && nextComment === session.comment) {
      setTitleDraft(null);
      setCommentDraft(null);
      return;
    }
    try {
      await updateSessionMutation.mutateAsync({
        title: nextTitle,
        comment: nextComment,
      });
      setTitleDraft(null);
      setCommentDraft(null);
      toast.success('Данные инвентаризации обновлены');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Ошибка сохранения');
    }
  };

  const handleRefreshStock = async () => {
    try {
      await refreshStockMutation.mutateAsync();
      toast.success('Учётные остатки обновлены из U-Mag');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Не удалось обновить остатки');
    }
  };

  const handleConfirmSubmit = async () => {
    if (!submitModalMode) return;
    try {
      const res = await submitMutation.mutateAsync(submitModalMode);
      setSubmitModalMode(null);
      toast.success(res.message);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Ошибка отправки в U-Mag');
    }
  };

  const items = useMemo(() => session?.items ?? [], [session?.items]);

  const stats = useMemo(() => {
    let surplusItems = 0;
    let shortageItems = 0;
    let matchedItems = 0;
    let surplusSum = 0;
    let shortageSum = 0;

    for (const item of items) {
      if (item.diffQty > 0.0005) {
        surplusItems += 1;
        surplusSum += item.diffQty * item.arrivalCost;
      } else if (item.diffQty < -0.0005) {
        shortageItems += 1;
        shortageSum += Math.abs(item.diffQty) * item.arrivalCost;
      } else {
        matchedItems += 1;
      }
    }

    return {
      total: items.length,
      surplusItems,
      shortageItems,
      matchedItems,
      surplusSum,
      shortageSum,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filterTab === 'surplus' && item.diffQty <= 0.0005) return false;
      if (filterTab === 'shortage' && item.diffQty >= -0.0005) return false;
      if (filterTab === 'matched' && Math.abs(item.diffQty) > 0.0005) return false;

      if (tableFilter.trim()) {
        const q = tableFilter.toLowerCase().trim();
        return (
          item.name.toLowerCase().includes(q) ||
          item.barcode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, filterTab, tableFilter]);

  const existingSelectedItem = selectedProduct
    ? items.find((i) => i.barcode === selectedProduct.barcode)
    : undefined;

  if (isLoadingSettings || (canAccess && isLoadingSession)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (!canAccess) {
    return (
      <Card className="max-w-xl mx-auto mt-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="size-5 text-muted-foreground" />
            Доступ к инвентаризации закрыт
          </CardTitle>
          <CardDescription>
            Администратор отключил проведение инвентаризации для консультантов.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (sessionError || !session) {
    return (
      <div className="space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link href="/inventory">
            <ArrowLeft data-icon="inline-start" />
            К списку инвентаризаций
          </Link>
        </Button>
        <Alert variant="destructive">
          <ShieldAlert className="size-4" />
          <AlertTitle>Ошибка</AlertTitle>
          <AlertDescription>
            {sessionError instanceof Error ? sessionError.message : 'Инвентаризация не найдена'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const searchResults = stockSearchData?.items || [];

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-2 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="-ml-2">
              <Link href="/inventory">
                <ArrowLeft data-icon="inline-start" />
                Назад
              </Link>
            </Button>
            <InventoryStatusBadge status={session.status} />
            <span className="text-xs text-muted-foreground">
              Создал: <strong className="text-foreground">{session.createdByName}</strong>
            </span>
          </div>

          {isEditable ? (
            <div className="grid sm:grid-cols-2 gap-2.5 max-w-3xl">
              <Input
                value={effectiveTitle}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={handleSaveMeta}
                placeholder="Название инвентаризации"
                className="font-semibold text-base"
              />
              <Input
                value={effectiveComment}
                onChange={(e) => setCommentDraft(e.target.value)}
                onBlur={handleSaveMeta}
                placeholder="Комментарий (уйдёт в документы U-Mag)"
                className="text-sm"
              />
            </div>
          ) : (
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                <ClipboardCheck className="size-6 text-primary shrink-0" />
                {session.title}
              </h1>
              {session.comment && (
                <p className="text-sm text-muted-foreground mt-1">
                  Комментарий: {session.comment}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isEditable && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRefreshStock}
                disabled={refreshStockMutation.isPending || items.length === 0}
              >
                <RefreshCw
                  className={refreshStockMutation.isPending ? 'animate-spin' : undefined}
                  data-icon="inline-start"
                />
                Обновить остатки U-Mag
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSubmitModalMode('draft')}
                disabled={items.length === 0 || submitMutation.isPending}
              >
                <Send data-icon="inline-start" />
                Черновики в U-Mag
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={() => setSubmitModalMode('provide')}
                disabled={items.length === 0 || submitMutation.isPending}
              >
                <CheckCircle2 data-icon="inline-start" />
                Провести в U-Mag
              </Button>
            </>
          )}

          {session.status === 'DRAFT_SENT' && (
            <Button
              type="button"
              size="sm"
              onClick={() => setSubmitModalMode('provide')}
              disabled={submitMutation.isPending}
            >
              <CheckCircle2 data-icon="inline-start" />
              Провести черновики в U-Mag
            </Button>
          )}
        </div>
      </div>

      {/* Linked U-Mag Documents Banner */}
      {(session.umagDebitId || session.umagDecomId) && (
        <Alert className="border-primary/30 bg-primary/5">
          <ClipboardCheck className="size-4 text-primary" />
          <AlertTitle>Связанные документы в U-Mag</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3 mt-1">
            {session.umagDebitId && (
              <Badge variant="secondary" className="font-mono">
                Оприходование №{session.umagDebitId} — {session.umagDebitState === 'PRV' ? 'Проведён' : 'Черновик'}
              </Badge>
            )}
            {session.umagDecomId && (
              <Badge variant="secondary" className="font-mono">
                Списание №{session.umagDecomId} — {session.umagDecomState === 'PRV' ? 'Проведён' : 'Черновик'}
              </Badge>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Scanner & Search Workspace */}
      {isEditable && (
        <Card className="overflow-visible relative z-30">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <ScanBarcode className="size-4 text-primary" />
                  Сканирование и подсчёт товаров
                </CardTitle>
                <CardDescription className="text-xs">
                  Повторное сканирование того же товара прибавляет количество к уже посчитанному.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  id="auto-plus-one"
                  checked={autoIncrementOnScan}
                  onCheckedChange={setAutoIncrementOnScan}
                />
                <Label htmlFor="auto-plus-one" className="text-xs cursor-pointer">
                  Авто +1 при скане (шт.)
                </Label>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 overflow-visible">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
                <Input
                  data-inventory-search="true"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchQuery.trim()) {
                      e.preventDefault();
                      handleBarcodeScanned(searchQuery);
                    }
                  }}
                  placeholder="Сканируйте штрихкод или введите название / PLU товара..."
                  className="pl-9 pr-16"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {(isLookingUpBarcode || isSearchingStock) && (
                    <Loader2 className="size-4 animate-spin text-muted-foreground mr-1" />
                  )}
                  {searchQuery && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setSearchQuery('')}
                    >
                      <X className="size-3.5" />
                    </Button>
                  )}
                </div>

                {/* Live Search Dropdown */}
                {searchQuery.trim().length >= 2 && searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-popover border border-border rounded-xl shadow-lg max-h-80 overflow-y-auto z-50 divide-y divide-border">
                    {searchResults.map((product) => (
                      <button
                        key={product.barcode}
                        type="button"
                        onClick={() => handleSelectSearchResult(product)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-muted/70 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate flex items-center gap-2">
                            {product.name}
                            {product.isWeight && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                Весовой
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground font-mono mt-0.5">
                            Штрихкод: {product.barcode}
                            {product.aliases.length > 0 && ` • PLU: ${product.aliases.join(', ')}`}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold">
                            Остаток: {formatQty(product.stockQuantity, product.isWeight)} {product.measureUnit}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Закуп: {product.arrivalCost.toLocaleString('ru-RU')} сум
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Button
                type="button"
                variant={isScannerOpen ? 'secondary' : 'outline'}
                onClick={() => setIsScannerOpen((v) => !v)}
                className="shrink-0"
              >
                <Camera data-icon="inline-start" />
                {isScannerOpen ? 'Скрыть камеру' : 'Камера'}
              </Button>
            </div>

            {isScannerOpen && (
              <div className="relative">
                <BarcodeScannerPanel
                  isOpen={isScannerOpen}
                  onClose={() => setIsScannerOpen(false)}
                  onScan={handleBarcodeScanned}
                />
              </div>
            )}

            {/* Selected Product Quick Entry Panel */}
            {selectedProduct && (
              <div className="p-3.5 rounded-xl border border-primary/25 bg-primary/5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm">{selectedProduct.name}</span>
                    <Badge variant="outline" className="font-mono text-xs">
                      {selectedProduct.barcode}
                    </Badge>
                    {selectedProduct.isWeight && (
                      <Badge variant="secondary" className="text-xs">
                        Весовой ({selectedProduct.measureUnit})
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="text-foreground">
                      Текущий остаток в U-Mag:{' '}
                      <strong className="text-primary font-bold">
                        {formatQty(selectedProduct.stockQuantity, selectedProduct.isWeight)} {selectedProduct.measureUnit}
                      </strong>
                    </span>
                    {existingSelectedItem && (
                      <span className="text-muted-foreground">
                        Уже посчитано:{' '}
                        <strong className="text-foreground">
                          {formatQty(existingSelectedItem.actualQty, existingSelectedItem.isWeight)}{' '}
                          {existingSelectedItem.measureUnit}
                        </strong>
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      Закуп. цена: {selectedProduct.arrivalCost.toLocaleString('ru-RU')} сум
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <Input
                      ref={qtyInputRef}
                      type="number"
                      step={selectedProduct.isWeight ? '0.001' : '1'}
                      min="0"
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleManualQtySubmit('add');
                        }
                      }}
                      placeholder={selectedProduct.isWeight ? '0.000' : '1'}
                      className="w-28 font-mono text-right"
                    />
                    <span className="text-xs text-muted-foreground w-7">
                      {selectedProduct.measureUnit}
                    </span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={upsertMutation.isPending}
                    onClick={() => handleManualQtySubmit('add')}
                    title="Прибавить к уже введённому количеству"
                  >
                    <Plus data-icon="inline-start" />
                    Прибавить
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={upsertMutation.isPending}
                    onClick={() => handleManualQtySubmit('set')}
                    title="Установить точный итоговый остаток"
                  >
                    = Установить
                  </Button>

                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => setSelectedProduct(null)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-3.5">
            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Package className="size-3.5" />
              Всего позиций
            </div>
            <div className="text-2xl font-bold mt-1">{stats.total}</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5">
            <div className="text-xs text-muted-foreground flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-slate-500" />
              Совпадают
            </div>
            <div className="text-2xl font-bold mt-1">{stats.matchedItems}</div>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/20">
          <CardContent className="p-3.5">
            <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 font-medium">
              <TrendingUp className="size-3.5" />
              Излишки → Оприходование
            </div>
            <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
              {stats.surplusItems}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              {Math.round(stats.surplusSum).toLocaleString('ru-RU')} сум
            </div>
          </CardContent>
        </Card>

        <Card className="border-rose-500/20">
          <CardContent className="p-3.5">
            <div className="text-xs text-rose-700 dark:text-rose-400 flex items-center gap-1.5 font-medium">
              <TrendingDown className="size-3.5" />
              Недостачи → Списание
            </div>
            <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1">
              {stats.shortageItems}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              {Math.round(stats.shortageSum).toLocaleString('ru-RU')} сум
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Items Table */}
      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as FilterTab)}>
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="all">Все ({stats.total})</TabsTrigger>
              <TabsTrigger value="surplus">Излишки ({stats.surplusItems})</TabsTrigger>
              <TabsTrigger value="shortage">Недостачи ({stats.shortageItems})</TabsTrigger>
              <TabsTrigger value="matched">Совпадают ({stats.matchedItems})</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              placeholder="Фильтр по таблице..."
              className="pl-8 h-8 text-xs"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              {items.length === 0
                ? 'Начните сканирование товаров, чтобы добавить их в инвентаризацию.'
                : 'Нет позиций по выбранному фильтру.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Товар</TableHead>
                    <TableHead className="text-right">В U-Mag</TableHead>
                    <TableHead className="text-center">Факт</TableHead>
                    <TableHead className="text-right">Расхождение</TableHead>
                    <TableHead className="text-right hidden md:table-cell">Закуп. цена</TableHead>
                    {isEditable && <TableHead className="w-10" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => {
                    const isSurplus = item.diffQty > 0.0005;
                    const isShortage = item.diffQty < -0.0005;

                    return (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="font-medium text-sm leading-snug">{item.name}</div>
                          <div className="text-xs text-muted-foreground font-mono mt-0.5 flex items-center gap-2">
                            <span>{item.barcode}</span>
                            {item.isWeight && (
                              <Badge variant="outline" className="text-[10px] px-1 py-0">
                                {item.measureUnit}
                              </Badge>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="text-right font-mono text-sm whitespace-nowrap">
                          {formatQty(item.expectedQty, item.isWeight)} {item.measureUnit}
                        </TableCell>

                        <TableCell>
                          {isEditable ? (
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-xs"
                                disabled={upsertMutation.isPending || item.actualQty <= 0}
                                onClick={() => {
                                  const step = item.isWeight ? 0.1 : 1;
                                  const next = Math.max(0, Math.round((item.actualQty - step) * 1000) / 1000);
                                  handleInlineActualChange(item, String(next));
                                }}
                              >
                                <Minus className="size-3" />
                              </Button>

                              <Input
                                key={`${item.id}-${item.actualQty}`}
                                type="number"
                                step={item.isWeight ? '0.001' : '1'}
                                min="0"
                                defaultValue={item.actualQty}
                                onBlur={(e) => handleInlineActualChange(item, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                className="w-20 h-7 text-center font-mono text-sm px-1.5"
                              />

                              <Button
                                type="button"
                                variant="outline"
                                size="icon-xs"
                                disabled={upsertMutation.isPending}
                                onClick={() => {
                                  const step = item.isWeight ? 0.1 : 1;
                                  const next = Math.round((item.actualQty + step) * 1000) / 1000;
                                  handleInlineActualChange(item, String(next));
                                }}
                              >
                                <Plus className="size-3" />
                              </Button>
                            </div>
                          ) : (
                            <div className="text-center font-mono text-sm font-semibold">
                              {formatQty(item.actualQty, item.isWeight)} {item.measureUnit}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="text-right whitespace-nowrap">
                          {isSurplus ? (
                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-mono">
                              +{formatQty(item.diffQty, item.isWeight)} → Оприх.
                            </Badge>
                          ) : isShortage ? (
                            <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 font-mono">
                              {formatQty(item.diffQty, item.isWeight)} → Спис.
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground font-mono">
                              0
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="text-right font-mono text-xs text-muted-foreground hidden md:table-cell whitespace-nowrap">
                          {item.arrivalCost.toLocaleString('ru-RU')} сум
                        </TableCell>

                        {isEditable && (
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="text-muted-foreground hover:text-destructive"
                              disabled={deleteItemMutation.isPending}
                              onClick={() => deleteItemMutation.mutate(item.id)}
                              title="Удалить позицию"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Confirm Submit Dialog */}
      <Dialog
        open={Boolean(submitModalMode)}
        onOpenChange={(open) => !open && setSubmitModalMode(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {submitModalMode === 'provide'
                ? 'Провести инвентаризацию в U-Mag?'
                : 'Сохранить черновики в U-Mag?'}
            </DialogTitle>
            <DialogDescription>
              {submitModalMode === 'provide'
                ? 'В U-Mag будут созданы и сразу проведены документы по расхождениям — остатки на складе обновятся немедленно.'
                : 'В U-Mag будут созданы черновики (остатки на складе пока не изменятся). Позже вы сможете провести их прямо отсюда или из U-Mag.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 py-2 text-sm">
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
              <span className="font-medium text-emerald-800 dark:text-emerald-300">
                В Оприходование (излишки):
              </span>
              <strong className="font-mono">
                {stats.surplusItems} поз. ({Math.round(stats.surplusSum).toLocaleString('ru-RU')} сум)
              </strong>
            </div>

            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-between">
              <span className="font-medium text-rose-800 dark:text-rose-300">
                В Списание (недостачи):
              </span>
              <strong className="font-mono">
                {stats.shortageItems} поз. ({Math.round(stats.shortageSum).toLocaleString('ru-RU')} сум)
              </strong>
            </div>

            <div className="text-xs text-muted-foreground">
              Совпадающих позиций: {stats.matchedItems} (документы по ним не создаются).
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSubmitModalMode(null)}
              disabled={submitMutation.isPending}
            >
              Отмена
            </Button>
            <Button
              type="button"
              onClick={handleConfirmSubmit}
              disabled={submitMutation.isPending}
            >
              {submitMutation.isPending && (
                <Loader2 className="animate-spin" data-icon="inline-start" />
              )}
              {submitModalMode === 'provide' ? 'Подтвердить и провести' : 'Создать черновики'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
