'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Loader2,
  Package,
  Search,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui';
import {
  useSuppliesQuery,
  useSupplyCatalogQuery,
  useSupplyDetailsQuery,
} from '../hooks/use-supplies';
import type { SupplyProductLookupDto, UmagSupplyProductItem } from '../types';

export interface BulkSupplyProductItem extends SupplyProductLookupDto {
  quantity?: number;
  discount?: number;
}

interface SupplyBulkAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplierId: number | null;
  supplierName?: string;
  existingBarcodes: Set<string>;
  onAddProducts: (items: BulkSupplyProductItem[]) => void;
}

function formatMoney(value: number): string {
  return (
    new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(value) + ' с'
  );
}

function formatDocDate(ms: number): string {
  try {
    return new Date(ms).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function mapSupplyProductToBulk(
  item: UmagSupplyProductItem,
  useInvoiceValues: boolean
): BulkSupplyProductItem {
  const isWeight =
    item.product?.type === 1 ||
    item.product?.measure === 1 ||
    item.product?.measureName === 'кг.';
  const measureUnit = item.product?.measureName || (isWeight ? 'кг.' : 'шт.');
  const arrivalFromCatalog = Number(
    item.productDetail?.arrivalCost ?? item.arrivalCost ?? 0
  );
  const sellingFromCatalog = Number(
    item.productDetail?.sellingPrice ?? item.sellingPrice ?? 0
  );

  return {
    productId: item.product?.id ?? item.id,
    barcode: String(item.barcode ?? ''),
    name: item.product?.name || item.draftName || 'Товар без названия',
    measureUnit,
    isWeight,
    stockQuantity: Number(item.productDetail?.stockQuantity ?? 0),
    arrivalCost: useInvoiceValues ? Number(item.arrivalCost ?? 0) : arrivalFromCatalog,
    sellingPrice: useInvoiceValues ? Number(item.sellingPrice ?? 0) : sellingFromCatalog,
    aliases: item.product?.weightAliasList?.length
      ? item.product.weightAliasList
      : item.product?.aliasList || [],
    quantity: useInvoiceValues ? Number(item.quantity ?? 1) : 1,
    discount: useInvoiceValues ? Number(item.discount ?? 0) : 0,
  };
}

export function SupplyBulkAddDialog({
  open,
  onOpenChange,
  supplierId,
  supplierName,
  existingBarcodes,
  onAddProducts,
}: SupplyBulkAddDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full sm:max-w-4xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        {open && (
          <SupplyBulkAddContent
            onClose={() => onOpenChange(false)}
            supplierId={supplierId}
            supplierName={supplierName}
            existingBarcodes={existingBarcodes}
            onAddProducts={onAddProducts}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface SupplyBulkAddContentProps {
  onClose: () => void;
  supplierId: number | null;
  supplierName?: string;
  existingBarcodes: Set<string>;
  onAddProducts: (items: BulkSupplyProductItem[]) => void;
}

function SupplyBulkAddContent({
  onClose,
  supplierId,
  supplierName,
  existingBarcodes,
  onAddProducts,
}: SupplyBulkAddContentProps) {
  const [activeTab, setActiveTab] = useState<'invoice' | 'catalog'>('invoice');
  const [selectedMap, setSelectedMap] = useState<Map<string, BulkSupplyProductItem>>(
    () => new Map()
  );

  // Invoice tab state
  const [dateRange] = useState(() => {
    const to = Date.now();
    const from = to - 30 * 24 * 60 * 60 * 1000;
    return { from, to };
  });
  const [onlyCurrentSupplierInvoices, setOnlyCurrentSupplierInvoices] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedSupplyId, setSelectedSupplyId] = useState<number | null>(null);
  const [invoiceItemsSearch, setInvoiceItemsSearch] = useState('');
  const [useInvoiceValues, setUseInvoiceValues] = useState(true);

  // Catalog tab state
  const [catalogSearchInput, setCatalogSearchInput] = useState('');
  const [debouncedCatalogQuery, setDebouncedCatalogQuery] = useState('');
  const [onlySupplierProducts, setOnlySupplierProducts] = useState(Boolean(supplierId));
  const [catalogPage, setCatalogPage] = useState(0);
  const catalogPageSize = 40;
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const suppliesQuery = useSuppliesQuery({
    fromTime: dateRange.from,
    toTime: dateRange.to,
    first: 0,
    pageSize: 60,
  });

  const supplyDetailsQuery = useSupplyDetailsQuery(selectedSupplyId);

  const catalogQuery = useSupplyCatalogQuery({
    query: debouncedCatalogQuery,
    supplierId: onlySupplierProducts ? supplierId : null,
    first: catalogPage * catalogPageSize,
    pageSize: catalogPageSize,
    enabled: activeTab === 'catalog',
  });

  const filteredSupplies = useMemo(() => {
    let list = suppliesQuery.data?.list || [];
    if (onlyCurrentSupplierInvoices && supplierId) {
      list = list.filter((s) => s.supplierId === supplierId);
    }
    const q = invoiceSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          String(s.id).includes(q) ||
          (s.supplierName || '').toLowerCase().includes(q) ||
          (s.comment || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [suppliesQuery.data?.list, onlyCurrentSupplierInvoices, supplierId, invoiceSearch]);

  const invoiceProducts = useMemo(() => {
    const raw = supplyDetailsQuery.data?.supplyProducts || [];
    const mapped = raw
      .filter((item) => Boolean(item.barcode))
      .map((item) => mapSupplyProductToBulk(item, useInvoiceValues));
    const q = invoiceItemsSearch.trim().toLowerCase();
    if (!q) return mapped;
    return mapped.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.barcode.toLowerCase().includes(q)
    );
  }, [supplyDetailsQuery.data?.supplyProducts, useInvoiceValues, invoiceItemsSearch]);

  const catalogItems = useMemo(
    () => (catalogQuery.data?.items || []).filter((item) => Boolean(item.barcode)),
    [catalogQuery.data?.items]
  );
  const catalogTotalCount = catalogQuery.data?.totalCount ?? 0;
  const catalogTotalPages = Math.max(1, Math.ceil(catalogTotalCount / catalogPageSize));

  const toggleItem = (item: BulkSupplyProductItem) => {
    const key = item.barcode;
    if (!key) return;
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.set(key, item);
      }
      return next;
    });
  };

  const selectAllVisible = (items: BulkSupplyProductItem[]) => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      for (const item of items) {
        if (item.barcode) next.set(item.barcode, item);
      }
      return next;
    });
  };

  const deselectAllVisible = (items: BulkSupplyProductItem[]) => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      for (const item of items) {
        next.delete(item.barcode);
      }
      return next;
    });
  };

  const handleCatalogSearchChange = (value: string) => {
    setCatalogSearchInput(value);
    setCatalogPage(0);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setDebouncedCatalogQuery(value);
    }, 300);
  };

  const handleConfirmAdd = () => {
    const items = Array.from(selectedMap.values());
    if (items.length === 0) return;
    onAddProducts(items);
    onClose();
  };

  return (
    <>
      <DialogHeader className="p-4 sm:p-5 pb-3 pr-12 border-b border-border/70 bg-muted/20 shrink-0">
        <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
          <Layers className="size-5 text-primary" />
          <span>Добавить товары из накладной / каталога</span>
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">
          Отметьте галочками нужные позиции, чтобы добавить их в текущую приёмку сразу списком.
        </DialogDescription>
      </DialogHeader>

      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'invoice' | 'catalog')}
        className="flex-1 flex flex-col min-h-0"
      >
        <div className="px-4 sm:px-5 pt-3 shrink-0">
          <TabsList className="w-full grid grid-cols-2">
            <TabsTrigger value="invoice" className="gap-1.5 text-xs sm:text-sm">
              <FileText className="size-4" />
              <span>Из прошлой накладной</span>
            </TabsTrigger>
            <TabsTrigger value="catalog" className="gap-1.5 text-xs sm:text-sm">
              <Package className="size-4" />
              <span>Из каталога / поставщика</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab 1: From Past Invoice */}
        <TabsContent
          value="invoice"
          className="flex-1 flex flex-col min-h-0 px-4 sm:px-5 py-3 space-y-3 mt-0"
        >
          {!selectedSupplyId ? (
            <>
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={invoiceSearch}
                    onChange={(e) => setInvoiceSearch(e.target.value)}
                    placeholder="Поиск накладной по номеру или поставщику..."
                    className="pl-9 h-9 bg-background/70"
                  />
                </div>
                {supplierId && (
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0 px-2 py-1.5 rounded-lg border border-border/60 bg-card/60">
                    <Switch
                      size="sm"
                      checked={onlyCurrentSupplierInvoices}
                      onCheckedChange={setOnlyCurrentSupplierInvoices}
                    />
                    <span className="truncate max-w-[180px]">
                      Только {supplierName || 'текущий поставщик'}
                    </span>
                  </label>
                )}
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {suppliesQuery.isLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" />
                    Загрузка накладных за 30 дней...
                  </div>
                ) : filteredSupplies.length === 0 ? (
                  <div className="py-12 text-center text-xs text-muted-foreground">
                    Накладные не найдены
                  </div>
                ) : (
                  filteredSupplies.map((s) => {
                    const isDraft =
                      s.paymentType === 2 &&
                      !s.account &&
                      s.paymentAmount === 0 &&
                      s.debt === 0;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedSupplyId(s.id);
                          setInvoiceItemsSearch('');
                        }}
                        className="w-full text-left rounded-xl border border-border/60 bg-card/70 hover:bg-accent/50 p-3 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-xs text-primary">
                              #{s.id}
                            </span>
                            {isDraft && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 h-4 border-amber-500/40 text-amber-600 dark:text-amber-400"
                              >
                                Черновик
                              </Badge>
                            )}
                            <span className="text-sm font-medium truncate">
                              {s.supplierName || 'Без поставщика'}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                            <span>{formatDocDate(s.docTime)}</span>
                            {s.comment && <span className="truncate max-w-[240px]">«{s.comment}»</span>}
                          </div>
                        </div>
                        <div className="text-right shrink-0 flex items-center gap-2">
                          <div>
                            <div className="text-xs font-bold font-mono">
                              {formatMoney(s.arrivalCost || s.amount || 0)}
                            </div>
                            <div className="text-[11px] text-muted-foreground">Открыть</div>
                          </div>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-border/50">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedSupplyId(null)}
                  className="h-8 gap-1.5 text-xs px-2"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>К списку накладных</span>
                </Button>
                <div className="text-xs font-semibold truncate">
                  Накладная #{selectedSupplyId} · {supplyDetailsQuery.data?.supplierName || ''}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={invoiceItemsSearch}
                    onChange={(e) => setInvoiceItemsSearch(e.target.value)}
                    placeholder="Фильтр товаров в накладной..."
                    className="pl-9 h-9 bg-background/70"
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Label className="flex items-center gap-2 text-xs cursor-pointer px-2 py-1.5 rounded-lg border border-border/60 bg-card/60">
                    <Switch
                      size="sm"
                      checked={useInvoiceValues}
                      onCheckedChange={setUseInvoiceValues}
                    />
                    <span>Кол-во и цены из накладной</span>
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => selectAllVisible(invoiceProducts)}
                    disabled={invoiceProducts.length === 0}
                    className="h-8 text-xs"
                  >
                    Выбрать все ({invoiceProducts.length})
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => deselectAllVisible(invoiceProducts)}
                    disabled={invoiceProducts.length === 0}
                    className="h-8 text-xs"
                  >
                    Снять
                  </Button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {supplyDetailsQuery.isLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" />
                    Загрузка товаров накладной...
                  </div>
                ) : invoiceProducts.length === 0 ? (
                  <div className="py-12 text-center text-xs text-muted-foreground">
                    В накладной нет подходящих товаров
                  </div>
                ) : (
                  invoiceProducts.map((item) => (
                    <SelectableProductRow
                      key={item.barcode}
                      item={item}
                      selected={selectedMap.has(item.barcode)}
                      alreadyInDraft={existingBarcodes.has(item.barcode)}
                      showQuantity={useInvoiceValues}
                      onToggle={() => toggleItem(item)}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </TabsContent>

        {/* Tab 2: From Catalog / Supplier */}
        <TabsContent
          value="catalog"
          className="flex-1 flex flex-col min-h-0 px-4 sm:px-5 py-3 space-y-3 mt-0"
        >
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
            <div className="relative flex-1">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={catalogSearchInput}
                onChange={(e) => handleCatalogSearchChange(e.target.value)}
                placeholder="Поиск товара по названию или штрихкоду..."
                className="pl-9 pr-8 h-9 bg-background/70"
              />
              {catalogSearchInput && (
                <button
                  type="button"
                  onClick={() => handleCatalogSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {supplierId && (
                <Label className="flex items-center gap-2 text-xs cursor-pointer px-2 py-1.5 rounded-lg border border-border/60 bg-card/60">
                  <Switch
                    size="sm"
                    checked={onlySupplierProducts}
                    onCheckedChange={(checked) => {
                      setOnlySupplierProducts(checked);
                      setCatalogPage(0);
                    }}
                  />
                  <span className="truncate max-w-[170px]">
                    Товары {supplierName || 'поставщика'}
                  </span>
                </Label>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => selectAllVisible(catalogItems)}
                disabled={catalogItems.length === 0}
                className="h-8 text-xs"
              >
                Выбрать все
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => deselectAllVisible(catalogItems)}
                disabled={catalogItems.length === 0}
                className="h-8 text-xs"
              >
                Снять
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {catalogQuery.isFetching && catalogItems.length === 0 ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Загрузка каталога Umag...
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                Товары не найдены
              </div>
            ) : (
              catalogItems.map((item) => (
                <SelectableProductRow
                  key={item.barcode}
                  item={item}
                  selected={selectedMap.has(item.barcode)}
                  alreadyInDraft={existingBarcodes.has(item.barcode)}
                  showQuantity={false}
                  onToggle={() => toggleItem(item)}
                />
              ))
            )}
          </div>

          {catalogTotalCount > catalogPageSize && (
            <div className="flex items-center justify-between pt-1 border-t border-border/50 text-xs text-muted-foreground">
              <span>
                Всего: {catalogTotalCount} · стр. {catalogPage + 1} из {catalogTotalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={catalogPage === 0 || catalogQuery.isFetching}
                  onClick={() => setCatalogPage((p) => Math.max(0, p - 1))}
                  className="h-7 px-2"
                >
                  <ChevronLeft className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={catalogPage + 1 >= catalogTotalPages || catalogQuery.isFetching}
                  onClick={() => setCatalogPage((p) => p + 1)}
                  className="h-7 px-2"
                >
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <div className="p-4 sm:px-5 border-t border-border/70 bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="text-sm font-medium text-muted-foreground">
          Выбрано:{' '}
          <span className="font-bold text-foreground">{selectedMap.size}</span>{' '}
          поз.
        </div>
        <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-10 px-4 flex-1 sm:flex-initial"
          >
            Отмена
          </Button>
          <Button
            type="button"
            disabled={selectedMap.size === 0}
            onClick={handleConfirmAdd}
            className="h-10 px-5 gap-2 font-semibold flex-1 sm:flex-initial"
          >
            <Check className="size-4" />
            <span>Добавить выбранные ({selectedMap.size})</span>
          </Button>
        </div>
      </div>
    </>
  );
}

interface SelectableProductRowProps {
  item: BulkSupplyProductItem;
  selected: boolean;
  alreadyInDraft: boolean;
  showQuantity: boolean;
  onToggle: () => void;
}

function SelectableProductRow({
  item,
  selected,
  alreadyInDraft,
  showQuantity,
  onToggle,
}: SelectableProductRowProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      onClick={onToggle}
      className={`w-full text-left rounded-xl border p-2.5 sm:p-3 transition-colors flex items-center gap-3 ${
        selected
          ? 'border-primary bg-primary/10'
          : 'border-border/60 bg-card/60 hover:bg-accent/50'
      }`}
    >
      <div
        className={`size-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
          selected
            ? 'bg-primary border-primary text-primary-foreground'
            : 'border-muted-foreground/40 bg-background'
        }`}
      >
        {selected && <Check className="size-3.5 stroke-[2.5]" />}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium leading-snug">{item.name}</span>
          {alreadyInDraft && (
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
              Уже в приёмке
            </Badge>
          )}
        </div>
        <div className="text-[11px] text-muted-foreground font-mono flex flex-wrap gap-x-3 mt-0.5">
          <span>ШК: {item.barcode}</span>
          <span>
            Ост: {item.stockQuantity} {item.measureUnit}
          </span>
          {showQuantity && item.quantity !== undefined && (
            <span className="text-primary font-semibold">
              Кол-во: {item.quantity} {item.measureUnit}
            </span>
          )}
        </div>
      </div>

      <div className="text-right shrink-0">
        <div className="text-xs font-semibold font-mono">{formatMoney(item.arrivalCost)}</div>
        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
          {formatMoney(item.sellingPrice)}
        </div>
      </div>
    </button>
  );
}
