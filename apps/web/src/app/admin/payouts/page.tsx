"use client";

import { ReceiptsPanel } from "../receipts/page";

export { ReceiptsPanel as PayoutsPanel };

export default function PayoutsPage() {
  return <ReceiptsPanel initialTab="payouts" />;
}
