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
  Pencil,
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
  const [isEditingMobileMeta, setIsEditingMobileMeta] = useState(false);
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
    <div className="space-y-4 sm:space-y-5 pb-20 sm:pb-0">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 sm:gap-4">
        <div className="space-y-2 flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="ghost" size="sm" className="-ml-2 h-8 px-2">
                <Link href="/inventory">
                  <ArrowLeft data-icon="inline-start" />
                  Назад
                </Link>
              </Button>
              <InventoryStatusBadge status={session.status} />
              <span className="text-xs text-muted-foreground hidden sm:inline">
                Создал: <strong className="text-foreground">{session.createdByName}</strong>
              </span>
            </div>

            {isEditable && (
              <div className="flex sm:hidden items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={handleRefreshStock}
                  disabled={refreshStockMutation.isPending || items.length === 0}
                  title="Обновить остатки U-Mag"
                >
                  <RefreshCw className={refreshStockMutation.isPending ? 'animate-spin size-4' : 'size-4'} />
                </Button>
                <Button
                  type="button"
                  variant={isEditingMobileMeta ? 'secondary' : 'ghost'}
                  size="icon-sm"
                  onClick={() => setIsEditingMobileMeta((v) => !v)}
                  title="Изменить название и комментарий"
                >
                  <Pencil className="size-4" />
                </Button>
              </div>
            )}
          </div>

          {isEditable ? (
            <>
              {/* Mobile compact title & optional collapsible inputs */}
              <div className="sm:hidden space-y-2">
                {!isEditingMobileMeta ? (
                  <div
                    onClick={() => setIsEditingMobileMeta(true)}
                    className="cursor-pointer rounded-lg border border-transparent active:bg-muted/40"
                  >
                    <h1 className="text-lg font-bold tracking-tight leading-snug">
                      {effectiveTitle}
                    </h1>
                    {effectiveComment ? (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                        {effectiveComment}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground/70 mt-0.5">
                        Нажмите на карандаш, чтобы добавить комментарий для U-Mag
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 p-2.5 rounded-xl border border-border bg-muted/30">
                    <Input
                      value={effectiveTitle}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onBlur={handleSaveMeta}
                      placeholder="Название инвентаризации"
                      className="h-10 font-semibold text-base"
                    />
                    <Input
                      value={effectiveComment}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      onBlur={handleSaveMeta}
                      placeholder="Комментарий (уйдёт в документы U-Mag)"
                      className="h-10 text-base"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="w-full h-9"
                      onClick={async () => {
                        await handleSaveMeta();
                        setIsEditingMobileMeta(false);
                      }}
                    >
                      Готово
                    </Button>
                  </div>
                )}
              </div>

              {/* Desktop inline inputs */}
              <div className="hidden sm:grid sm:grid-cols-2 gap-2.5 max-w-3xl">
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
            </>
          ) : (
            <div>
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                <ClipboardCheck className="size-5 sm:size-6 text-primary shrink-0" />
                {session.title}
              </h1>
              {session.comment && (
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  Комментарий: {session.comment}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Desktop Action Buttons (mobile uses sticky bottom action bar) */}
        <div className="hidden sm:flex flex-wrap items-center gap-2 shrink-0">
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
          <CardHeader className="p-3.5 sm:p-6 pb-2.5 sm:pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <CardTitle className="text-sm sm:text-base flex items-center gap-2">
                  <ScanBarcode className="size-4 text-primary" />
                  Сканирование и подсчёт
                </CardTitle>
                <CardDescription className="text-xs hidden sm:block">
                  Повторное сканирование того же товара прибавляет количество к уже посчитанному.
                </CardDescription>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 bg-muted/40 sm:bg-transparent px-2.5 py-1.5 sm:p-0 rounded-lg">
                <Label htmlFor="auto-plus-one" className="text-xs cursor-pointer">
                  Авто +1 при скане (шт.)
                </Label>
                <Switch
                  id="auto-plus-one"
                  checked={autoIncrementOnScan}
                  onCheckedChange={setAutoIncrementOnScan}
                />
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-3.5 sm:p-6 pt-0 sm:pt-0 space-y-3 sm:space-y-4 overflow-visible">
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
                  placeholder="Штрихкод, название или PLU..."
                  className="pl-9 pr-16 h-11 sm:h-9 text-base sm:text-sm"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {(isLookingUpBarcode || isSearchingStock) && (
                    <Loader2 className="size-4 animate-spin text-muted-foreground mr-1" />
                  )}
                  {searchQuery && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setSearchQuery('')}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </div>

                {/* Live Search Dropdown */}
                {searchQuery.trim().length >= 2 && searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-popover border border-border rounded-xl shadow-lg max-h-[55vh] sm:max-h-80 overflow-y-auto z-50 divide-y divide-border">
                    {searchResults.map((product) => (
                      <button
                        key={product.barcode}
                        type="button"
                        onClick={() => handleSelectSearchResult(product)}
                        className="w-full text-left px-3.5 py-3 sm:py-2.5 hover:bg-muted/70 active:bg-muted transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-sm leading-snug flex flex-wrap items-center gap-1.5">
                            <span className="line-clamp-2">{product.name}</span>
                            {product.isWeight && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                Весовой
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground font-mono mt-0.5">
                            {product.barcode}
                            {product.aliases.length > 0 && ` • PLU: ${product.aliases.join(', ')}`}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold">
                            {formatQty(product.stockQuantity, product.isWeight)} {product.measureUnit}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {product.arrivalCost.toLocaleString('ru-RU')} сум
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Button
                type="button"
                variant={isScannerOpen ? 'secondary' : 'default'}
                onClick={() => setIsScannerOpen((v) => !v)}
                className="h-11 sm:h-9 w-full sm:w-auto shrink-0 text-sm font-medium"
              >
                <Camera data-icon="inline-start" />
                {isScannerOpen ? 'Скрыть камеру' : 'Сканировать камерой'}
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
              <div className="p-3.5 rounded-xl border border-primary/30 bg-primary/5 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-sm leading-snug">{selectedProduct.name}</span>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {selectedProduct.barcode}
                      </Badge>
                      {selectedProduct.isWeight && (
                        <Badge variant="secondary" className="text-[11px]">
                          {selectedProduct.measureUnit}
                        </Badge>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="md:hidden shrink-0 -mt-1 -mr-1"
                      onClick={() => setSelectedProduct(null)}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="text-foreground">
                      В U-Mag:{' '}
                      <strong className="text-primary font-bold">
                        {formatQty(selectedProduct.stockQuantity, selectedProduct.isWeight)} {selectedProduct.measureUnit}
                      </strong>
                    </span>
                    {existingSelectedItem && (
                      <span className="text-muted-foreground">
                        Посчитано:{' '}
                        <strong className="text-foreground">
                          {formatQty(existingSelectedItem.actualQty, existingSelectedItem.isWeight)}{' '}
                          {existingSelectedItem.measureUnit}
                        </strong>
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      Закуп: {selectedProduct.arrivalCost.toLocaleString('ru-RU')} сум
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <Input
                      ref={qtyInputRef}
                      type="number"
                      inputMode="decimal"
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
                      className="flex-1 sm:w-28 h-11 sm:h-9 font-mono text-base sm:text-sm text-center sm:text-right font-semibold"
                    />
                    <span className="text-xs font-medium text-muted-foreground w-8">
                      {selectedProduct.measureUnit}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="h-11 sm:h-9"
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
                      className="h-11 sm:h-9"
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
                      className="hidden md:inline-flex"
                      onClick={() => setSelectedProduct(null)}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <Card>
          <CardContent className="p-2.5 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center gap-1.5">
              <Package className="size-3.5 shrink-0" />
              Всего позиций
            </div>
            <div className="text-lg sm:text-2xl font-bold mt-0.5 sm:mt-1">{stats.total}</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-2.5 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-slate-500 shrink-0" />
              Совпадают
            </div>
            <div className="text-lg sm:text-2xl font-bold mt-0.5 sm:mt-1">{stats.matchedItems}</div>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/20">
          <CardContent className="p-2.5 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 font-medium">
              <TrendingUp className="size-3.5 shrink-0" />
              <span className="truncate">Излишки → Оприх.</span>
            </div>
            <div className="text-lg sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 sm:mt-1">
              {stats.surplusItems}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
              {Math.round(stats.surplusSum).toLocaleString('ru-RU')} сум
            </div>
          </CardContent>
        </Card>

        <Card className="border-rose-500/20">
          <CardContent className="p-2.5 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-rose-700 dark:text-rose-400 flex items-center gap-1.5 font-medium">
              <TrendingDown className="size-3.5 shrink-0" />
              <span className="truncate">Недостачи → Спис.</span>
            </div>
            <div className="text-lg sm:text-2xl font-bold text-rose-700 dark:text-rose-400 mt-0.5 sm:mt-1">
              {stats.shortageItems}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
              {Math.round(stats.shortageSum).toLocaleString('ru-RU')} сум
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Items List / Table */}
      <Card>
        <CardHeader className="p-3 sm:p-6 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as FilterTab)} className="w-full sm:w-auto">
            <TabsList className="w-full sm:w-auto overflow-x-auto flex-nowrap justify-start h-auto p-1">
              <TabsTrigger value="all" className="text-xs px-2.5 py-1.5 shrink-0">
                Все ({stats.total})
              </TabsTrigger>
              <TabsTrigger value="surplus" className="text-xs px-2.5 py-1.5 shrink-0">
                Излишки ({stats.surplusItems})
              </TabsTrigger>
              <TabsTrigger value="shortage" className="text-xs px-2.5 py-1.5 shrink-0">
                Недостачи ({stats.shortageItems})
              </TabsTrigger>
              <TabsTrigger value="matched" className="text-xs px-2.5 py-1.5 shrink-0">
                Совпадают ({stats.matchedItems})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              placeholder="Фильтр по списку..."
              className="pl-8 h-9 sm:h-8 text-base sm:text-xs"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredItems.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-muted-foreground">
              {items.length === 0
                ? 'Начните сканирование товаров, чтобы добавить их в инвентаризацию.'
                : 'Нет позиций по выбранному фильтру.'}
            </div>
          ) : (
            <>
              {/* Mobile Touch Cards */}
              <div className="md:hidden divide-y divide-border">
                {filteredItems.map((item) => {
                  const isSurplus = item.diffQty > 0.0005;
                  const isShortage = item.diffQty < -0.0005;

                  return (
                    <div key={item.id} className="virtual-card p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm leading-snug">{item.name}</div>
                          <div className="text-xs text-muted-foreground font-mono mt-0.5 flex flex-wrap items-center gap-2">
                            <span>{item.barcode}</span>
                            <span>•</span>
                            <span>{item.arrivalCost.toLocaleString('ru-RU')} сум</span>
                          </div>
                        </div>

                        {isEditable && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-destructive shrink-0 -mt-1 -mr-1"
                            onClick={() => deleteItemMutation.mutate(item.id)}
                            title="Удалить позицию"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="text-muted-foreground">
                          В U-Mag:{' '}
                          <strong className="font-mono text-foreground">
                            {formatQty(item.expectedQty, item.isWeight)} {item.measureUnit}
                          </strong>
                        </div>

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
                            Совпадает (0)
                          </Badge>
                        )}
                      </div>

                      {isEditable ? (
                        <div className="flex items-center gap-2 pt-0.5">
                          <Button
                            type="button"
                            variant="outline"
                            className="h-11 w-12 shrink-0"
                            disabled={item.actualQty <= 0}
                            onClick={() => {
                              const step = item.isWeight ? 0.1 : 1;
                              const next = Math.max(0, Math.round((item.actualQty - step) * 1000) / 1000);
                              handleInlineActualChange(item, String(next));
                            }}
                          >
                            <Minus className="size-4" />
                          </Button>

                          <div className="relative flex-1">
                            <Input
                              key={`${item.id}-${item.actualQty}-mobile`}
                              type="number"
                              inputMode="decimal"
                              step={item.isWeight ? '0.001' : '1'}
                              min="0"
                              defaultValue={item.actualQty}
                              onBlur={(e) => handleInlineActualChange(item, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.currentTarget.blur();
                                }
                              }}
                              className="h-11 text-center font-mono text-base font-bold pr-10"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                              {item.measureUnit}
                            </span>
                          </div>

                          <Button
                            type="button"
                            variant="outline"
                            className="h-11 w-12 shrink-0"
                            onClick={() => {
                              const step = item.isWeight ? 0.1 : 1;
                              const next = Math.round((item.actualQty + step) * 1000) / 1000;
                              handleInlineActualChange(item, String(next));
                            }}
                          >
                            <Plus className="size-4" />
                          </Button>
                        </div>
                      ) : (
                        <div className="text-sm font-mono font-semibold bg-muted/40 rounded-lg px-3 py-2 flex justify-between">
                          <span className="text-muted-foreground font-sans font-normal">Факт:</span>
                          <span>
                            {formatQty(item.actualQty, item.isWeight)} {item.measureUnit}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Товар</TableHead>
                      <TableHead className="text-right">В U-Mag</TableHead>
                      <TableHead className="text-center">Факт</TableHead>
                      <TableHead className="text-right">Расхождение</TableHead>
                      <TableHead className="text-right">Закуп. цена</TableHead>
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
                                  disabled={item.actualQty <= 0}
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

                          <TableCell className="text-right font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {item.arrivalCost.toLocaleString('ru-RU')} сум
                          </TableCell>

                          {isEditable && (
                            <TableCell>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="text-muted-foreground hover:text-destructive"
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
            </>
          )}
        </CardContent>
      </Card>

      {/* Mobile Sticky Bottom Action Bar (sits cleanly above mobile bottom nav) */}
      {(isEditable || session.status === 'DRAFT_SENT') && (
        <div className="sm:hidden fixed bottom-[57px] left-2 right-2 z-30 glass-panel rounded-2xl px-3 py-2 flex items-center gap-2">
          {isEditable && (
            <>
              <Button
                type="button"
                variant={isScannerOpen ? 'secondary' : 'outline'}
                size="sm"
                className="h-10 px-3 shrink-0"
                onClick={() => {
                  setIsScannerOpen((v) => !v);
                  if (!isScannerOpen) {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
              >
                <Camera className="size-4" />
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 flex-1 text-xs px-2"
                onClick={() => setSubmitModalMode('draft')}
                disabled={items.length === 0 || submitMutation.isPending}
              >
                <Send data-icon="inline-start" />
                Черновики
              </Button>

              <Button
                type="button"
                size="sm"
                className="h-10 flex-1 text-xs px-2"
                onClick={() => setSubmitModalMode('provide')}
                disabled={items.length === 0 || submitMutation.isPending}
              >
                <CheckCircle2 data-icon="inline-start" />
                Провести
              </Button>
            </>
          )}

          {session.status === 'DRAFT_SENT' && (
            <Button
              type="button"
              size="sm"
              className="h-10 w-full"
              onClick={() => setSubmitModalMode('provide')}
              disabled={submitMutation.isPending}
            >
              <CheckCircle2 data-icon="inline-start" />
              Провести черновики в U-Mag
            </Button>
          )}
        </div>
      )}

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
