import { apiFetch } from '@/shared/api';
import type {
  InventoryItemDto,
  InventorySessionDto,
  InventorySessionSummaryDto,
  InventorySettingsDto,
  UmagStockProductDto,
} from '../types';

export interface InventorySettingsResponse extends InventorySettingsDto {
  canAccess: boolean;
}

export async function fetchInventorySettings(): Promise<InventorySettingsResponse> {
  return apiFetch<InventorySettingsResponse>('/api/inventory/settings');
}

export async function updateInventorySettings(
  consultantEnabled: boolean
): Promise<InventorySettingsResponse> {
  return apiFetch<InventorySettingsResponse>('/api/inventory/settings', {
    method: 'POST',
    body: JSON.stringify({ consultantEnabled }),
  });
}

export async function fetchInventorySessions(): Promise<{
  sessions: InventorySessionSummaryDto[];
}> {
  return apiFetch<{ sessions: InventorySessionSummaryDto[] }>('/api/inventory');
}

export async function createInventorySession(payload: {
  title?: string;
  comment?: string;
}): Promise<{ session: InventorySessionDto }> {
  return apiFetch<{ session: InventorySessionDto }>('/api/inventory', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchInventorySession(
  id: string
): Promise<{ session: InventorySessionDto }> {
  return apiFetch<{ session: InventorySessionDto }>(`/api/inventory/${id}`);
}

export async function updateInventorySession(
  id: string,
  payload: { title?: string; comment?: string; status?: 'CANCELLED' }
): Promise<{ session: InventorySessionDto }> {
  return apiFetch<{ session: InventorySessionDto }>(`/api/inventory/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteInventorySession(id: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/api/inventory/${id}`, {
    method: 'DELETE',
  });
}

export async function lookupStockByBarcode(
  barcode: string
): Promise<{ product: UmagStockProductDto | null }> {
  const params = new URLSearchParams({ barcode: barcode.trim() });
  return apiFetch<{ product: UmagStockProductDto | null }>(
    `/api/inventory/stock?${params.toString()}`
  );
}

export async function searchStockProducts(
  query: string
): Promise<{ count: number; items: UmagStockProductDto[] }> {
  const params = new URLSearchParams({ query: query.trim() });
  return apiFetch<{ count: number; items: UmagStockProductDto[] }>(
    `/api/inventory/stock?${params.toString()}`
  );
}

export interface UpsertInventoryItemPayload {
  barcode: string;
  productId?: number | null;
  name?: string;
  measureUnit?: string;
  isWeight?: boolean;
  expectedQty?: number;
  arrivalCost?: number;
  sellingPrice?: number;
  deltaQty?: number;
  setActualQty?: number;
}

export async function upsertInventoryItem(
  sessionId: string,
  payload: UpsertInventoryItemPayload
): Promise<{ item: InventoryItemDto; wasIncremented: boolean }> {
  return apiFetch<{ item: InventoryItemDto; wasIncremented: boolean }>(
    `/api/inventory/${sessionId}/items`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteInventoryItem(
  sessionId: string,
  itemId: string
): Promise<{ success: boolean }> {
  const params = new URLSearchParams({ itemId });
  return apiFetch<{ success: boolean }>(
    `/api/inventory/${sessionId}/items?${params.toString()}`,
    { method: 'DELETE' }
  );
}

export async function refreshInventoryStock(
  sessionId: string
): Promise<{ session: InventorySessionDto }> {
  return apiFetch<{ session: InventorySessionDto }>(
    `/api/inventory/${sessionId}/refresh-stock`,
    { method: 'POST' }
  );
}

export async function submitInventoryToUmag(
  sessionId: string,
  mode: 'draft' | 'provide'
): Promise<{ session: InventorySessionDto; message: string }> {
  return apiFetch<{ session: InventorySessionDto; message: string }>(
    `/api/inventory/${sessionId}/submit`,
    {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }
  );
}

export interface NegativeStockResponse {
  count: number;
  totalAmount: number;
  items: UmagStockProductDto[];
}

export async function fetchNegativeStock(): Promise<NegativeStockResponse> {
  return apiFetch<NegativeStockResponse>('/api/inventory/negative-stock');
}

export async function zeroNegativeStock(payload: {
  mode: 'session' | 'draft' | 'provide';
  barcodes?: string[];
  title?: string;
  comment?: string;
}): Promise<{ session: InventorySessionDto; message: string }> {
  return apiFetch<{ session: InventorySessionDto; message: string }>(
    '/api/inventory/negative-stock',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}
