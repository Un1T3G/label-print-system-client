import type { UserRole } from '@/shared/auth';

export type InventorySessionStatus = 'IN_PROGRESS' | 'DRAFT_SENT' | 'COMPLETED' | 'CANCELLED';

export interface InventoryItemDto {
  id: string;
  sessionId: string;
  barcode: string;
  productId: number | null;
  name: string;
  measureUnit: string;
  isWeight: boolean;
  expectedQty: number;
  actualQty: number;
  arrivalCost: number;
  sellingPrice: number;
  diffQty: number;
  createdAt: string;
  updatedAt: string;
}

export interface InventorySessionSummaryDto {
  id: string;
  title: string;
  comment: string;
  status: InventorySessionStatus;
  createdById: string;
  createdByName: string;
  createdByRole: UserRole;
  umagDebitId: number | null;
  umagDebitState: string | null;
  umagDecomId: number | null;
  umagDecomState: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  itemsCount: number;
  surplusCount: number;
  shortageCount: number;
}

export interface InventorySessionDto extends Omit<InventorySessionSummaryDto, 'itemsCount' | 'surplusCount' | 'shortageCount'> {
  items: InventoryItemDto[];
}

export interface UmagStockProductDto {
  barcode: string;
  productId: number | null;
  name: string;
  measureUnit: string;
  isWeight: boolean;
  stockQuantity: number;
  arrivalCost: number;
  sellingPrice: number;
  aliases: string[];
}

export interface InventorySettingsDto {
  consultantEnabled: boolean;
}
