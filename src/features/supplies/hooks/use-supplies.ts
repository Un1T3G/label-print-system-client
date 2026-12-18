import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSupplyDraft,
  deleteSupplyDraft,
  fetchSupplierBalance,
  fetchSupplies,
  fetchSupplyCatalogProducts,
  fetchSupplyDetails,
  fetchSupplyMeta,
  searchSupplyProducts,
  updateSupplyDraft,
} from '../api/client';
import type { CreateSupplyDraftPayload, SuppliesQueryParams } from '../types';

export function useSuppliesQuery(params: SuppliesQueryParams) {
  return useQuery({
    queryKey: ['admin', 'supplies', params.fromTime, params.toTime, params.first, params.pageSize],
    queryFn: () => fetchSupplies(params),
    staleTime: 1000 * 60 * 2,
    placeholderData: (previousData) => previousData,
  });
}

export function useSupplyDetailsQuery(id: number | null) {
  return useQuery({
    queryKey: ['admin', 'supply', id],
    queryFn: () => fetchSupplyDetails(id!),
    enabled: typeof id === 'number' && id > 0,
    staleTime: 1000 * 60 * 5,
  });
}

export function useSupplyMetaQuery(nameLike?: string) {
  return useQuery({
    queryKey: ['admin', 'supplies', 'meta', nameLike || ''],
    queryFn: () => fetchSupplyMeta(nameLike),
    staleTime: 1000 * 60 * 5,
  });
}

export function useSupplierBalanceQuery(supplierId: number | null) {
  return useQuery({
    queryKey: ['admin', 'supplies', 'supplier-balance', supplierId],
    queryFn: () => fetchSupplierBalance(supplierId!),
    enabled: typeof supplierId === 'number' && supplierId > 0,
    staleTime: 1000 * 60 * 2,
  });
}

export function useSupplyProductSearchQuery(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ['admin', 'supplies', 'product-search', trimmed],
    queryFn: () => searchSupplyProducts(trimmed),
    enabled: trimmed.length >= 2,
    staleTime: 1000 * 30,
  });
}

export function useSupplyCatalogQuery(params: {
  query?: string;
  supplierId?: number | null;
  first?: number;
  pageSize?: number;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: [
      'admin',
      'supplies',
      'catalog',
      params.query?.trim() || '',
      params.supplierId ?? null,
      params.first ?? 0,
      params.pageSize ?? 40,
    ],
    queryFn: () =>
      fetchSupplyCatalogProducts({
        query: params.query,
        supplierId: params.supplierId,
        first: params.first,
        pageSize: params.pageSize,
      }),
    enabled: params.enabled !== false,
    staleTime: 1000 * 60,
    placeholderData: (prev) => prev,
  });
}

export function useCreateSupplyDraftMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateSupplyDraftPayload) => createSupplyDraft(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'supplies'] });
    },
  });
}

export function useUpdateSupplyDraftMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: CreateSupplyDraftPayload }) =>
      updateSupplyDraft(id, payload),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'supplies'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'supply', vars.id] });
    },
  });
}

export function useDeleteSupplyDraftMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteSupplyDraft(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'supplies'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'supply', id] });
    },
  });
}
