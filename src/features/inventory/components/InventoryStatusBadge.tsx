'use client';

import React from 'react';
import { Badge } from '@/shared/ui';
import type { InventorySessionStatus } from '../types';

export function InventoryStatusBadge({ status }: { status: InventorySessionStatus }) {
  switch (status) {
    case 'IN_PROGRESS':
      return (
        <Badge variant="secondary" className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">
          В работе
        </Badge>
      );
    case 'DRAFT_SENT':
      return (
        <Badge variant="secondary" className="bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30">
          Черновик в U-Mag
        </Badge>
      );
    case 'COMPLETED':
      return (
        <Badge variant="secondary" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
          Проведено в U-Mag
        </Badge>
      );
    case 'CANCELLED':
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Отменена
        </Badge>
      );
  }
}

export function formatQty(value: number, isWeight?: boolean): string {
  if (isWeight) {
    return Number(value).toLocaleString('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    });
  }
  return Number(value).toLocaleString('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}
