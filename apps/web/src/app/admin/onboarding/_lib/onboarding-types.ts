import type { Customer, TreasuryAccountRow, Warehouse } from "@/lib/types";

export type OnboardingStepKey = "customers" | "accounts" | "warehouses";

export type PaymentMethodType = "CASH" | "CHEQUE" | "INSTALLMENT";

export interface OnboardingState {
  customers: Customer[];
  accounts: TreasuryAccountRow[];
  warehouses: Warehouse[];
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
