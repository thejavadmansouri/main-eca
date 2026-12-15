import type {
  Customer,
  EmployeeRow,
  ShopSettings,
  TreasuryAccountRow,
  User,
  Warehouse,
} from "@/lib/types";

export type OnboardingStepKey =
  | "shop"
  | "customers"
  | "accounts"
  | "warehouses"
  | "employees"
  | "workers";

export type PaymentMethodType = "CASH" | "CHEQUE" | "INSTALLMENT";

export interface OnboardingState {
  shopSettings?: ShopSettings;
  customers: Customer[];
  accounts: TreasuryAccountRow[];
  warehouses: Warehouse[];
  employees?: EmployeeRow[];
  workers?: User[];
  isLoading: boolean;
  isError: boolean;
  refetchAll: () => Promise<void>;
}

export interface StepStatusInfo {
  isComplete: boolean;
  count: number;
  label: string;
  badgeLabel: string;
}
