import { apiFetch } from '@/shared/api';
import type {
  CreateSupplyDraftPayload,
  SuppliesQueryParams,
  SupplyMetaResponse,
  SupplyProductLookupDto,
  UmagSupplierBalance,
  UmagSuppliesListResponse,
  UmagSupplyDetails,
} from '../types';

export async function fetchSupplies(
  params: SuppliesQueryParams
): Promise<UmagSuppliesListResponse> {
  const query = new URLSearchParams({
    first: String(params.first ?? 0),
    pageSize: String(params.pageSize ?? 50),
    fromTime: String(params.fromTime),
    toTime: String(params.toTime),
  });

  return apiFetch<UmagSuppliesListResponse>(`/api/admin/supplies?${query.toString()}`);
}

export async function fetchSupplyDetails(id: number): Promise<UmagSupplyDetails> {
  return apiFetch<UmagSupplyDetails>(`/api/admin/supplies/${id}`);
}

export async function fetchSupplyMeta(nameLike?: string): Promise<SupplyMetaResponse> {
  const qs = nameLike?.trim() ? `?nameLike=${encodeURIComponent(nameLike.trim())}` : '';
  return apiFetch<SupplyMetaResponse>(`/api/admin/supplies/meta${qs}`);
}

export async function fetchSupplierBalance(supplierId: number): Promise<UmagSupplierBalance> {
  return apiFetch<UmagSupplierBalance>(`/api/admin/supplies/suppliers/${supplierId}`);
}

export async function lookupSupplyProductByBarcode(
  barcode: string
): Promise<{ items: SupplyProductLookupDto[] }> {
  return apiFetch<{ items: SupplyProductLookupDto[] }>(
    `/api/admin/supplies/products?barcode=${encodeURIComponent(barcode.trim())}`
  );
}

export async function searchSupplyProducts(
  query: string
): Promise<{ items: SupplyProductLookupDto[] }> {
  return apiFetch<{ items: SupplyProductLookupDto[] }>(
    `/api/admin/supplies/products?query=${encodeURIComponent(query.trim())}`
  );
}

export async function fetchSupplyCatalogProducts(params: {
  query?: string;
  supplierId?: number | null;
  first?: number;
  pageSize?: number;
}): Promise<{ items: SupplyProductLookupDto[]; totalCount: number }> {
  const qs = new URLSearchParams({
    mode: 'catalog',
    first: String(params.first ?? 0),
    pageSize: String(params.pageSize ?? 40),
  });
  if (params.query?.trim()) {
    qs.set('query', params.query.trim());
  }
  if (params.supplierId && params.supplierId > 0) {
    qs.set('supplierId', String(params.supplierId));
  }
  return apiFetch<{ items: SupplyProductLookupDto[]; totalCount: number }>(
    `/api/admin/supplies/products?${qs.toString()}`
  );
}

export async function createSupplyDraft(
  payload: CreateSupplyDraftPayload
): Promise<UmagSupplyDetails> {
  return apiFetch<UmagSupplyDetails>('/api/admin/supplies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateSupplyDraft(
  id: number,
  payload: CreateSupplyDraftPayload
): Promise<{ status?: string }> {
  return apiFetch<{ status?: string }>(`/api/admin/supplies/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteSupplyDraft(id: number): Promise<{ status?: string }> {
  return apiFetch<{ status?: string }>(`/api/admin/supplies/${id}`, {
    method: 'DELETE',
  });
}
