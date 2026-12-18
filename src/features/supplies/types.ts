export interface UmagSupplySummaryItem {
  id: number;
  type: number;
  docTime: number; // millisecond timestamp
  editTime: number;
  paymentType: number;
  amount: number;
  comment: string | null;
  arrivalCost: number;
  sellingCost: number;
  paymentAmount: number;
  paymentRefundAmount: number;
  account: string | null;
  debt: number;
  supplierId: number;
  userId: number;
  userFirstName: string;
  supplierName: string;
  supplierLegalName: string;
  isOcr?: boolean;
}

export interface UmagSuppliesListResponse {
  fetchedCount: number;
  totalCount: number;
  amount: number;
  paymentAmount: number;
  paymentRefundAmount: number;
  arrivalCost: number;
  sellingCost: number;
  debt: number;
  startTime: number;
  endTime: number;
  list: UmagSupplySummaryItem[];
}

export interface UmagSupplyProductItem {
  id: number;
  storeId: number;
  barcode: number | string;
  quantity: number;
  price: number;
  discount?: number;
  priceBefore?: number;
  arrivalCost: number;
  sellingPrice: number;
  type?: number;
  draftName?: string;
  product?: {
    id: number;
    code?: string;
    barcode?: number | string;
    name: string;
    fullName?: string | null;
    type?: number;
    measure?: number;
    measureName?: string;
    aliases?: string;
    aliasList?: string[];
    weightAliasList?: string[];
  };
  productDetail?: {
    arrivalCost?: number;
    sellingPrice?: number;
    wholesalePrice?: number;
    stockQuantity?: number;
  };
}

export interface UmagSupplyDetails {
  id: number;
  supplierId: number | null;
  amount: number;
  comment: string | null;
  time: string; // ISO string e.g. "2026-10-24T16:50:51+0500"
  type?: number;
  paymentType?: number;
  supplierName: string;
  supplier?: string;
  user?: string;
  account?: string | null;
  payment?: number;
  debt?: number | null;
  paidAmount?: number;
  sellingAmount?: number;
  arrivalAmount?: number;
  providedBy?: number | null;
  providedAt?: string | null;
  supplyProducts: UmagSupplyProductItem[];
  bonusProducts?: unknown[];
}

export interface SuppliesQueryParams {
  first?: number;
  pageSize?: number;
  fromTime: number; // ms
  toTime: number; // ms
}

export interface UmagSupplierOption {
  id: number;
  name: string;
  phone: string | null;
}

export interface UmagSupplierBalance {
  id: number;
  name: string;
  legalName?: string | null;
  bin?: string | null;
  phone?: string | null;
  address?: string | null;
  balance: number;
  accountName?: string | null;
}

export interface UmagStoreConfigs {
  isManageViaInvoicePrice?: boolean;
  isSellingPriceChangeable?: boolean;
  isBindProductToSupplier?: boolean;
  isSumSameProducts?: boolean;
  isRestoreDeletedProducts?: boolean;
}

export interface UmagPaymentAccountOption {
  id: number;
  name: string;
  type: string;
  value: number;
}

export interface SupplyMetaResponse {
  suppliers: UmagSupplierOption[];
  accounts: UmagPaymentAccountOption[];
  configs: UmagStoreConfigs;
}

export interface SupplyProductLookupDto {
  productId: number;
  barcode: string;
  name: string;
  measureUnit: string;
  isWeight: boolean;
  stockQuantity: number;
  arrivalCost: number;
  sellingPrice: number;
  aliases: string[];
  categoryName?: string;
}

export interface SupplyDraftLineInput {
  id?: number;
  barcode: string;
  quantity: number;
  arrivalCost: number;
  sellingPrice: number;
  discount?: number;
}

export interface CreateSupplyDraftPayload {
  id?: number;
  supplierId: number;
  time: string;
  comment?: string;
  items: SupplyDraftLineInput[];
  conduct?: boolean;
  accountId?: number;
  isConsignment?: boolean;
  consignmentAmount?: number;
  consignmentComment?: string;
  isSellingPriceChangeable?: boolean;
}
