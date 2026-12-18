'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Barcode,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Layers,
  Loader2,
  MessageSquare,
  Minus,
  PackagePlus,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  Wallet,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  toast,
} from '@/shared/ui';
import { BarcodeScannerPanel, useBarcodeScannerListener } from '@/features/products';
import { SupplyBulkAddDialog, type BulkSupplyProductItem } from './SupplyBulkAddDialog';
import { lookupSupplyProductByBarcode } from '../api/client';
import {
  useCreateSupplyDraftMutation,
  useDeleteSupplyDraftMutation,
  useSupplierBalanceQuery,
  useSupplyDetailsQuery,
  useSupplyMetaQuery,
  useSupplyProductSearchQuery,
  useUpdateSupplyDraftMutation,
} from '../hooks/use-supplies';
import type {
  CreateSupplyDraftPayload,
  SupplyProductLookupDto,
  UmagPaymentAccountOption,
  UmagStoreConfigs,
  UmagSupplierOption,
  UmagSupplyDetails,
} from '../types';

export interface SupplyEditorPageProps {
  supplyId?: number;
}

interface EditableSupplyLine {
  uid: string;
  id?: number;
  productId: number;
  barcode: string;
  name: string;
  measureUnit: string;
  isWeight: boolean;
  stockQuantity: number;
  qtyInput: string;
  arrivalCostInput: string;
  discountInput: string;
  sellingPriceInput: string;
  totalInput: string;
  markupInput: string;
}

function parseNum(value: string, fallback = 0): number {
  const normalized = value.replace(/\s+/g, '').replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : fallback;
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

function formatNumInput(val: number, decimals = 2): string {
  const rounded = roundTo(val, decimals);
  return Number.isFinite(rounded) ? String(rounded) : '0';
}

function calcNetPrice(arrivalCost: number, discount: number): number {
  const clampedDiscount = Math.min(100, Math.max(0, discount));
  return arrivalCost * (1 - clampedDiscount / 100);
}

function calcMarkupPercent(netPrice: number, sellingPrice: number): number {
  if (netPrice <= 0) return 0;
  return ((sellingPrice - netPrice) / netPrice) * 100;
}

function formatMoney(value: number): string {
  return (
    new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(value) + ' с'
  );
}

function toLocalDateTimeInputValue(isoString?: string | null): string {
  const date = isoString ? new Date(isoString) : new Date();
  const valid = Number.isNaN(date.getTime()) ? new Date() : date;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${valid.getFullYear()}-${pad(valid.getMonth() + 1)}-${pad(valid.getDate())}T${pad(
    valid.getHours()
  )}:${pad(valid.getMinutes())}`;
}

function hydrateLinesFromSupply(supply?: UmagSupplyDetails): EditableSupplyLine[] {
  if (!supply?.supplyProducts?.length) return [];
  return supply.supplyProducts.map((item, idx) => {
    const isWeight =
      item.product?.type === 1 ||
      item.product?.measure === 1 ||
      item.product?.measureName === 'кг.';
    const measureUnit = item.product?.measureName || (isWeight ? 'кг.' : 'шт.');
    const qty = Number(item.quantity ?? 1);
    const arrival = Number(item.arrivalCost ?? 0);
    const discount = Number(item.discount ?? 0);
    const selling = Number(item.sellingPrice ?? 0);
    const netPrice = calcNetPrice(arrival, discount);
    return {
      uid: `existing-${item.id}-${idx}`,
      id: item.id,
      productId: item.product?.id ?? item.id,
      barcode: String(item.barcode ?? ''),
      name: item.product?.name || item.draftName || 'Товар без названия',
      measureUnit,
      isWeight,
      stockQuantity: Number(item.productDetail?.stockQuantity ?? 0),
      qtyInput: String(qty),
      arrivalCostInput: formatNumInput(arrival, 3),
      discountInput: formatNumInput(discount, 2),
      sellingPriceInput: formatNumInput(selling, 2),
      totalInput: formatNumInput(netPrice * qty, 2),
      markupInput: formatNumInput(calcMarkupPercent(netPrice, selling), 2),
    };
  });
}

export function SupplyEditorPage({ supplyId }: SupplyEditorPageProps) {
  const isEditMode = typeof supplyId === 'number' && supplyId > 0;
  const metaQuery = useSupplyMetaQuery();
  const detailsQuery = useSupplyDetailsQuery(isEditMode ? supplyId : null);

  if (metaQuery.isLoading || (isEditMode && detailsQuery.isLoading)) {
    return (
      <div className="space-y-5 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6">
        <Skeleton className="h-10 w-64 rounded-xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (metaQuery.isError || (isEditMode && detailsQuery.isError)) {
    const errText =
      (detailsQuery.error as Error | undefined)?.message ||
      (metaQuery.error as Error | undefined)?.message ||
      'Не удалось загрузить данные приёмки';
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <div className="surface-card rounded-2xl p-6 text-center space-y-4">
          <AlertTriangle className="size-10 text-destructive mx-auto" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold">Ошибка загрузки</h2>
            <p className="text-sm text-muted-foreground">{errText}</p>
          </div>
          <Link href="/admin/supplies">
            <Button variant="outline" size="sm" className="gap-2">
              <ArrowLeft className="size-4" />
              Вернуться к списку
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const existingSupply = isEditMode ? detailsQuery.data : undefined;

  if (isEditMode && existingSupply && existingSupply.providedBy != null) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="size-6 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold">Приёмка #{existingSupply.id} уже проведена</h2>
              <p className="text-sm text-muted-foreground">
                Редактирование на сайте поддерживается только для черновиков (не проведённых
                приёмок). Проведённые документы можно просматривать или печатать ценники в списке
                приёмок.
              </p>
            </div>
          </div>
          <Link href="/admin/supplies">
            <Button variant="outline" size="sm" className="gap-2">
              <ArrowLeft className="size-4" />
              Назад к приёмкам
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <SupplyEditorForm
      key={existingSupply ? `edit-${existingSupply.id}` : 'new'}
      supplyId={isEditMode ? supplyId : undefined}
      initialSupply={existingSupply}
      suppliers={metaQuery.data?.suppliers || []}
      accounts={metaQuery.data?.accounts || []}
      configs={metaQuery.data?.configs || {}}
    />
  );
}

interface SupplyEditorFormProps {
  supplyId?: number;
  initialSupply?: UmagSupplyDetails;
  suppliers: UmagSupplierOption[];
  accounts: UmagPaymentAccountOption[];
  configs: UmagStoreConfigs;
}

function SupplyEditorForm({
  supplyId,
  initialSupply,
  suppliers,
  accounts,
  configs,
}: SupplyEditorFormProps) {
  const router = useRouter();
  const isEditMode = typeof supplyId === 'number' && supplyId > 0;

  const [supplierId, setSupplierId] = useState<number | null>(
    initialSupply?.supplierId ?? null
  );
  const [supplierSearch, setSupplierSearch] = useState<string>(
    initialSupply?.supplierName || ''
  );
  const [supplierDropdownOpen, setSupplierDropdownOpen] = useState(false);

  const [docDateTime, setDocDateTime] = useState<string>(() =>
    toLocalDateTimeInputValue(initialSupply?.time)
  );
  const [comment, setComment] = useState<string>(initialSupply?.comment || '');
  const [lines, setLines] = useState<EditableSupplyLine[]>(() =>
    hydrateLinesFromSupply(initialSupply)
  );

  // Add item controls
  const [barcodeInput, setBarcodeInput] = useState('');
  const [isBarcodeLoading, setIsBarcodeLoading] = useState(false);
  const [nameSearchInput, setNameSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [lastAddedUid, setLastAddedUid] = useState<string | null>(null);

  // Conduct / Payment dialog state
  const [conductModalOpen, setConductModalOpen] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(() => {
    if (accounts.length === 0) return null;
    if (typeof window !== 'undefined') {
      const saved = Number(window.localStorage.getItem('supplyPaymentAccountId'));
      if (Number.isFinite(saved) && accounts.some((a) => a.id === saved)) {
        return saved;
      }
    }
    return accounts[0].id;
  });
  const [isConsignment, setIsConsignment] = useState(false);
  const [consignmentAmountInput, setConsignmentAmountInput] = useState('0');
  const [consignmentComment, setConsignmentComment] = useState('');
  const [updateSellingPrices, setUpdateSellingPrices] = useState(
    Boolean(configs.isSellingPriceChangeable)
  );

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isScanningRef = useRef(false);

  const supplierBalanceQuery = useSupplierBalanceQuery(supplierId);
  const productSearchQuery = useSupplyProductSearchQuery(debouncedQuery);

  const createMutation = useCreateSupplyDraftMutation();
  const updateMutation = useUpdateSupplyDraftMutation();
  const deleteMutation = useDeleteSupplyDraftMutation();

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return suppliers.slice(0, 60);
    return suppliers
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.phone && s.phone.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [suppliers, supplierSearch]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId) || null,
    [suppliers, supplierId]
  );

  const sumSameProducts = configs.isSumSameProducts ?? true;

  const existingBarcodes = useMemo(
    () => new Set(lines.map((l) => l.barcode)),
    [lines]
  );

  const addBulkProductsToDraft = useCallback(
    (items: BulkSupplyProductItem[]) => {
      if (items.length === 0) return;
      let lastUid: string | null = null;
      setLines((prev) => {
        const next = [...prev];
        for (const dto of items) {
          const addQty = dto.quantity && dto.quantity > 0 ? dto.quantity : 1;
          if (sumSameProducts) {
            const existingIdx = next.findIndex((l) => l.barcode === dto.barcode);
            if (existingIdx !== -1) {
              const existing = next[existingIdx];
              const sumQty = parseNum(existing.qtyInput, 0) + addQty;
              const roundedQty = existing.isWeight ? roundTo(sumQty, 3) : sumQty;
              const arrival = Math.max(0, parseNum(existing.arrivalCostInput, 0));
              const discount = Math.min(100, Math.max(0, parseNum(existing.discountInput, 0)));
              const netPrice = calcNetPrice(arrival, discount);
              next[existingIdx] = {
                ...existing,
                qtyInput: String(roundedQty),
                totalInput: formatNumInput(netPrice * roundedQty, 2),
              };
              lastUid = existing.uid;
              continue;
            }
          }

          const uid = `line-${dto.productId}-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 6)}`;
          const arrival = Number(dto.arrivalCost || 0);
          const discount = Math.min(100, Math.max(0, Number(dto.discount ?? 0)));
          const selling = Number(dto.sellingPrice || 0);
          const netPrice = calcNetPrice(arrival, discount);
          next.push({
            uid,
            productId: dto.productId,
            barcode: dto.barcode,
            name: dto.name,
            measureUnit: dto.measureUnit,
            isWeight: dto.isWeight,
            stockQuantity: dto.stockQuantity,
            qtyInput: String(dto.isWeight ? roundTo(addQty, 3) : addQty),
            arrivalCostInput: formatNumInput(arrival, 3),
            discountInput: formatNumInput(discount, 2),
            sellingPriceInput: formatNumInput(selling, 2),
            totalInput: formatNumInput(netPrice * addQty, 2),
            markupInput: formatNumInput(calcMarkupPercent(netPrice, selling), 2),
          });
          lastUid = uid;
        }
        return next;
      });
      if (lastUid) setLastAddedUid(lastUid);
      toast.success(`Добавлено товаров: ${items.length}`);
    },
    [sumSameProducts]
  );

  const addProductToDraft = useCallback(
    (dto: SupplyProductLookupDto) => {
      setLines((prev) => {
        if (sumSameProducts) {
          const existingIdx = prev.findIndex((l) => l.barcode === dto.barcode);
          if (existingIdx !== -1) {
            const existing = prev[existingIdx];
            const nextQty = parseNum(existing.qtyInput, 0) + 1;
            const roundedQty = existing.isWeight ? roundTo(nextQty, 3) : nextQty;
            const arrival = Math.max(0, parseNum(existing.arrivalCostInput, 0));
            const discount = Math.min(100, Math.max(0, parseNum(existing.discountInput, 0)));
            const netPrice = calcNetPrice(arrival, discount);
            const updated = [...prev];
            updated[existingIdx] = {
              ...existing,
              qtyInput: String(roundedQty),
              totalInput: formatNumInput(netPrice * roundedQty, 2),
            };
            setLastAddedUid(existing.uid);
            toast.success(`+1 ${dto.name} (итого ${updated[existingIdx].qtyInput} ${dto.measureUnit})`);
            return updated;
          }
        }

        const uid = `line-${dto.productId}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        setLastAddedUid(uid);
        toast.success(`Добавлен товар: ${dto.name}`);
        const arrival = Number(dto.arrivalCost || 0);
        const selling = Number(dto.sellingPrice || 0);
        return [
          ...prev,
          {
            uid,
            productId: dto.productId,
            barcode: dto.barcode,
            name: dto.name,
            measureUnit: dto.measureUnit,
            isWeight: dto.isWeight,
            stockQuantity: dto.stockQuantity,
            qtyInput: '1',
            arrivalCostInput: formatNumInput(arrival, 3),
            discountInput: '0',
            sellingPriceInput: formatNumInput(selling, 2),
            totalInput: formatNumInput(arrival, 2),
            markupInput: formatNumInput(calcMarkupPercent(arrival, selling), 2),
          },
        ];
      });
    },
    [sumSameProducts]
  );

  const handleBarcodeLookup = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || isScanningRef.current) return;
      isScanningRef.current = true;
      setIsBarcodeLoading(true);
      try {
        const res = await lookupSupplyProductByBarcode(code);
        const found = res.items?.[0];
        if (!found) {
          toast.error(`Товар со штрихкодом "${code}" не найден в Umag`);
          return;
        }
        addProductToDraft(found);
        setBarcodeInput('');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Ошибка поиска по штрихкоду';
        toast.error(msg);
      } finally {
        setIsBarcodeLoading(false);
        isScanningRef.current = false;
      }
    },
    [addProductToDraft]
  );

  useBarcodeScannerListener({
    enabled: !scannerOpen,
    onScan: handleBarcodeLookup,
  });

  const handleNameSearchChange = (value: string) => {
    setNameSearchInput(value);
    setSearchDropdownOpen(true);
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
    }
    searchTimerRef.current = setTimeout(() => {
      setDebouncedQuery(value);
    }, 280);
  };

  const updateLineField = (
    uid: string,
    field:
      | 'qtyInput'
      | 'arrivalCostInput'
      | 'discountInput'
      | 'sellingPriceInput'
      | 'totalInput'
      | 'markupInput',
    value: string
  ) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.uid !== uid) return line;
        const next: EditableSupplyLine = { ...line, [field]: value };

        const qty = Math.max(0, parseNum(field === 'qtyInput' ? value : next.qtyInput, 0));
        const arrival = Math.max(
          0,
          parseNum(field === 'arrivalCostInput' ? value : next.arrivalCostInput, 0)
        );
        const discount = Math.min(
          100,
          Math.max(0, parseNum(field === 'discountInput' ? value : next.discountInput, 0))
        );
        const selling = Math.max(
          0,
          parseNum(field === 'sellingPriceInput' ? value : next.sellingPriceInput, 0)
        );

        if (field === 'qtyInput') {
          const netPrice = calcNetPrice(arrival, discount);
          next.totalInput = formatNumInput(netPrice * qty, 2);
        } else if (field === 'arrivalCostInput' || field === 'discountInput') {
          const netPrice = calcNetPrice(arrival, discount);
          next.totalInput = formatNumInput(netPrice * qty, 2);
          next.markupInput = formatNumInput(calcMarkupPercent(netPrice, selling), 2);
        } else if (field === 'totalInput') {
          const total = Math.max(0, parseNum(value, 0));
          if (qty > 0) {
            const netUnit = total / qty;
            const discountFactor = 1 - discount / 100;
            const newArrival = discountFactor > 0 ? netUnit / discountFactor : netUnit;
            next.arrivalCostInput = formatNumInput(newArrival, 3);
            next.markupInput = formatNumInput(calcMarkupPercent(netUnit, selling), 2);
          }
        } else if (field === 'markupInput') {
          const markup = parseNum(value, 0);
          const netPrice = calcNetPrice(arrival, discount);
          if (netPrice > 0) {
            const newSelling = Math.max(0, netPrice * (1 + markup / 100));
            next.sellingPriceInput = formatNumInput(newSelling, 2);
          }
        } else if (field === 'sellingPriceInput') {
          const netPrice = calcNetPrice(arrival, discount);
          next.markupInput = formatNumInput(calcMarkupPercent(netPrice, selling), 2);
        }

        return next;
      })
    );
  };

  const stepLineQty = (uid: string, delta: number) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.uid !== uid) return line;
        const curr = parseNum(line.qtyInput, 0);
        const nextQty = Math.max(line.isWeight ? 0.1 : 1, curr + delta);
        const roundedQty = line.isWeight ? roundTo(nextQty, 3) : Math.round(nextQty);
        const arrival = Math.max(0, parseNum(line.arrivalCostInput, 0));
        const discount = Math.min(100, Math.max(0, parseNum(line.discountInput, 0)));
        const netPrice = calcNetPrice(arrival, discount);
        return {
          ...line,
          qtyInput: String(roundedQty),
          totalInput: formatNumInput(netPrice * roundedQty, 2),
        };
      })
    );
  };

  const removeLine = (uid: string) => {
    setLines((prev) => prev.filter((l) => l.uid !== uid));
  };

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalArrival = 0;
    let totalSelling = 0;

    for (const l of lines) {
      const qty = Math.max(0, parseNum(l.qtyInput, 0));
      const arrival = Math.max(0, parseNum(l.arrivalCostInput, 0));
      const discount = Math.min(100, Math.max(0, parseNum(l.discountInput, 0)));
      const selling = Math.max(0, parseNum(l.sellingPriceInput, 0));
      const netPrice = arrival * (1 - discount / 100);

      totalQty += qty;
      totalArrival += netPrice * qty;
      totalSelling += selling * qty;
    }

    const expectedProfit = totalSelling - totalArrival;
    return {
      totalQty,
      totalArrival,
      totalSelling,
      expectedProfit,
    };
  }, [lines]);

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const validateAndBuildBasePayload = (): CreateSupplyDraftPayload | null => {
    if (!supplierId) {
      toast.error('Выберите поставщика');
      return null;
    }
    if (lines.length === 0) {
      toast.error('Добавьте хотя бы один товар в приёмку');
      return null;
    }

    const invalidLine = lines.find((l) => parseNum(l.qtyInput, 0) <= 0);
    if (invalidLine) {
      toast.error(`Укажите количество > 0 для "${invalidLine.name}"`);
      return null;
    }

    return {
      supplierId,
      time: docDateTime ? new Date(docDateTime).toISOString() : new Date().toISOString(),
      comment: comment.trim(),
      items: lines.map((l) => ({
        ...(l.id ? { id: l.id } : {}),
        barcode: l.barcode,
        quantity: parseNum(l.qtyInput, 1),
        arrivalCost: Math.max(0, parseNum(l.arrivalCostInput, 0)),
        discount: Math.min(100, Math.max(0, parseNum(l.discountInput, 0))),
        sellingPrice: Math.max(0, parseNum(l.sellingPriceInput, 0)),
      })),
    };
  };

  const handleSaveDraft = async () => {
    const basePayload = validateAndBuildBasePayload();
    if (!basePayload) return;

    try {
      if (isEditMode && supplyId) {
        await updateMutation.mutateAsync({ id: supplyId, payload: basePayload });
        toast.success(`Черновик приёмки #${supplyId} обновлён`);
        router.push('/admin/supplies');
      } else {
        const created = await createMutation.mutateAsync(basePayload);
        toast.success(`Черновик приёмки #${created.id} создан в Umag`);
        router.push('/admin/supplies');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка сохранения приёмки';
      toast.error(msg);
    }
  };

  const handleOpenConductDialog = () => {
    if (!validateAndBuildBasePayload()) return;
    if (accounts.length === 0) {
      toast.error('Не удалось загрузить список счетов оплаты из Umag');
      return;
    }
    setConductModalOpen(true);
  };

  const handleConfirmConduct = async () => {
    const basePayload = validateAndBuildBasePayload();
    if (!basePayload) return;

    const accountId = selectedAccountId ?? accounts[0]?.id ?? null;
    if (!accountId) {
      toast.error('Выберите счёт оплаты');
      return;
    }

    const consignmentAmount = isConsignment
      ? Math.max(0, parseNum(consignmentAmountInput, 0))
      : 0;
    if (isConsignment && consignmentAmount > totals.totalArrival + 0.01) {
      toast.error('Сумма взноса "Под консигнацию" не может превышать итоговую сумму');
      return;
    }

    if (typeof window !== 'undefined') {
      window.localStorage.setItem('supplyPaymentAccountId', String(accountId));
    }

    const payload: CreateSupplyDraftPayload = {
      ...basePayload,
      conduct: true,
      accountId,
      isConsignment,
      ...(isConsignment
        ? {
            consignmentAmount,
            consignmentComment: consignmentComment.trim(),
          }
        : {}),
      isSellingPriceChangeable: updateSellingPrices,
    };

    try {
      if (isEditMode && supplyId) {
        await updateMutation.mutateAsync({ id: supplyId, payload });
        toast.success(`Приёмка #${supplyId} проведена в Umag`);
      } else {
        const created = await createMutation.mutateAsync(payload);
        toast.success(`Приёмка #${created.id} создана и проведена в Umag`);
      }
      setConductModalOpen(false);
      router.push('/admin/supplies');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка проведения приёмки';
      toast.error(msg);
    }
  };

  const handleDeleteDraft = async () => {
    if (!isEditMode || !supplyId) return;
    if (!window.confirm(`Удалить черновик приёмки #${supplyId} из Umag?`)) {
      return;
    }
    try {
      await deleteMutation.mutateAsync(supplyId);
      toast.success(`Черновик #${supplyId} удалён`);
      router.push('/admin/supplies');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка удаления черновика';
      toast.error(msg);
    }
  };

  return (
    <div className="space-y-5 pb-24 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/admin/supplies"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-3.5" />
            К списку приёмок
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <div className="p-2 rounded-xl bg-primary/10 border border-primary/20 text-primary">
              <Truck className="size-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {isEditMode ? `Черновик приёмки #${supplyId}` : 'Новая приёмка товаров'}
            </h1>
            <Badge
              variant="outline"
              className="text-xs font-medium border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10"
            >
              Черновик (не проведён)
            </Badge>
            <Badge variant="outline" className="text-xs gap-1 text-primary border-primary/30">
              <ShieldCheck className="size-3.5" />
              Admin
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditMode && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleDeleteDraft}
              disabled={deleteMutation.isPending || isSaving}
              className="h-9 gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10"
            >
              {deleteMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              <span className="hidden sm:inline">Удалить черновик</span>
              <span className="sm:hidden">Удалить</span>
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleSaveDraft}
            disabled={isSaving || !supplierId || lines.length === 0}
            className="h-9 gap-2 font-medium"
          >
            {isSaving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            <span>{isEditMode ? 'Сохранить черновик' : 'Сохранить черновик'}</span>
          </Button>
          <Button
            size="sm"
            onClick={handleOpenConductDialog}
            disabled={isSaving || !supplierId || lines.length === 0}
            className="h-9 gap-2 font-semibold shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <CheckCircle2 className="size-4" />
            <span>Провести приёмку</span>
          </Button>
        </div>
      </div>

      {/* Document Meta Card */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Supplier Picker */}
          <div className="lg:col-span-5 space-y-1.5 relative">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Поставщик *
            </Label>
            <div className="relative">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={supplierSearch}
                onFocus={() => setSupplierDropdownOpen(true)}
                onBlur={() => setTimeout(() => setSupplierDropdownOpen(false), 180)}
                onChange={(e) => {
                  setSupplierSearch(e.target.value);
                  setSupplierDropdownOpen(true);
                  if (supplierId) setSupplierId(null);
                }}
                placeholder="Начните вводить название поставщика..."
                className="pl-9 pr-9 h-10 bg-background/70"
              />
              {(supplierSearch || supplierId) && (
                <button
                  type="button"
                  onClick={() => {
                    setSupplierId(null);
                    setSupplierSearch('');
                    setSupplierDropdownOpen(true);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
                  aria-label="Сбросить поставщика"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {supplierDropdownOpen && (
              <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 rounded-xl border border-border bg-popover/95 backdrop-blur-xl shadow-xl max-h-64 overflow-y-auto p-1">
                {filteredSuppliers.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-muted-foreground text-center">
                    Поставщики не найдены
                  </div>
                ) : (
                  filteredSuppliers.map((s) => {
                    const isSelected = s.id === supplierId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setSupplierId(s.id);
                          setSupplierSearch(s.name);
                          setSupplierDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm flex items-center justify-between gap-2 hover:bg-accent/70 transition-colors ${
                          isSelected ? 'bg-primary/10 text-primary font-medium' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{s.name}</div>
                          {s.phone && (
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {s.phone}
                            </div>
                          )}
                        </div>
                        {isSelected && <Check className="size-4 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {/* Supplier Balance Badge */}
            {supplierId && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-medium">
                  <Wallet className="size-3.5" />
                  {supplierBalanceQuery.isLoading ? (
                    'Загрузка баланса...'
                  ) : supplierBalanceQuery.data ? (
                    <>Баланс (мы должны): {formatMoney(supplierBalanceQuery.data.balance)}</>
                  ) : (
                    'Баланс недоступен'
                  )}
                </span>
                {selectedSupplier?.phone && (
                  <span className="text-muted-foreground font-mono">
                    {selectedSupplier.phone}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Date/Time */}
          <div className="lg:col-span-3 space-y-1.5">
            <Label
              htmlFor="supply-datetime"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Дата документа
            </Label>
            <div className="relative">
              <Calendar className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="supply-datetime"
                type="datetime-local"
                value={docDateTime}
                onChange={(e) => setDocDateTime(e.target.value)}
                className="pl-9 h-10 bg-background/70"
              />
            </div>
          </div>

          {/* Comment */}
          <div className="lg:col-span-4 space-y-1.5">
            <Label
              htmlFor="supply-comment"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Комментарий
            </Label>
            <div className="relative">
              <MessageSquare className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="supply-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Например: Накладная №12 от поставщика"
                className="pl-9 h-10 bg-background/70"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Add Products Panel */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <PackagePlus className="size-4 text-primary" />
            <span>Добавление товаров</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setBulkDialogOpen(true)}
            className="h-8 gap-1.5 text-xs font-medium"
          >
            <Layers className="size-3.5 text-primary" />
            <span>Добавить из накладной</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search by Name / Partial */}
          <div className="md:col-span-6 relative">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={nameSearchInput}
              onFocus={() => setSearchDropdownOpen(true)}
              onBlur={() => setTimeout(() => setSearchDropdownOpen(false), 180)}
              onChange={(e) => handleNameSearchChange(e.target.value)}
              placeholder="Поиск товара по названию или штрихкоду..."
              className="pl-9 pr-9 h-10 bg-background/70"
            />
            {nameSearchInput && (
              <button
                type="button"
                onClick={() => {
                  setNameSearchInput('');
                  setDebouncedQuery('');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
                aria-label="Очистить поиск"
              >
                <X className="size-3.5" />
              </button>
            )}

            {searchDropdownOpen && debouncedQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 rounded-xl border border-border bg-popover/95 backdrop-blur-xl shadow-xl max-h-80 overflow-y-auto p-1">
                {productSearchQuery.isFetching ? (
                  <div className="px-3 py-4 text-xs text-muted-foreground flex items-center justify-center gap-2">
                    <Loader2 className="size-4 animate-spin" />
                    Поиск в Umag...
                  </div>
                ) : !productSearchQuery.data?.items?.length ? (
                  <div className="px-3 py-4 text-xs text-muted-foreground text-center">
                    Ничего не найдено по запросу «{debouncedQuery}»
                  </div>
                ) : (
                  productSearchQuery.data.items.map((item) => (
                    <button
                      key={item.productId}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        addProductToDraft(item);
                        setSearchDropdownOpen(false);
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-accent/70 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{item.name}</div>
                        <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                          <span>ШК: {item.barcode}</span>
                          <span>
                            Остаток: {item.stockQuantity} {item.measureUnit}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-semibold text-foreground">
                          Закуп: {formatMoney(item.arrivalCost)}
                        </div>
                        <div className="text-[11px] text-primary">
                          Розн: {formatMoney(item.sellingPrice)}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Barcode Exact Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleBarcodeLookup(barcodeInput);
            }}
            className="md:col-span-4 flex gap-2"
          >
            <div className="relative flex-1">
              <Barcode className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Штрихкод + Enter"
                className="pl-9 h-10 bg-background/70 font-mono"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              disabled={!barcodeInput.trim() || isBarcodeLoading}
              className="h-10 px-3 shrink-0"
            >
              {isBarcodeLoading ? <Loader2 className="size-4 animate-spin" /> : 'Добавить'}
            </Button>
          </form>

          {/* Camera Scanner Toggle */}
          <div className="md:col-span-2">
            <Button
              type="button"
              variant={scannerOpen ? 'default' : 'outline'}
              onClick={() => setScannerOpen((v) => !v)}
              className="w-full h-10 gap-2"
            >
              <Camera className="size-4" />
              <span>{scannerOpen ? 'Закрыть камеру' : 'Камера'}</span>
            </Button>
          </div>
        </div>

        {scannerOpen && (
          <div className="pt-2">
            <BarcodeScannerPanel
              isOpen={scannerOpen}
              onClose={() => setScannerOpen(false)}
              onScan={(code) => {
                handleBarcodeLookup(code);
                setScannerOpen(false);
              }}
            />
          </div>
        )}
      </div>

      {/* Items Section */}
      {lines.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center space-y-2 border-dashed">
          <PackagePlus className="size-10 text-muted-foreground/50 mx-auto" />
          <div className="text-sm font-medium text-foreground">Позиции ещё не добавлены</div>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Отсканируйте штрихкод USB-сканером или камерой, либо найдите товар по названию выше.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Touch Cards (< md) */}
          <div className="space-y-3 md:hidden">
            {lines.map((line, index) => {
              const arrival = Math.max(0, parseNum(line.arrivalCostInput, 0));
              const discount = Math.min(100, Math.max(0, parseNum(line.discountInput, 0)));
              const selling = Math.max(0, parseNum(line.sellingPriceInput, 0));
              const netPrice = calcNetPrice(arrival, discount);
              const markup = calcMarkupPercent(netPrice, selling);

              return (
                <div
                  key={line.uid}
                  className={`surface-card virtual-card rounded-2xl p-3.5 space-y-3 ${
                    lastAddedUid === line.uid ? 'ring-2 ring-primary/50' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono text-muted-foreground">
                          #{index + 1}
                        </span>
                        <h3 className="text-sm font-semibold leading-snug break-words">
                          {line.name}
                        </h3>
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono mt-0.5 flex flex-wrap gap-x-2.5">
                        <span>{line.barcode}</span>
                        <span>
                          Ост: {line.stockQuantity} {line.measureUnit}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLine(line.uid)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                      aria-label="Удалить позицию"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>

                  {/* Quantity stepper */}
                  <div className="flex items-center justify-between gap-2 bg-muted/40 rounded-xl p-2">
                    <span className="text-xs text-muted-foreground font-medium">
                      Кол-во ({line.measureUnit})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        onClick={() => stepLineQty(line.uid, -1)}
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <Input
                        inputMode="decimal"
                        value={line.qtyInput}
                        onChange={(e) => updateLineField(line.uid, 'qtyInput', e.target.value)}
                        className="w-20 h-8 text-center font-mono font-semibold bg-background"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-8"
                        onClick={() => stepLineQty(line.uid, 1)}
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  {/* Prices Grid */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <span className="text-[11px] text-muted-foreground block">Цена накл.</span>
                      <Input
                        inputMode="decimal"
                        value={line.arrivalCostInput}
                        onChange={(e) =>
                          updateLineField(line.uid, 'arrivalCostInput', e.target.value)
                        }
                        className="h-9 font-mono text-xs bg-background/70"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] text-muted-foreground block">Скидка %</span>
                      <Input
                        inputMode="decimal"
                        value={line.discountInput}
                        onChange={(e) =>
                          updateLineField(line.uid, 'discountInput', e.target.value)
                        }
                        className="h-9 font-mono text-xs bg-background/70"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] text-primary font-medium block">Итого (сум)</span>
                      <Input
                        inputMode="decimal"
                        value={line.totalInput}
                        onChange={(e) =>
                          updateLineField(line.uid, 'totalInput', e.target.value)
                        }
                        className="h-9 font-mono text-xs font-semibold bg-primary/5 border-primary/30"
                      />
                    </div>
                  </div>

                  {/* Markup & Selling Price */}
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/40">
                    <div className="space-y-1">
                      <span
                        className={`text-[11px] block font-medium ${
                          markup < 0
                            ? 'text-destructive'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        Наценка %
                      </span>
                      <Input
                        inputMode="decimal"
                        value={line.markupInput}
                        onChange={(e) =>
                          updateLineField(line.uid, 'markupInput', e.target.value)
                        }
                        className={`h-9 font-mono text-xs bg-background/70 ${
                          markup < 0 ? 'text-destructive border-destructive/40' : ''
                        }`}
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] text-muted-foreground block font-medium">
                        Прод. цена
                      </span>
                      <Input
                        inputMode="decimal"
                        value={line.sellingPriceInput}
                        onChange={(e) =>
                          updateLineField(line.uid, 'sellingPriceInput', e.target.value)
                        }
                        className="h-9 font-mono text-xs font-semibold bg-background/70"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block surface-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 border-b border-border/70 text-xs text-muted-foreground">
                  <tr>
                    <th className="py-3 px-3 text-left w-10">№</th>
                    <th className="py-3 px-3 text-left min-w-[200px]">Товар</th>
                    <th className="py-3 px-3 text-right w-20">Остаток</th>
                    <th className="py-3 px-3 text-left w-24">Кол-во</th>
                    <th className="py-3 px-3 text-left w-28">Цена накл.</th>
                    <th className="py-3 px-3 text-left w-20">Скидка %</th>
                    <th className="py-3 px-3 text-left w-24">Наценка %</th>
                    <th className="py-3 px-3 text-left w-28">Прод. цена</th>
                    <th className="py-3 px-3 text-left w-32">Итого</th>
                    <th className="py-3 px-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {lines.map((line, index) => {
                    const arrival = Math.max(0, parseNum(line.arrivalCostInput, 0));
                    const discount = Math.min(100, Math.max(0, parseNum(line.discountInput, 0)));
                    const selling = Math.max(0, parseNum(line.sellingPriceInput, 0));
                    const netPrice = arrival * (1 - discount / 100);
                    const markup =
                      netPrice > 0 ? ((selling - netPrice) / netPrice) * 100 : 0;

                    return (
                      <tr
                        key={line.uid}
                        className={`hover:bg-accent/30 transition-colors ${
                          lastAddedUid === line.uid ? 'bg-primary/5' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 text-xs font-mono text-muted-foreground">
                          {index + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium leading-snug">{line.name}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            {line.barcode} · {line.measureUnit}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs text-muted-foreground">
                          {line.stockQuantity}
                        </td>
                        <td className="py-2.5 px-3">
                          <Input
                            inputMode="decimal"
                            value={line.qtyInput}
                            onChange={(e) =>
                              updateLineField(line.uid, 'qtyInput', e.target.value)
                            }
                            className="h-8 w-20 font-mono text-xs bg-background/70"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <Input
                            inputMode="decimal"
                            value={line.arrivalCostInput}
                            onChange={(e) =>
                              updateLineField(line.uid, 'arrivalCostInput', e.target.value)
                            }
                            className="h-8 w-28 font-mono text-xs bg-background/70"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <Input
                            inputMode="decimal"
                            value={line.discountInput}
                            onChange={(e) =>
                              updateLineField(line.uid, 'discountInput', e.target.value)
                            }
                            className="h-8 w-20 font-mono text-xs bg-background/70"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <Input
                            inputMode="decimal"
                            value={line.markupInput}
                            onChange={(e) =>
                              updateLineField(line.uid, 'markupInput', e.target.value)
                            }
                            className={`h-8 w-20 font-mono text-xs bg-background/70 ${
                              markup < 0
                                ? 'text-destructive border-destructive/40 font-semibold'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <Input
                            inputMode="decimal"
                            value={line.sellingPriceInput}
                            onChange={(e) =>
                              updateLineField(line.uid, 'sellingPriceInput', e.target.value)
                            }
                            className="h-8 w-28 font-mono text-xs font-medium bg-background/70"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <Input
                            inputMode="decimal"
                            value={line.totalInput}
                            onChange={(e) =>
                              updateLineField(line.uid, 'totalInput', e.target.value)
                            }
                            className="h-8 w-32 font-mono text-xs font-semibold bg-primary/5 border-primary/30"
                          />
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeLine(line.uid)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            aria-label="Удалить"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Summary Footer Card */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div>
            <span className="text-xs text-muted-foreground block">Позиций / кол-во</span>
            <span className="font-semibold">
              {lines.length} поз. / {Math.round(totals.totalQty * 1000) / 1000} ед.
            </span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Сумма по накладной</span>
            <span className="font-bold text-base text-foreground">
              {formatMoney(totals.totalArrival)}
            </span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">В продажных ценах</span>
            <span className="font-semibold text-primary">
              {formatMoney(totals.totalSelling)}
            </span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Ожид. маржа</span>
            <span
              className={`font-semibold ${
                totals.expectedProfit < 0
                  ? 'text-destructive'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatMoney(totals.expectedProfit)}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <Button
            variant="outline"
            onClick={handleSaveDraft}
            disabled={isSaving || !supplierId || lines.length === 0}
            className="h-10 px-4 gap-2 font-medium w-full sm:w-auto"
          >
            {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            <span>Сохранить черновик</span>
          </Button>
          <Button
            onClick={handleOpenConductDialog}
            disabled={isSaving || !supplierId || lines.length === 0}
            className="h-10 px-5 gap-2 font-semibold w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <CheckCircle2 className="size-4" />
            <span>Провести приёмку</span>
          </Button>
        </div>
      </div>

      {/* Conduct / Choose Payment Account Modal */}
      <Dialog open={conductModalOpen} onOpenChange={setConductModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-emerald-500" />
              <span>Проведение приёмки</span>
            </DialogTitle>
            <DialogDescription>
              Выберите счёт списания оплаты или оформите поставку под консигнацию (в долг).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="rounded-xl bg-muted/50 border border-border/60 p-3 flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Итого к проведению</span>
              <span className="text-base font-bold font-mono text-foreground">
                {formatMoney(totals.totalArrival)}
              </span>
            </div>

            {/* Account Selector */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Счёт оплаты *
              </Label>
              <Select
                value={selectedAccountId ? String(selectedAccountId) : undefined}
                onValueChange={(val) => setSelectedAccountId(Number(val))}
              >
                <SelectTrigger className="w-full h-10">
                  <SelectValue placeholder="Выберите счёт..." />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((acc) => (
                    <SelectItem key={acc.id} value={String(acc.id)}>
                      {acc.name} ({formatMoney(acc.value)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Consignment Toggle */}
            <div className="flex items-center justify-between rounded-xl border border-border/60 p-3 bg-card/50">
              <div className="space-y-0.5 pr-3">
                <Label htmlFor="supply-consignment" className="text-sm font-medium cursor-pointer">
                  Под консигнацию (в долг)
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Частичная оплата или отсрочка платежа поставщику
                </p>
              </div>
              <Switch
                id="supply-consignment"
                checked={isConsignment}
                onCheckedChange={setIsConsignment}
              />
            </div>

            {isConsignment && (
              <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="consignment-amount" className="text-xs font-medium">
                      Взнос сейчас (сум)
                    </Label>
                    <span className="text-[11px] text-muted-foreground font-mono">
                      В долг:{' '}
                      {formatMoney(
                        Math.max(
                          0,
                          totals.totalArrival - Math.max(0, parseNum(consignmentAmountInput, 0))
                        )
                      )}
                    </span>
                  </div>
                  <Input
                    id="consignment-amount"
                    inputMode="decimal"
                    value={consignmentAmountInput}
                    onChange={(e) => setConsignmentAmountInput(e.target.value)}
                    className="h-9 font-mono bg-background"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="consignment-comment" className="text-xs font-medium">
                    Комментарий к долгу
                  </Label>
                  <Input
                    id="consignment-comment"
                    value={consignmentComment}
                    onChange={(e) => setConsignmentComment(e.target.value)}
                    placeholder="Например: оплата через 7 дней"
                    className="h-9 bg-background"
                  />
                </div>
              </div>
            )}

            {/* Update Selling Prices Switch */}
            <div className="flex items-center justify-between rounded-xl border border-border/60 p-3 bg-card/50">
              <div className="space-y-0.5 pr-3">
                <Label htmlFor="supply-update-prices" className="text-sm font-medium cursor-pointer">
                  Обновлять продажные цены
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Применить указанные розничные цены к товарам в Umag
                </p>
              </div>
              <Switch
                id="supply-update-prices"
                checked={updateSellingPrices}
                onCheckedChange={setUpdateSellingPrices}
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConductModalOpen(false)}
              disabled={isSaving}
            >
              Отмена
            </Button>
            <Button
              type="button"
              onClick={handleConfirmConduct}
              disabled={isSaving || !selectedAccountId}
              className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {isSaving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
              <span>Подтвердить и провести</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SupplyBulkAddDialog
        open={bulkDialogOpen}
        onOpenChange={setBulkDialogOpen}
        supplierId={supplierId}
        supplierName={selectedSupplier?.name}
        existingBarcodes={existingBarcodes}
        onAddProducts={addBulkProductsToDraft}
      />
    </div>
  );
}
