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
import type { InventoryItemDto, InventorySessionDto } from '../types';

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
  const detailKey = inventoryKeys.detail(sessionId);
  const mutationKey = ['inventory', 'upsert', sessionId] as const;

  return useMutation({
    mutationKey,
    mutationFn: (payload: UpsertInventoryItemPayload) =>
      upsertInventoryItem(sessionId, payload),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<{ session: InventorySessionDto }>(detailKey);

      if (previous?.session) {
        const items = [...previous.session.items];
        const idx = items.findIndex((i) => i.barcode === payload.barcode);
        const existing = idx >= 0 ? items[idx] : null;
        const round3 = (n: number) => Math.round(n * 1000) / 1000;

        const nextActual =
          typeof payload.setActualQty === 'number'
            ? Math.max(0, round3(payload.setActualQty))
            : Math.max(
                0,
                round3((existing ? existing.actualQty : 0) + (payload.deltaQty ?? 1))
              );

        const expectedQty =
          typeof payload.expectedQty === 'number'
            ? round3(payload.expectedQty)
            : existing?.expectedQty ?? 0;

        const optimisticItem: InventoryItemDto = existing
          ? {
              ...existing,
              actualQty: nextActual,
              expectedQty,
              diffQty: round3(nextActual - expectedQty),
              updatedAt: new Date().toISOString(),
            }
          : {
              id: `temp-${payload.barcode}`,
              sessionId,
              barcode: payload.barcode,
              productId: payload.productId ?? null,
              name: payload.name || payload.barcode,
              measureUnit: payload.measureUnit || (payload.isWeight ? 'кг.' : 'шт.'),
              isWeight: Boolean(payload.isWeight),
              expectedQty,
              actualQty: nextActual,
              arrivalCost: payload.arrivalCost ?? 0,
              sellingPrice: payload.sellingPrice ?? 0,
              diffQty: round3(nextActual - expectedQty),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

        if (idx >= 0) {
          items[idx] = optimisticItem;
        } else {
          items.unshift(optimisticItem);
        }

        queryClient.setQueryData<{ session: InventorySessionDto }>(detailKey, {
          session: { ...previous.session, items },
        });
      }

      return { previous };
    },
    onSuccess: (data) => {
      const current = queryClient.getQueryData<{ session: InventorySessionDto }>(detailKey);
      if (current?.session) {
        const hasMoreInFlight = queryClient.isMutating({ mutationKey }) > 1;
        queryClient.setQueryData<{ session: InventorySessionDto }>(detailKey, {
          session: {
            ...current.session,
            items: current.session.items.map((item) =>
              item.barcode === data.item.barcode
                ? {
                    ...data.item,
                    ...(hasMoreInFlight
                      ? {
                          actualQty: item.actualQty,
                          diffQty: item.diffQty,
                        }
                      : {}),
                  }
                : item
            ),
          },
        });
      }
    },
    onError: (_err, _payload, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailKey, context.previous);
      }
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        queryClient.invalidateQueries({ queryKey: detailKey });
        queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
      }
    },
  });
}

export function useDeleteInventoryItemMutation(sessionId: string) {
  const queryClient = useQueryClient();
  const detailKey = inventoryKeys.detail(sessionId);
  const mutationKey = ['inventory', 'delete-item', sessionId] as const;

  return useMutation({
    mutationKey,
    mutationFn: (itemId: string) => deleteInventoryItem(sessionId, itemId),
    onMutate: async (itemId) => {
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previous = queryClient.getQueryData<{ session: InventorySessionDto }>(detailKey);

      if (previous?.session) {
        queryClient.setQueryData<{ session: InventorySessionDto }>(detailKey, {
          session: {
            ...previous.session,
            items: previous.session.items.filter((item) => item.id !== itemId),
          },
        });
      }

      return { previous };
    },
    onError: (_err, _itemId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailKey, context.previous);
      }
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        queryClient.invalidateQueries({ queryKey: detailKey });
        queryClient.invalidateQueries({ queryKey: inventoryKeys.list });
      }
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
