import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/shared/auth';
import {
  STORE_ID,
  getUmagSessionToken,
  UMAG_API_VER,
  UMAG_CLIENT_VER,
  UMAG_REFERER,
} from '@/shared/api';
import type {
  CreateSupplyDraftPayload,
  SupplyMetaResponse,
  SupplyProductLookupDto,
  UmagPaymentAccountOption,
  UmagStoreConfigs,
  UmagSupplierBalance,
  UmagSupplierOption,
  UmagSuppliesListResponse,
  UmagSupplyDetails,
} from '../types';

const UMAG_BASE = 'https://api.umag.kz/rest/cabinet';

const COMMON_HEADERS = {
  'content-type': 'application/json',
  'accept': 'application/json, text/plain, */*',
  'api-ver': UMAG_API_VER,
  'client-ver': UMAG_CLIENT_VER,
  'referer': UMAG_REFERER,
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
};

interface RawUmagProductResponse {
  productStorePrice?: {
    storeId?: number;
    barcode?: number | string;
    arrivalCost?: number;
    sellingPrice?: number;
    wholesalePrice?: number;
    isHiddenOnScale?: boolean;
    numberOnScale?: number | null;
    additionalExpense?: number;
    editTime?: string;
    productId?: number;
  };
  product?: {
    auxAttrTypeID?: number;
    id: number;
    storeGroupId?: number;
    code?: string;
    barcode: number | string;
    name: string;
    fullName?: string | null;
    categoryId?: number | null;
    type?: number;
    measure?: number;
    isDeleted?: boolean;
    createTime?: number;
    editTime?: string;
  };
  categories?: Array<{ id: number; name?: string; [key: string]: unknown }>;
  productUnitList?: unknown[];
  stockQuantity?: number;
}

interface RawUmagCatalogItem {
  id: number;
  barcode?: number | string;
  code?: string;
  name: string;
  fullName?: string | null;
  type?: number;
  measure?: number;
  measureName?: string;
  arrivalCost?: number;
  sellingPrice?: number;
  stockQuantity?: number;
  aliases?: string;
  aliasList?: string[];
  weightAliasList?: string[];
  categoryName?: string;
}

async function requireAdminSession(): Promise<NextResponse | null> {
  const session = await getCurrentSession();
  if (!session || session.role !== 'ADMIN') {
    return NextResponse.json(
      { error: 'Доступ запрещен. Только администратор имеет доступ к приемкам' },
      { status: 403 }
    );
  }
  return null;
}

async function umagSupplyFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const url = path.startsWith('http') ? path : `${UMAG_BASE}${path}`;
  const doFetch = (token: string) =>
    fetch(url, {
      ...init,
      headers: {
        ...COMMON_HEADERS,
        ...(init.headers as Record<string, string> | undefined),
        authorization: token,
      },
    });

  let token = await getUmagSessionToken();
  let response = await doFetch(token);
  if (response.status === 401 || response.status === 403) {
    token = await getUmagSessionToken(true);
    response = await doFetch(token);
  }
  return response;
}

function handleServerError(error: unknown): NextResponse {
  const msg = error instanceof Error ? error.message : 'Неизвестная ошибка';
  return NextResponse.json(
    { error: `Внутренняя ошибка сервера: ${msg}` },
    { status: 500 }
  );
}

function roundMoney(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 1000) / 1000;
}

function roundPercent(val: number): number {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

async function fetchProductByBarcodeRaw(
  barcode: string
): Promise<RawUmagProductResponse | null> {
  const res = await umagSupplyFetch(
    `/nom/product/findProductByBarcode?showServices=false&showPackages=false&showDeleted=true&barcode=${encodeURIComponent(
      barcode.trim()
    )}&create=true&storeId=${STORE_ID}`
  );
  if (!res.ok) {
    return null;
  }
  const json = (await res.json()) as RawUmagProductResponse;
  if (!json?.product?.id) {
    return null;
  }
  return json;
}

function mapRawToLookupDto(raw: RawUmagProductResponse): SupplyProductLookupDto | null {
  if (!raw.product?.id) return null;
  const p = raw.product;
  const psp = raw.productStorePrice;
  const isWeight = p.type === 1 || p.measure === 1;
  return {
    productId: p.id,
    barcode: String(p.barcode ?? psp?.barcode ?? ''),
    name: p.name,
    measureUnit: isWeight ? 'кг.' : 'шт.',
    isWeight,
    stockQuantity: Number(raw.stockQuantity ?? 0),
    arrivalCost: Number(psp?.arrivalCost ?? 0),
    sellingPrice: Number(psp?.sellingPrice ?? 0),
    aliases: [],
    categoryName: raw.categories?.[0]?.name,
  };
}

async function fetchStoreConfigsRaw(): Promise<UmagStoreConfigs> {
  const res = await umagSupplyFetch(`/org/store/configs?storeId=${STORE_ID}`);
  if (!res.ok) return {};
  return (await res.json()) as UmagStoreConfigs;
}

async function buildUmagDraftBody(
  payload: CreateSupplyDraftPayload,
  configs: UmagStoreConfigs,
  supplyId?: number
) {
  if (!payload.supplierId || !Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('Укажите поставщика и добавьте хотя бы один товар');
  }

  const uniqueBarcodes = Array.from(
    new Set(payload.items.map((item) => String(item.barcode).trim()).filter(Boolean))
  );

  const productEntries = await Promise.all(
    uniqueBarcodes.map(async (bc) => [bc, await fetchProductByBarcodeRaw(bc)] as const)
  );
  const rawByBarcode = new Map<string, RawUmagProductResponse>();
  for (const [bc, raw] of productEntries) {
    if (raw) rawByBarcode.set(bc, raw);
  }

  let totalAmount = 0;

  const supplyProducts = payload.items.map((item, idx) => {
    const bc = String(item.barcode).trim();
    const found = rawByBarcode.get(bc);
    if (!found || !found.product) {
      throw new Error(`Товар со штрихкодом ${bc} не найден в системе Umag`);
    }

    const quantity = Number(item.quantity);
    const arrivalCost = Number(item.arrivalCost);
    const sellingPrice = Number(item.sellingPrice);
    const discount = Math.min(100, Math.max(0, Number(item.discount ?? 0)));

    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(`Некорректное количество для товара "${found.product.name}"`);
    }

    const discountedPrice = roundMoney(arrivalCost * (1 - discount / 100));
    const lineAmount = roundMoney(discountedPrice * quantity);
    totalAmount = roundMoney(totalAmount + lineAmount);

    const psp = found.productStorePrice;
    const priceBefore = Number(psp?.arrivalCost ?? arrivalCost);
    const oldSellingPrice = Number(psp?.sellingPrice ?? sellingPrice);
    const markupPct =
      discountedPrice > 0
        ? roundPercent(((sellingPrice - discountedPrice) / discountedPrice) * 100)
        : 0;

    return {
      ...(typeof item.id === 'number' && item.id > 0 ? { id: item.id } : {}),
      isDisabledSellingPrice: false,
      isVisiblePriceBefore: arrivalCost !== priceBefore,
      isVisibleOldSellingPrice: sellingPrice !== oldSellingPrice,
      __markupOrigin: markupPct,
      productDetail: {
        productUnits: found.productUnitList || [],
        product: {
          ...found.product,
          barcode: String(found.product.barcode ?? bc),
        },
        additionalCodes: [],
        arrivalCost: Number(psp?.arrivalCost ?? 0),
        sellingPrice: Number(psp?.sellingPrice ?? 0),
        wholesalePrice: Number(psp?.wholesalePrice ?? 0),
        markup: 0,
        packages: [],
        isPackage: false,
        isService: false,
        additionalExpense: Number(psp?.additionalExpense ?? 0),
        storeId: STORE_ID,
        productId: found.product.id,
        isHiddenOnScale: Boolean(psp?.isHiddenOnScale ?? false),
        numberOnScale: psp?.numberOnScale ?? null,
        productStorePrice: psp || {
          storeId: STORE_ID,
          barcode: /^\d+$/.test(bc) ? Number(bc) : bc,
          arrivalCost: 0,
          sellingPrice: 0,
          wholesalePrice: 0,
          isHiddenOnScale: false,
          numberOnScale: null,
          additionalExpense: 0,
          productId: found.product.id,
        },
        stockQuantity: Number(found.stockQuantity ?? 0),
        category: found.categories?.[0] ?? null,
        subCategory: { id: null },
      },
      quantity,
      arrivalCost,
      priceBefore,
      oldArrivalCost: arrivalCost,
      discount,
      sellingPrice,
      oldSellingPrice,
      sellingPriceCopy: sellingPrice,
      rowId: idx,
      price: discountedPrice,
      amount: lineAmount,
      oldAmount: lineAmount,
      oldMarkup: markupPct,
    };
  });

  const isoTime = payload.time ? new Date(payload.time).toISOString() : new Date().toISOString();
  const isConduct = Boolean(payload.conduct);
  const accountId = Number(payload.accountId);
  const isConsignment = Boolean(payload.isConsignment);
  const consignmentAmount = isConsignment ? roundMoney(Math.max(0, Number(payload.consignmentAmount ?? 0))) : 0;

  if (isConduct) {
    if (!Number.isFinite(accountId) || accountId <= 0) {
      throw new Error('Выберите счёт оплаты для проведения приёмки');
    }
    if (isConsignment && consignmentAmount > totalAmount) {
      throw new Error('Сумма взноса "Под консигнацию" не может превышать итоговую сумму');
    }
  }

  return {
    ...(typeof supplyId === 'number' && supplyId > 0 ? { id: supplyId } : {}),
    time: isoTime,
    amount: totalAmount,
    paymentType: isConduct ? (isConsignment ? 1 : 0) : 2,
    ...(isConduct
      ? {
          accountId,
          ...(isConsignment
            ? {
                consignmentAmount,
                consignmentComment: payload.consignmentComment?.trim() || '',
              }
            : {}),
        }
      : { payment: 0 }),
    supplyProducts,
    bonusProducts: [],
    overdueProducts: [],
    type: 0,
    isSupplyChange: true,
    isBindProductToSupplier: configs.isBindProductToSupplier ?? true,
    isSellingPriceChangeable:
      payload.isSellingPriceChangeable ?? configs.isSellingPriceChangeable ?? false,
    isSumSameProducts: configs.isSumSameProducts ?? true,
    isRestoreDeletedProducts: configs.isRestoreDeletedProducts ?? true,
    isStockQuantityAvailable: false,
    supplierId: Number(payload.supplierId),
    comment: payload.comment?.trim() || '',
  };
}

/**
 * GET /api/admin/supplies
 * Lists supplies with pagination and date filter
 */
export async function getSuppliesListHandler(request: Request) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const { searchParams } = new URL(request.url);
    const first = searchParams.get('first') || '0';
    const pageSize = searchParams.get('pageSize') || '50';

    const now = Date.now();
    const defaultFromTime = now - 7 * 24 * 60 * 60 * 1000;
    const fromTime = searchParams.get('fromTime') || String(defaultFromTime);
    const toTime = searchParams.get('toTime') || String(now);

    const response = await umagSupplyFetch(
      `/opr/supplies/all?first=${first}&pageSize=${pageSize}&fromTime=${fromTime}&toTime=${toTime}&storeId=${STORE_ID}`
    );

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `Ошибка Umag API (${response.status}): ${errText}` },
        { status: response.status }
      );
    }

    const data: UmagSuppliesListResponse = await response.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    return handleServerError(error);
  }
}

/**
 * POST /api/admin/supplies
 * Creates a draft supply (createTemplate) or creates and conducts it (create)
 */
export async function createSupplyDraftHandler(request: Request) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const payload = (await request.json()) as CreateSupplyDraftPayload;
    const configs = await fetchStoreConfigsRaw();
    const body = await buildUmagDraftBody(payload, configs);
    const endpoint = payload.conduct
      ? `/opr/supplies/create?storeId=${STORE_ID}`
      : `/opr/supplies/createTemplate?storeId=${STORE_ID}`;

    const response = await umagSupplyFetch(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        {
          error: `Ошибка ${payload.conduct ? 'проведения' : 'создания черновика'} Umag (${
            response.status
          }): ${errText}`,
        },
        { status: response.status }
      );
    }

    const data: UmagSupplyDetails = await response.json();
    return NextResponse.json(data, { status: 201 });
  } catch (error: unknown) {
    return handleServerError(error);
  }
}

/**
 * GET /api/admin/supplies/[id]
 * Retrieves single supply details including supplyProducts
 */
export async function getSupplyDetailsHandler(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'ID приемки не указан' }, { status: 400 });
    }

    const response = await umagSupplyFetch(`/opr/supplies/${id}?storeId=${STORE_ID}`);

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `Ошибка Umag API (${response.status}): ${errText}` },
        { status: response.status }
      );
    }

    const data: UmagSupplyDetails = await response.json();

    // Enrich supply products with aliasList/weightAliasList (PLU codes) from catalog search,
    // because /opr/supplies/{id} omits aliases on product objects.
    if (Array.isArray(data.supplyProducts) && data.supplyProducts.length > 0) {
      try {
        const uniqueBarcodes = Array.from(
          new Set(
            data.supplyProducts
              .map((p) => String(p.barcode ?? '').trim())
              .filter(Boolean)
          )
        );

        const catalogByBarcode = new Map<
          string,
          {
            aliases?: string;
            aliasList?: string[];
            weightAliasList?: string[];
            type?: number;
            measureName?: string;
            wholesalePrice?: number;
          }
        >();

        const CHUNK_SIZE = 100;
        for (let i = 0; i < uniqueBarcodes.length; i += CHUNK_SIZE) {
          const chunk = uniqueBarcodes.slice(i, i + CHUNK_SIZE);
          const catalogRes = await umagSupplyFetch(
            `/nom/product/search?storeId=${STORE_ID}`,
            {
              method: 'POST',
              body: JSON.stringify({
                barcodes: chunk.map((b) => (/^\d+$/.test(b) ? Number(b) : b)),
                first: 0,
                pageSize: chunk.length,
              }),
            }
          );

          if (catalogRes.ok) {
            const catalogData = (await catalogRes.json()) as {
              content?: Array<{
                barcode?: number | string;
                aliases?: string;
                aliasList?: string[];
                weightAliasList?: string[];
                type?: number;
                measureName?: string;
                wholesalePrice?: number;
              }>;
            };
            for (const item of catalogData.content || []) {
              const bc = String(item.barcode ?? '').trim();
              if (bc) {
                catalogByBarcode.set(bc, item);
              }
            }
          }
        }

        data.supplyProducts = data.supplyProducts.map((p) => {
          const bc = String(p.barcode ?? '').trim();
          const cat = catalogByBarcode.get(bc);
          if (!cat) return p;

          const resolvedAliases =
            cat.weightAliasList && cat.weightAliasList.length > 0
              ? cat.weightAliasList
              : cat.aliasList || [];

          return {
            ...p,
            product: p.product
              ? {
                  ...p.product,
                  aliases: cat.aliases,
                  aliasList: resolvedAliases,
                  weightAliasList: cat.weightAliasList || [],
                  measureName: cat.measureName,
                  ...(p.product.type === undefined && cat.type !== undefined ? { type: cat.type } : {}),
                }
              : {
                  id: p.id,
                  barcode: p.barcode,
                  name: p.draftName || 'Товар без названия',
                  type: cat.type,
                  aliases: cat.aliases,
                  aliasList: resolvedAliases,
                  weightAliasList: cat.weightAliasList || [],
                  measureName: cat.measureName,
                },
          };
        });
      } catch (enrichErr) {
        console.warn('[Supplies] Не удалось подгрузить PLU-коды из каталога:', enrichErr);
      }
    }

    return NextResponse.json(data);
  } catch (error: unknown) {
    return handleServerError(error);
  }
}

/**
 * PUT /api/admin/supplies/[id]
 * Updates a draft supply (editTemplate) or conducts an existing draft (provideTemplate)
 */
export async function updateSupplyDraftHandler(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const { id } = await params;
    const supplyId = Number(id);
    if (!Number.isFinite(supplyId) || supplyId <= 0) {
      return NextResponse.json({ error: 'Некорректный ID приемки' }, { status: 400 });
    }

    const payload = (await request.json()) as CreateSupplyDraftPayload;
    const configs = await fetchStoreConfigsRaw();
    const body = await buildUmagDraftBody(payload, configs, supplyId);
    const endpoint = payload.conduct
      ? `/opr/supplies/provideTemplate?storeId=${STORE_ID}`
      : `/opr/supplies/editTemplate?storeId=${STORE_ID}`;

    const response = await umagSupplyFetch(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        {
          error: `Ошибка ${payload.conduct ? 'проведения' : 'обновления черновика'} Umag (${
            response.status
          }): ${errText}`,
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    return handleServerError(error);
  }
}

/**
 * DELETE /api/admin/supplies/[id]
 * Deletes a draft supply (Черновик / removeTemplate)
 */
export async function deleteSupplyDraftHandler(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const { id } = await params;
    const supplyId = Number(id);
    if (!Number.isFinite(supplyId) || supplyId <= 0) {
      return NextResponse.json({ error: 'Некорректный ID приемки' }, { status: 400 });
    }

    const response = await umagSupplyFetch(
      `/opr/supplies/removeTemplate/${supplyId}?storeId=${STORE_ID}`,
      { method: 'DELETE' }
    );

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `Ошибка удаления черновика Umag (${response.status}): ${errText}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    return handleServerError(error);
  }
}

/**
 * GET /api/admin/supplies/meta
 * Returns suppliers list, payment accounts, and store configs needed by Supply Editor
 */
export async function getSupplyMetaHandler(request: Request) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const { searchParams } = new URL(request.url);
    const nameLike = searchParams.get('nameLike')?.trim() || '';
    const nameLikeParam = nameLike ? `&nameLike=${encodeURIComponent(nameLike)}` : '';

    const [suppliersRes, accountsRes, configs] = await Promise.all([
      umagSupplyFetch(
        `/org/agent/list-agent-names?agentType=SUPPLIER&first=0&pageSize=500${nameLikeParam}&storeId=${STORE_ID}`
      ),
      umagSupplyFetch(`/fin/account/list?storeId=${STORE_ID}`),
      fetchStoreConfigsRaw(),
    ]);

    if (!suppliersRes.ok) {
      const errText = await suppliersRes.text();
      return NextResponse.json(
        { error: `Ошибка загрузки поставщиков (${suppliersRes.status}): ${errText}` },
        { status: suppliersRes.status }
      );
    }

    const suppliers = (await suppliersRes.json()) as UmagSupplierOption[];
    let accounts: UmagPaymentAccountOption[] = [];

    if (accountsRes.ok) {
      const accJson = (await accountsRes.json()) as {
        accounts?: Array<{
          id: number;
          name: string;
          type: string;
          value: number;
          deleted?: boolean;
        }>;
        pos?: Array<{ accountId: number; name: string }>;
      };
      const posByAccountId = new Map<number, string>();
      for (const p of accJson.pos || []) {
        if (p?.accountId) posByAccountId.set(p.accountId, p.name);
      }
      accounts = (accJson.accounts || [])
        .filter((a) => !a.deleted)
        .map((a) => ({
          id: a.id,
          name: a.type === 'POS' ? posByAccountId.get(a.id) || a.name : a.name,
          type: a.type,
          value: Number(a.value ?? 0),
        }));
    }

    const responseBody: SupplyMetaResponse = {
      suppliers: Array.isArray(suppliers) ? suppliers : [],
      accounts,
      configs,
    };
    return NextResponse.json(responseBody);
  } catch (error: unknown) {
    return handleServerError(error);
  }
}

/**
 * GET /api/admin/supplies/suppliers/[id]
 * Returns supplier card + current balance/debt
 */
export async function getSupplierBalanceHandler(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const { id } = await params;
    const agentId = Number(id);
    if (!Number.isFinite(agentId) || agentId <= 0) {
      return NextResponse.json({ error: 'Некорректный ID поставщика' }, { status: 400 });
    }

    const [accountsRes, agentRes] = await Promise.all([
      umagSupplyFetch(`/fin/account/list-agent-accounts?agentId=${agentId}&storeId=${STORE_ID}`),
      umagSupplyFetch(`/org/agent/get/${agentId}?storeId=${STORE_ID}`),
    ]);

    if (!accountsRes.ok || !agentRes.ok) {
      return NextResponse.json(
        { error: 'Не удалось получить баланс поставщика в Umag' },
        { status: 502 }
      );
    }

    const accounts = (await accountsRes.json()) as Array<{
      id: number;
      name: string;
      type: string;
      value: number;
    }>;
    const agent = (await agentRes.json()) as {
      id: number;
      name: string;
      legalName?: string | null;
      bin?: string | null;
      phone?: string | null;
      actualAddress?: string | null;
      legalAddress?: string | null;
    };

    const mainAccount = accounts.find((a) => a.type === 'AGENT_MAIN') || accounts[0];
    const result: UmagSupplierBalance = {
      id: agent.id,
      name: agent.name,
      legalName: agent.legalName ?? null,
      bin: agent.bin ?? null,
      phone: agent.phone ?? null,
      address: agent.actualAddress || agent.legalAddress || null,
      balance: Number(mainAccount?.value ?? 0),
      accountName: mainAccount?.name ?? null,
    };
    return NextResponse.json(result);
  } catch (error: unknown) {
    return handleServerError(error);
  }
}

function mapCatalogItemToLookupDto(item: RawUmagCatalogItem): SupplyProductLookupDto {
  const isWeight = item.type === 1 || item.measure === 1;
  return {
    productId: item.id,
    barcode: String(item.barcode ?? item.code ?? ''),
    name: item.name,
    measureUnit: item.measureName || (isWeight ? 'кг.' : 'шт.'),
    isWeight,
    stockQuantity: Number(item.stockQuantity ?? 0),
    arrivalCost: Number(item.arrivalCost ?? 0),
    sellingPrice: Number(item.sellingPrice ?? 0),
    aliases: item.weightAliasList?.length ? item.weightAliasList : item.aliasList || [],
    categoryName: item.categoryName,
  };
}

/**
 * GET /api/admin/supplies/products?barcode=... OR ?query=...
 * Looks up products by exact barcode or partial name/catalog search
 */
export async function lookupSupplyProductsHandler(request: Request) {
  try {
    const authErr = await requireAdminSession();
    if (authErr) return authErr;

    const { searchParams } = new URL(request.url);
    const barcode = searchParams.get('barcode')?.trim() || '';
    const query = searchParams.get('query')?.trim() || '';
    const mode = searchParams.get('mode')?.trim() || '';

    if (barcode) {
      const found = await fetchProductByBarcodeRaw(barcode);
      const dto = found ? mapRawToLookupDto(found) : null;
      return NextResponse.json({ items: dto ? [dto] : [] });
    }

    if (mode === 'catalog') {
      const first = Math.max(0, Number(searchParams.get('first') || 0));
      const pageSize = Math.min(100, Math.max(10, Number(searchParams.get('pageSize') || 40)));
      const supplierId = Number(searchParams.get('supplierId') || 0);

      const searchBody: {
        first: number;
        pageSize: number;
        types: number[];
        fullSearchCriteria?: string;
        supplierIds?: number[];
      } = {
        first,
        pageSize,
        types: [0, 1, 2],
      };
      if (query) {
        searchBody.fullSearchCriteria = query;
      }
      if (Number.isFinite(supplierId) && supplierId > 0) {
        searchBody.supplierIds = [supplierId];
      }

      const catalogRes = await umagSupplyFetch(`/nom/product/search?storeId=${STORE_ID}`, {
        method: 'POST',
        body: JSON.stringify(searchBody),
      });

      if (!catalogRes.ok) {
        const errText = await catalogRes.text();
        return NextResponse.json(
          { error: `Ошибка каталога Umag (${catalogRes.status}): ${errText}` },
          { status: catalogRes.status }
        );
      }

      const catalogJson = (await catalogRes.json()) as {
        totalCount?: number;
        content?: RawUmagCatalogItem[];
      };

      return NextResponse.json({
        items: (catalogJson.content || []).map(mapCatalogItemToLookupDto),
        totalCount: Number(catalogJson.totalCount ?? 0),
      });
    }

    if (!query || query.length < 2) {
      return NextResponse.json({ items: [] });
    }

    const itemsById = new Map<number, SupplyProductLookupDto>();

    if (/^\d{4,}$/.test(query)) {
      const exactRaw = await fetchProductByBarcodeRaw(query);
      const exactDto = exactRaw ? mapRawToLookupDto(exactRaw) : null;
      if (exactDto) {
        itemsById.set(exactDto.productId, exactDto);
      }
    }

    const [byPartRes, searchRes] = await Promise.all([
      umagSupplyFetch(
        `/nom/product/by-part?namePart=${encodeURIComponent(
          query
        )}&limit=20&productTypes=0&productTypes=1&productTypes=2&storeId=${STORE_ID}`
      ),
      umagSupplyFetch(`/nom/product/search?storeId=${STORE_ID}`, {
        method: 'POST',
        body: JSON.stringify({
          first: 0,
          pageSize: 20,
          fullSearchCriteria: query,
          types: [0, 1, 2],
        }),
      }),
    ]);

    if (searchRes.ok) {
      const searchJson = (await searchRes.json()) as { content?: RawUmagCatalogItem[] };
      for (const item of searchJson.content || []) {
        if (item?.id && !itemsById.has(item.id)) {
          itemsById.set(item.id, mapCatalogItemToLookupDto(item));
        }
      }
    }

    if (byPartRes.ok && itemsById.size < 20) {
      const partList = (await byPartRes.json()) as Array<{
        id: number;
        barcode?: number | string;
        code?: string;
        name: string;
        type?: number;
        measure?: number;
      }>;
      const missingBarcodes = (Array.isArray(partList) ? partList : [])
        .filter((p) => p?.id && !itemsById.has(p.id) && p.barcode)
        .slice(0, 15)
        .map((p) => String(p.barcode));

      if (missingBarcodes.length > 0) {
        const enrichRes = await umagSupplyFetch(`/nom/product/search?storeId=${STORE_ID}`, {
          method: 'POST',
          body: JSON.stringify({
            barcodes: missingBarcodes.map((b) => (/^\d+$/.test(b) ? Number(b) : b)),
            first: 0,
            pageSize: missingBarcodes.length,
          }),
        });
        if (enrichRes.ok) {
          const enrichJson = (await enrichRes.json()) as { content?: RawUmagCatalogItem[] };
          for (const item of enrichJson.content || []) {
            if (item?.id && !itemsById.has(item.id)) {
              itemsById.set(item.id, mapCatalogItemToLookupDto(item));
            }
          }
        }
      }
    }

    return NextResponse.json({ items: Array.from(itemsById.values()).slice(0, 20) });
  } catch (error: unknown) {
    return handleServerError(error);
  }
}
