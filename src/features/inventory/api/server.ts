import { NextResponse } from 'next/server';
import { db } from '@/shared/db';
import { getCurrentSession, type SessionUser } from '@/shared/auth';
import {
  canUserAccessInventory,
  isInventoryEnabledForConsultants,
  setInventoryEnabledForConsultants,
} from '../lib/inventory-settings';
import {
  lookupUmagProductByBarcode,
  searchUmagStock,
  fetchNegativeStockProducts,
  createUmagOprDocument,
  addProductsToUmagOprDocument,
  setUmagOprDocumentComment,
  provideUmagOprDocument,
} from './umag-inventory';
import type {
  InventoryItemDto,
  InventorySessionDto,
  InventorySessionSummaryDto,
} from '../types';
import type { InventoryItem, InventorySession } from '@prisma/client';

function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function mapItem(item: InventoryItem): InventoryItemDto {
  const diffQty = roundQty(item.actualQty - item.expectedQty);
  return {
    id: item.id,
    sessionId: item.sessionId,
    barcode: item.barcode,
    productId: item.productId,
    name: item.name,
    measureUnit: item.measureUnit,
    isWeight: item.isWeight,
    expectedQty: item.expectedQty,
    actualQty: item.actualQty,
    arrivalCost: item.arrivalCost,
    sellingPrice: item.sellingPrice,
    diffQty,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

function mapSession(session: InventorySession & { items: InventoryItem[] }): InventorySessionDto {
  return {
    id: session.id,
    title: session.title,
    comment: session.comment,
    status: session.status,
    createdById: session.createdById,
    createdByName: session.createdByName,
    createdByRole: session.createdByRole,
    umagDebitId: session.umagDebitId,
    umagDebitState: session.umagDebitState,
    umagDecomId: session.umagDecomId,
    umagDecomState: session.umagDecomState,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
    completedAt: session.completedAt ? session.completedAt.toISOString() : null,
    items: session.items.map(mapItem),
  };
}

async function requireInventoryAccess(): Promise<
  | { session: SessionUser; errorResponse?: never }
  | { session?: never; errorResponse: NextResponse }
> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Требуется авторизация' },
        { status: 401 }
      ),
    };
  }

  const allowed = await canUserAccessInventory(session);
  if (!allowed) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Доступ к инвентаризации отключён администратором' },
        { status: 403 }
      ),
    };
  }

  return { session };
}

/**
 * GET /api/inventory/settings
 * Returns consultant permission state and current user's access flag.
 */
export async function getInventorySettingsHandler() {
  try {
    const session = await getCurrentSession();
    const consultantEnabled = await isInventoryEnabledForConsultants();
    const canAccess = session ? session.role === 'ADMIN' || consultantEnabled : false;
    return NextResponse.json({ consultantEnabled, canAccess });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка загрузки настроек';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * POST /api/inventory/settings
 * Admin-only toggle for consultant inventory access.
 */
export async function updateInventorySettingsHandler(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Только администратор может управлять доступом к инвентаризации' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const enabled = Boolean(body?.consultantEnabled);
    await setInventoryEnabledForConsultants(enabled);

    return NextResponse.json({ consultantEnabled: enabled, canAccess: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка сохранения настроек';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * GET /api/inventory/stock?barcode=... | ?query=...
 */
export async function getInventoryStockHandler(request: Request) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const barcode = searchParams.get('barcode')?.trim();
    const query = searchParams.get('query')?.trim() || '';

    if (barcode) {
      const product = await lookupUmagProductByBarcode(barcode);
      return NextResponse.json({ product });
    }

    const result = await searchUmagStock(query, 30);
    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка поиска остатков U-Mag';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * GET /api/inventory
 * Lists inventory sessions with summary counts.
 */
export async function listInventorySessionsHandler() {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const sessions = await db.inventorySession.findMany({
      orderBy: [{ createdAt: 'desc' }],
      include: { items: true },
    });

    const summaries: InventorySessionSummaryDto[] = sessions.map((s) => {
      let surplusCount = 0;
      let shortageCount = 0;
      for (const item of s.items) {
        const diff = roundQty(item.actualQty - item.expectedQty);
        if (diff > 0.0005) surplusCount += 1;
        else if (diff < -0.0005) shortageCount += 1;
      }

      return {
        id: s.id,
        title: s.title,
        comment: s.comment,
        status: s.status,
        createdById: s.createdById,
        createdByName: s.createdByName,
        createdByRole: s.createdByRole,
        umagDebitId: s.umagDebitId,
        umagDebitState: s.umagDebitState,
        umagDecomId: s.umagDecomId,
        umagDecomState: s.umagDecomState,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        completedAt: s.completedAt ? s.completedAt.toISOString() : null,
        itemsCount: s.items.length,
        surplusCount,
        shortageCount,
      };
    });

    return NextResponse.json({ sessions: summaries });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка загрузки инвентаризаций';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * POST /api/inventory
 * Creates a new inventory session.
 */
export async function createInventorySessionHandler(request: Request) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json().catch(() => ({}));
    const rawTitle = typeof body?.title === 'string' ? body.title.trim() : '';
    const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';

    const nowLabel = new Date().toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const created = await db.inventorySession.create({
      data: {
        title: rawTitle || `Инвентаризация от ${nowLabel}`,
        comment,
        createdById: auth.session.id,
        createdByName: auth.session.name,
        createdByRole: auth.session.role,
      },
      include: { items: true },
    });

    return NextResponse.json({ session: mapSession(created) }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка создания инвентаризации';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * GET /api/inventory/[id]
 */
export async function getInventorySessionHandler(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await params;
    const record = await db.inventorySession.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { updatedAt: 'desc' },
        },
      },
    });

    if (!record) {
      return NextResponse.json({ error: 'Инвентаризация не найдена' }, { status: 404 });
    }

    return NextResponse.json({ session: mapSession(record) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка загрузки инвентаризации';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * PATCH /api/inventory/[id]
 */
export async function updateInventorySessionHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await params;
    const existing = await db.inventorySession.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Инвентаризация не найдена' }, { status: 404 });
    }

    const body = await request.json();
    const dataToUpdate: {
      title?: string;
      comment?: string;
      status?: 'IN_PROGRESS' | 'CANCELLED';
    } = {};

    if (typeof body?.title === 'string' && body.title.trim()) {
      dataToUpdate.title = body.title.trim();
    }
    if (typeof body?.comment === 'string') {
      dataToUpdate.comment = body.comment.trim();
    }
    if (body?.status === 'CANCELLED' && existing.status === 'IN_PROGRESS') {
      dataToUpdate.status = 'CANCELLED';
    }

    const updated = await db.inventorySession.update({
      where: { id },
      data: dataToUpdate,
      include: {
        items: { orderBy: { updatedAt: 'desc' } },
      },
    });

    return NextResponse.json({ session: mapSession(updated) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка обновления инвентаризации';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * DELETE /api/inventory/[id]
 */
export async function deleteInventorySessionHandler(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await params;
    const existing = await db.inventorySession.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Инвентаризация не найдена' }, { status: 404 });
    }

    if (existing.status !== 'IN_PROGRESS' && auth.session.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Удалить завершённую инвентаризацию может только администратор' },
        { status: 403 }
      );
    }

    await db.inventorySession.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка удаления инвентаризации';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * POST /api/inventory/[id]/items
 * Adds or updates a scanned product in an active inventory session.
 * Repeat scans with deltaQty add to existing actualQty (for items stored in multiple places).
 */
export async function upsertInventoryItemHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await params;
    const sessionRecord = await db.inventorySession.findUnique({ where: { id } });
    if (!sessionRecord) {
      return NextResponse.json({ error: 'Инвентаризация не найдена' }, { status: 404 });
    }
    if (sessionRecord.status !== 'IN_PROGRESS') {
      return NextResponse.json(
        { error: 'Нельзя изменять позиции после отправки в U-Mag' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const rawBarcode = String(body?.barcode || '').trim();
    if (!rawBarcode) {
      return NextResponse.json({ error: 'Штрихкод обязателен' }, { status: 400 });
    }

    let productName = typeof body?.name === 'string' ? body.name.trim() : '';
    let measureUnit = typeof body?.measureUnit === 'string' ? body.measureUnit : 'шт.';
    let isWeight = Boolean(body?.isWeight);
    let productId: number | null = typeof body?.productId === 'number' ? body.productId : null;
    let expectedQty = typeof body?.expectedQty === 'number' ? Number(body.expectedQty) : NaN;
    let arrivalCost = typeof body?.arrivalCost === 'number' ? Number(body.arrivalCost) : 0;
    let sellingPrice = typeof body?.sellingPrice === 'number' ? Number(body.sellingPrice) : 0;
    let resolvedBarcode = rawBarcode;

    // Fetch authoritative details/stock from U-Mag if caller didn't provide them
    if (!productName || Number.isNaN(expectedQty)) {
      const umagProduct = await lookupUmagProductByBarcode(rawBarcode);
      if (!umagProduct) {
        return NextResponse.json(
          { error: `Товар со штрихкодом ${rawBarcode} не найден в U-Mag` },
          { status: 404 }
        );
      }
      resolvedBarcode = umagProduct.barcode;
      productName = umagProduct.name;
      measureUnit = umagProduct.measureUnit;
      isWeight = umagProduct.isWeight;
      productId = umagProduct.productId;
      expectedQty = umagProduct.stockQuantity;
      arrivalCost = umagProduct.arrivalCost;
      sellingPrice = umagProduct.sellingPrice;
    }

    const existingItem = await db.inventoryItem.findUnique({
      where: {
        sessionId_barcode: {
          sessionId: id,
          barcode: resolvedBarcode,
        },
      },
    });

    const hasSetActual = typeof body?.setActualQty === 'number' && !Number.isNaN(body.setActualQty);
    const hasDelta = typeof body?.deltaQty === 'number' && !Number.isNaN(body.deltaQty);

    let nextActualQty: number;
    if (hasSetActual) {
      nextActualQty = Math.max(0, roundQty(Number(body.setActualQty)));
    } else {
      const delta = hasDelta ? Number(body.deltaQty) : 1;
      const baseQty = existingItem ? existingItem.actualQty : 0;
      nextActualQty = Math.max(0, roundQty(baseQty + delta));
    }

    const savedItem = existingItem
      ? await db.inventoryItem.update({
          where: { id: existingItem.id },
          data: {
            actualQty: nextActualQty,
            expectedQty: roundQty(expectedQty),
            arrivalCost,
            sellingPrice,
            name: productName,
            measureUnit,
            isWeight,
            ...(productId !== null ? { productId } : {}),
          },
        })
      : await db.inventoryItem.create({
          data: {
            sessionId: id,
            barcode: resolvedBarcode,
            productId,
            name: productName,
            measureUnit,
            isWeight,
            expectedQty: roundQty(expectedQty),
            actualQty: nextActualQty,
            arrivalCost,
            sellingPrice,
          },
        });

    return NextResponse.json({
      item: mapItem(savedItem),
      wasIncremented: Boolean(existingItem && !hasSetActual),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка сохранения позиции';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * DELETE /api/inventory/[id]/items?itemId=...
 */
export async function deleteInventoryItemHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const itemId = searchParams.get('itemId')?.trim();
    if (!itemId) {
      return NextResponse.json({ error: 'Не указан itemId' }, { status: 400 });
    }

    const sessionRecord = await db.inventorySession.findUnique({ where: { id } });
    if (!sessionRecord || sessionRecord.status !== 'IN_PROGRESS') {
      return NextResponse.json(
        { error: 'Нельзя удалять позиции после отправки инвентаризации' },
        { status: 400 }
      );
    }

    await db.inventoryItem.deleteMany({
      where: { id: itemId, sessionId: id },
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка удаления позиции';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * POST /api/inventory/[id]/refresh-stock
 * Refreshes expectedQty and prices from U-Mag for all items in an IN_PROGRESS session.
 */
export async function refreshInventoryStockHandler(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await params;
    const sessionRecord = await db.inventorySession.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!sessionRecord) {
      return NextResponse.json({ error: 'Инвентаризация не найдена' }, { status: 404 });
    }
    if (sessionRecord.status !== 'IN_PROGRESS') {
      return NextResponse.json(
        { error: 'Обновление остатков доступно только для активной инвентаризации' },
        { status: 400 }
      );
    }

    for (const item of sessionRecord.items) {
      const fresh = await lookupUmagProductByBarcode(item.barcode);
      if (fresh) {
        await db.inventoryItem.update({
          where: { id: item.id },
          data: {
            expectedQty: roundQty(fresh.stockQuantity),
            arrivalCost: fresh.arrivalCost,
            sellingPrice: fresh.sellingPrice,
          },
        });
      }
    }

    const updated = await db.inventorySession.findUnique({
      where: { id },
      include: { items: { orderBy: { updatedAt: 'desc' } } },
    });

    return NextResponse.json({ session: updated ? mapSession(updated) : null });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка обновления остатков';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

async function submitSessionToUmagInternal(
  sessionRecord: InventorySession & { items: InventoryItem[] },
  mode: 'draft' | 'provide'
): Promise<{ session: InventorySessionDto; message: string }> {
  const id = sessionRecord.id;
  const docComment = sessionRecord.comment.trim()
    ? `${sessionRecord.title}: ${sessionRecord.comment.trim()}`
    : `${sessionRecord.title} (${sessionRecord.createdByName})`;

  const surpluses = sessionRecord.items
    .map((item) => ({ item, diff: roundQty(item.actualQty - item.expectedQty) }))
    .filter((entry) => entry.diff > 0.0005);

  const shortages = sessionRecord.items
    .map((item) => ({ item, diff: roundQty(item.expectedQty - item.actualQty) }))
    .filter((entry) => entry.diff > 0.0005);

  if (surpluses.length === 0 && shortages.length === 0) {
    const completed = await db.inventorySession.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
      },
      include: { items: { orderBy: { updatedAt: 'desc' } } },
    });
    return {
      session: mapSession(completed),
      message: 'Расхождений нет — документы в U-Mag не требуются',
    };
  }

  let debitId = sessionRecord.umagDebitId;
  let debitState = sessionRecord.umagDebitState;
  let decomId = sessionRecord.umagDecomId;
  let decomState = sessionRecord.umagDecomState;

  // 1. Surpluses -> Оприходование (debits)
  if (surpluses.length > 0) {
    if (!debitId) {
      const createdDebit = await createUmagOprDocument('debits');
      debitId = createdDebit.id;
      debitState = 'DRF';

      await db.inventorySession.update({
        where: { id },
        data: { umagDebitId: debitId, umagDebitState: debitState },
      });

      await addProductsToUmagOprDocument(
        'debits',
        debitId,
        surpluses.map((s) => ({
          barcode: s.item.barcode,
          quantity: s.diff,
        }))
      );

      await setUmagOprDocumentComment('debits', debitId, docComment);
    }

    if (mode === 'provide' && debitState !== 'PRV') {
      const provided = await provideUmagOprDocument('debits', debitId);
      debitState = provided.state || 'PRV';
      await db.inventorySession.update({
        where: { id },
        data: { umagDebitState: debitState },
      });
    }
  }

  // 2. Shortages -> Списание (decommissions)
  if (shortages.length > 0) {
    if (!decomId) {
      const createdDecom = await createUmagOprDocument('decommissions');
      decomId = createdDecom.id;
      decomState = 'DRF';

      await db.inventorySession.update({
        where: { id },
        data: { umagDecomId: decomId, umagDecomState: decomState },
      });

      await addProductsToUmagOprDocument(
        'decommissions',
        decomId,
        shortages.map((s) => ({
          barcode: s.item.barcode,
          quantity: s.diff,
          price: s.item.arrivalCost,
          comment: '',
          type: 0, // "Другое"
        }))
      );

      await setUmagOprDocumentComment('decommissions', decomId, docComment);
    }

    if (mode === 'provide' && decomState !== 'PRV') {
      const provided = await provideUmagOprDocument('decommissions', decomId);
      decomState = provided.state || 'PRV';
      await db.inventorySession.update({
        where: { id },
        data: { umagDecomState: decomState },
      });
    }
  }

  const finalStatus = mode === 'provide' ? 'COMPLETED' : 'DRAFT_SENT';
  const updatedSession = await db.inventorySession.update({
    where: { id },
    data: {
      status: finalStatus,
      umagDebitId: debitId,
      umagDebitState: debitState,
      umagDecomId: decomId,
      umagDecomState: decomState,
      ...(finalStatus === 'COMPLETED' ? { completedAt: new Date() } : {}),
    },
    include: { items: { orderBy: { updatedAt: 'desc' } } },
  });

  return {
    session: mapSession(updatedSession),
    message:
      mode === 'provide'
        ? 'Документы созданы и проведены в U-Mag!'
        : 'Черновики сохранены в U-Mag!',
  };
}

/**
 * POST /api/inventory/[id]/submit
 * Creates and optionally provides ("Провести") U-Mag Debit (surplus) and Decommission (shortage) docs.
 */
export async function submitInventoryToUmagHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const mode: 'draft' | 'provide' = body?.mode === 'provide' ? 'provide' : 'draft';

    const sessionRecord = await db.inventorySession.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!sessionRecord) {
      return NextResponse.json({ error: 'Инвентаризация не найдена' }, { status: 404 });
    }
    if (sessionRecord.status === 'COMPLETED') {
      return NextResponse.json({ error: 'Инвентаризация уже проведена в U-Mag' }, { status: 400 });
    }
    if (sessionRecord.status === 'CANCELLED') {
      return NextResponse.json({ error: 'Инвентаризация отменена' }, { status: 400 });
    }
    if (sessionRecord.items.length === 0) {
      return NextResponse.json({ error: 'Добавьте хотя бы один товар перед отправкой' }, { status: 400 });
    }

    const result = await submitSessionToUmagInternal(sessionRecord, mode);
    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка отправки инвентаризации в U-Mag';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * GET /api/inventory/negative-stock
 * Lists all store items whose current stockQuantity is negative (< 0).
 */
export async function getNegativeStockHandler() {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const items = await fetchNegativeStockProducts();
    const totalAmount = items.reduce(
      (sum, item) => sum + Math.abs(item.stockQuantity) * item.arrivalCost,
      0
    );

    return NextResponse.json({
      count: items.length,
      totalAmount: Math.round(totalAmount * 100) / 100,
      items,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка загрузки минусовых остатков из U-Mag';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * POST /api/inventory/negative-stock
 * Creates an InventorySession from negative-stock items (expectedQty < 0, actualQty = 0),
 * and optionally submits/provides the resulting Oприходование (Debit) document in U-Mag.
 */
export async function zeroNegativeStockHandler(request: Request) {
  try {
    const auth = await requireInventoryAccess();
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json().catch(() => ({}));
    const mode: 'session' | 'draft' | 'provide' =
      body?.mode === 'provide' ? 'provide' : body?.mode === 'draft' ? 'draft' : 'session';
    const selectedBarcodes = Array.isArray(body?.barcodes)
      ? new Set(body.barcodes.map((b: unknown) => String(b).trim()).filter(Boolean))
      : null;

    const allNegative = await fetchNegativeStockProducts();
    const targetItems = selectedBarcodes
      ? allNegative.filter((item) => selectedBarcodes.has(item.barcode))
      : allNegative;

    if (targetItems.length === 0) {
      return NextResponse.json(
        { error: 'Не найдено товаров с отрицательным остатком для обнуления' },
        { status: 400 }
      );
    }

    const nowLabel = new Date().toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const title =
      typeof body?.title === 'string' && body.title.trim()
        ? body.title.trim()
        : `Обнуление минусовых остатков от ${nowLabel}`;
    const comment =
      typeof body?.comment === 'string' && body.comment.trim()
        ? body.comment.trim()
        : `Выведение в 0 (${targetItems.length} поз.)`;

    const createdSession = await db.inventorySession.create({
      data: {
        title,
        comment,
        createdById: auth.session.id,
        createdByName: auth.session.name,
        createdByRole: auth.session.role,
        items: {
          createMany: {
            data: targetItems.map((item) => ({
              barcode: item.barcode,
              productId: item.productId,
              name: item.name,
              measureUnit: item.measureUnit,
              isWeight: item.isWeight,
              expectedQty: roundQty(item.stockQuantity),
              actualQty: 0,
              arrivalCost: item.arrivalCost,
              sellingPrice: item.sellingPrice,
            })),
          },
        },
      },
      include: { items: { orderBy: { updatedAt: 'desc' } } },
    });

    if (mode === 'session') {
      return NextResponse.json(
        {
          session: mapSession(createdSession),
          message: `Создана ведомость с ${targetItems.length} минусовыми позициями`,
        },
        { status: 201 }
      );
    }

    const result = await submitSessionToUmagInternal(createdSession, mode);
    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка обнуления минусовых остатков';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
