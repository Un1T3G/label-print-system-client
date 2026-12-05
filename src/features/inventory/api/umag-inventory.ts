import {
  STORE_ID,
  getUmagSessionToken,
  UMAG_API_VER,
  UMAG_CLIENT_VER,
  UMAG_REFERER,
} from '@/shared/api';
import type { UmagStockProductDto } from '../types';

export type UmagOprDocumentKind = 'debits' | 'decommissions';

export interface UmagOprDocumentResponse {
  id: number;
  storeId: number;
  state: string;
  amount: number;
  docTime: string;
  comment: string;
}

export interface UmagDebitProductPayload {
  barcode: string;
  quantity: number;
}

export interface UmagDecomProductPayload {
  barcode: string;
  quantity: number;
  price: number;
  comment: string;
  type: number;
}

const UMAG_BASE_URL = 'https://api.umag.kz';

async function umagFetch<T>(
  pathWithQuery: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const hasBody = options.body !== undefined;
  const serializedBody = hasBody ? JSON.stringify(options.body) : undefined;

  const doFetch = async (token: string) => {
    const headers: Record<string, string> = {
      authorization: token,
      accept: 'application/json, text/plain, */*',
      'api-ver': UMAG_API_VER,
      'client-ver': UMAG_CLIENT_VER,
      referer: UMAG_REFERER,
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
    };

    if (hasBody) {
      headers['content-type'] = 'application/json';
    }

    return await fetch(`${UMAG_BASE_URL}${pathWithQuery}`, {
      method,
      headers,
      body: serializedBody,
    });
  };

  let token = await getUmagSessionToken();
  let res = await doFetch(token);

  if (res.status === 401 || res.status === 403) {
    token = await getUmagSessionToken(true);
    res = await doFetch(token);
  }

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Ошибка U-Mag API (${res.status}): ${errorText}`);
  }

  const text = await res.text();
  if (!text) {
    return {} as T;
  }
  return JSON.parse(text) as T;
}

interface RawUmagStockFindItem {
  name?: string;
  fullName?: string;
  measureUnit?: string;
  measureUnitCode?: number;
  barcode?: number | string;
  type?: number;
  stockQuantity?: number;
  aliases?: string[] | null;
  productDetails?: {
    title?: string;
    measureUnit?: string;
    measureUnitCode?: number;
    type?: number;
    arrivalCost?: number;
    sellingPrice?: number;
    stockQuantity?: number;
  };
}

interface RawUmagStockFindResponse {
  count: number;
  data: RawUmagStockFindItem[];
}

function mapStockItem(item: RawUmagStockFindItem): UmagStockProductDto {
  const measureUnit =
    item.productDetails?.measureUnit ||
    item.measureUnit ||
    (item.type === 1 || item.measureUnitCode === 1 ? 'кг.' : 'шт.');
  const isWeight =
    item.type === 1 ||
    item.measureUnitCode === 1 ||
    item.productDetails?.type === 1 ||
    item.productDetails?.measureUnitCode === 1 ||
    measureUnit.toLowerCase().includes('кг');

  return {
    barcode: String(item.barcode ?? '').trim(),
    productId: null,
    name: item.productDetails?.title || item.name || item.fullName || 'Без названия',
    measureUnit,
    isWeight,
    stockQuantity: Number(item.stockQuantity ?? item.productDetails?.stockQuantity ?? 0),
    arrivalCost: Number(item.productDetails?.arrivalCost ?? 0),
    sellingPrice: Number(item.productDetails?.sellingPrice ?? 0),
    aliases: Array.isArray(item.aliases) ? item.aliases.map(String) : [],
  };
}

/**
 * Searches store stock by name, barcode, or PLU/alias via U-Mag opr/stock/find.
 */
export async function searchUmagStock(
  query: string,
  pageSize = 30
): Promise<{ count: number; items: UmagStockProductDto[] }> {
  const trimmed = query.trim();
  const params = new URLSearchParams({
    first: '0',
    pageSize: String(pageSize),
    sortField: 'quantity',
    sortType: 'desc',
    sortOrder: '-1',
    storeId: String(STORE_ID),
  });
  if (trimmed) {
    params.set('nameOrBarcodeOrAlias', trimmed);
  }

  const data = await umagFetch<RawUmagStockFindResponse>(
    `/rest/cabinet/opr/stock/find?${params.toString()}`
  );

  return {
    count: data.count || 0,
    items: (data.data || []).map(mapStockItem).filter((item) => item.barcode.length > 0),
  };
}

/**
 * Fetches all store products whose current stockQuantity is negative (< 0).
 * Pages through opr/stock/find sorted ascending by quantity (non-zero only)
 * and stops as soon as stockQuantity >= 0.
 */
export async function fetchNegativeStockProducts(): Promise<UmagStockProductDto[]> {
  const PAGE_SIZE = 200;
  const MAX_PAGES = 50;
  let first = 0;
  const uniqueByBarcode = new Map<string, UmagStockProductDto>();

  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      first: String(first),
      pageSize: String(PAGE_SIZE),
      includeNonZero: 'true',
      sortField: 'quantity',
      sortType: 'asc',
      storeId: String(STORE_ID),
    });

    const data = await umagFetch<RawUmagStockFindResponse>(
      `/rest/cabinet/opr/stock/find?${params.toString()}`
    );

    const rows = data.data || [];
    if (rows.length === 0) break;

    let reachedNonNegative = false;
    for (const raw of rows) {
      const qty = Number(raw.stockQuantity ?? raw.productDetails?.stockQuantity ?? 0);
      if (qty >= 0) {
        reachedNonNegative = true;
        break;
      }

      const mapped = mapStockItem(raw);
      const roundedAbs = Math.round(Math.abs(mapped.stockQuantity) * 1000) / 1000;
      if (mapped.barcode && roundedAbs > 0 && !uniqueByBarcode.has(mapped.barcode)) {
        uniqueByBarcode.set(mapped.barcode, mapped);
      }
    }

    if (reachedNonNegative || rows.length < PAGE_SIZE) {
      break;
    }

    first += PAGE_SIZE;
  }

  return Array.from(uniqueByBarcode.values());
}

interface RawFindByBarcodeResponse {
  product?: {
    id?: number;
    barcode?: number | string;
    name?: string;
    fullName?: string;
    type?: number;
    measure?: number;
    isDeleted?: boolean;
  } | null;
  productStorePrice?: {
    arrivalCost?: number;
    sellingPrice?: number;
  } | null;
  stockQuantity?: number;
}

/**
 * Looks up a single product and its current stock by exact barcode (with fallback to alias/stock search).
 */
export async function lookupUmagProductByBarcode(
  barcode: string
): Promise<UmagStockProductDto | null> {
  const clean = barcode.trim();
  if (!clean) return null;

  try {
    const params = new URLSearchParams({
      showServices: 'false',
      showPackages: 'false',
      showDeleted: 'false',
      barcode: clean,
      create: 'false',
      storeId: String(STORE_ID),
    });

    const data = await umagFetch<RawFindByBarcodeResponse>(
      `/rest/cabinet/nom/product/findProductByBarcode?${params.toString()}`
    );

    if (data?.product && !data.product.isDeleted) {
      const isWeight = data.product.type === 1 || data.product.measure === 1;
      return {
        barcode: String(data.product.barcode ?? clean).trim(),
        productId: typeof data.product.id === 'number' ? data.product.id : null,
        name: data.product.name || data.product.fullName || 'Без названия',
        measureUnit: isWeight ? 'кг.' : 'шт.',
        isWeight,
        stockQuantity: Number(data.stockQuantity ?? 0),
        arrivalCost: Number(data.productStorePrice?.arrivalCost ?? 0),
        sellingPrice: Number(data.productStorePrice?.sellingPrice ?? 0),
        aliases: [],
      };
    }
  } catch {
    // Fallback to stock/find by barcode or PLU alias below
  }

  const stockResult = await searchUmagStock(clean, 10);
  const exact = stockResult.items.find(
    (item) => item.barcode === clean || item.aliases.includes(clean)
  );
  if (exact) return exact;
  return stockResult.items.length === 1 ? stockResult.items[0] : null;
}

export async function createUmagOprDocument(
  kind: UmagOprDocumentKind
): Promise<UmagOprDocumentResponse> {
  return await umagFetch<UmagOprDocumentResponse>(
    `/rest/cabinet/opr/${kind}/create?storeId=${STORE_ID}`,
    { method: 'POST', body: {} }
  );
}

export async function addProductsToUmagOprDocument(
  kind: UmagOprDocumentKind,
  docId: number,
  products: Array<UmagDebitProductPayload | UmagDecomProductPayload>
): Promise<void> {
  const CHUNK_SIZE = 50;
  for (let i = 0; i < products.length; i += CHUNK_SIZE) {
    const chunk = products.slice(i, i + CHUNK_SIZE);
    await umagFetch(
      `/rest/cabinet/opr/${kind}/${docId}/add-products?storeId=${STORE_ID}`,
      { method: 'POST', body: { products: chunk } }
    );
  }
}

export async function setUmagOprDocumentComment(
  kind: UmagOprDocumentKind,
  docId: number,
  comment: string
): Promise<UmagOprDocumentResponse> {
  return await umagFetch<UmagOprDocumentResponse>(
    `/rest/cabinet/opr/${kind}/${docId}/edit?storeId=${STORE_ID}`,
    { method: 'POST', body: { comment } }
  );
}

export async function provideUmagOprDocument(
  kind: UmagOprDocumentKind,
  docId: number
): Promise<UmagOprDocumentResponse> {
  return await umagFetch<UmagOprDocumentResponse>(
    `/rest/cabinet/opr/${kind}/${docId}/provide?storeId=${STORE_ID}`,
    { method: 'POST', body: {} }
  );
}
