export interface ConsumerTransaction {
  id: string;
  userId: string;
  /** Absent on endpoints that project a subset of the record, e.g. anomalies. */
  accountId?: string | null;
  amount: number;
  currency: string;
  merchantName?: string | null;
  merchantCategoryCode?: string | null;
  type: string;
  source: string;
  channel?: string | null;
  category?: string | null;
  description?: string | null;
  transactionDate: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
  /** How the user said the spend felt, e.g. PLANNED or IMPULSE. */
  feeling?: string | null;
  note?: string | null;
}

/** A transaction the anomaly detector flagged, from .../me/transactions/anomalies. */
export interface AnomalousTransaction extends ConsumerTransaction {
  /** 0–1; how far the transaction sits from the user's usual pattern. */
  anomalyScore?: number | null;
  isAnomaly?: boolean;
}
