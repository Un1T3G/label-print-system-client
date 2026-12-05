import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInventorySession,
  deleteInventoryItem,
  deleteInventorySession,
  fetchInventorySession,
  fetchInventorySessions,
  fetchInventorySettings,
  fetchNegativeStock,
  refreshInventoryStock,
  searchStockProducts,
  submitInventoryToUmag,
  updateInventorySession,
  updateInventorySettings,
  upsertInventoryItem,
  zeroNegativeStock,
  type UpsertInventoryItemPayload,
} from '../api/client';

export const inventoryKeys = {
  settings: ['inventory', 'settings'] as const,
  list: ['inventory', 'list'] as const,
  detail: (id: string) => ['inventory', 'detail', id] as const,
  stockSearch: (query: string) => ['inventory', 'stock', query] as const,
  negativeStock: ['inventory', 'negative-stock'] as const,
};

export function useInventorySettingsQuery() {
  return useQuery({
    queryKey: inventoryKeys.settings,
    queryFn: fetchInventorySettings,
    staleTime: 1000 * 30,
  });
}

export function useToggleConsultantInventoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => updateInventorySettings(enabled),
    onSuccess: (data) => {
      queryClient.setQueryData(inventoryKeys.settings, data);
    },
  });
}

export function useInventorySessionsQuery(enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.list,
    queryFn: fetchInventorySessions,
    enabled,
  });
}

export function useCreateInventorySessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { title?: string; comment?: string }) =>
      createInventorySession(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
    },
  });
}

export function useInventorySessionQuery(id: string, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.detail(id),
    queryFn: () => fetchInventorySession(id),
    enabled: Boolean(id) && enabled,
  });
}

export function useUpdateInventorySessionMutation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { title?: string; comment?: string; status?: 'CANCELLED' }) =>
      updateInventorySession(id, payload),
    onSuccess: (data) => {
      queryClient.setQueryData(inventoryKeys.detail(id), data);
      queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
    },
  });
}

export function useDeleteInventorySessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteInventorySession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
    },
  });
}

export function useStockSearchQuery(query: string, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.stockSearch(query),
    queryFn: () => searchStockProducts(query),
    enabled: enabled && query.trim().length >= 2,
    staleTime: 1000 * 30,
  });
}

export function useUpsertInventoryItemMutation(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpsertInventoryItemPayload) =>
      upsertInventoryItem(sessionId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.detail(sessionId) });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
    },
  });
}

export function useDeleteInventoryItemMutation(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => deleteInventoryItem(sessionId, itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.detail(sessionId) });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
    },
  });
}

export function useRefreshInventoryStockMutation(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => refreshInventoryStock(sessionId),
    onSuccess: (data) => {
      queryClient.setQueryData(inventoryKeys.detail(sessionId), data);
    },
  });
}

export function useSubmitInventoryMutation(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mode: 'draft' | 'provide') => submitInventoryToUmag(sessionId, mode),
    onSuccess: (data) => {
      queryClient.setQueryData(inventoryKeys.detail(sessionId), { session: data.session });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
    },
  });
}

export function useNegativeStockQuery(enabled: boolean) {
  return useQuery({
    queryKey: inventoryKeys.negativeStock,
    queryFn: fetchNegativeStock,
    enabled,
    staleTime: 0,
  });
}

export function useZeroNegativeStockMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      mode: 'session' | 'draft' | 'provide';
      barcodes?: string[];
      title?: string;
      comment?: string;
    }) => zeroNegativeStock(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
      queryClient.invalidateQueries({ queryKey: inventoryKeys.negativeStock });
    },
  });
}
