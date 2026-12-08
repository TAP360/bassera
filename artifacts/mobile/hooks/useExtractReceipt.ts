import { useMutation } from '@tanstack/react-query';
import type { ImagePickerAsset } from 'expo-image-picker';

import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';

/**
 * POST /v1/ai/transactions/extract/scan — the backend reads the receipt image and
 * returns the line items it found. The user comes from the bearer token, so no
 * customer_id is sent, and `save=false` only extracts: the user reviews the
 * result and the confirmed expenses are created through the transactions API.
 */
const RECEIPT_EXTRACT_PATH = '/v1/ai/transactions/extract/scan';

/**
 * One line of the receipt. `details` entries carry the purchased `item`; `service`
 * entries (tax, service charge) name themselves in `category` and have no `item`.
 * The amount's currency is on the receipt, not the line, so it is absent here.
 */
export interface ReceiptLine {
  item?: string | null;
  category: string;
  amount: number;
}

/** The `data` object of the extraction response: the receipt as the backend read it. */
export interface ReceiptData {
  total_amount: number | null;
  currency: string | null;
  date: string | null;
  details: ReceiptLine[] | null;
  service: ReceiptLine[] | null;
  transaction_type: string | null;
  channel: string | null;
}

export interface ReceiptExtractionResponse {
  user_id?: string;
  input_type: string;
  data: ReceiptData;
  confidence: string | null;
  saved_path: string | null;
}

/** A receipt line flattened for review, with the receipt's currency applied. */
export interface ReceiptExpense {
  /** The item name when the receipt had one, else null — the caller labels those. */
  name: string | null;
  amount: number;
  currency: string;
  category: string;
}

/** What the mutation resolves to: every line of the receipt, ready to review. */
export interface ReceiptExtraction {
  expenses: ReceiptExpense[];
  currency: string;
  /** The total printed on the receipt, which includes the `service` lines. */
  totalAmount: number | null;
  /** The receipt's own date, when it carried one. */
  date: string | null;
  savedPath: string | null;
}

export interface ExtractReceiptInput {
  asset: ImagePickerAsset;
  /** Currency the amounts are in when the receipt does not print one. */
  currency: string;
}

const MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  webp: 'image/webp',
};

function getReceiptFile(asset: ImagePickerAsset): {
  name: string;
  mimeType: string;
  file: Blob | { uri: string; name: string; type: string };
} {
  const uriExtension = asset.uri
    .split(/[?#]/, 1)[0]
    .split('.')
    .pop()
    ?.toLowerCase();
  const fileExtension =
    asset.fileName?.split('.').pop()?.toLowerCase() ?? uriExtension;
  const defaultMimeType = fileExtension ? MIME_TYPES[fileExtension] : undefined;
  const providedMimeType = asset.mimeType?.toLowerCase();
  const mimeType = defaultMimeType;
  if (
    !fileExtension ||
    !defaultMimeType ||
    !mimeType ||
    (providedMimeType !== null &&
      providedMimeType !== undefined &&
      providedMimeType !== defaultMimeType &&
      !(providedMimeType === 'image/jpg' && defaultMimeType === 'image/jpeg'))
  ) {
    throw new Error('UNSUPPORTED_RECEIPT_FILE');
  }

  const name = asset.fileName || `receipt.${fileExtension}`;
  if (asset.file) {
    return { name, mimeType, file: asset.file };
  }

  return {
    name,
    mimeType,
    file: { uri: asset.uri, name, type: mimeType },
  };
}

/**
 * Names the reason a response could not be read, so a bad payload is diagnosable
 * instead of surfacing as the same opaque failure as a dropped connection.
 */
function reject(reason: string, received: unknown): never {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(
      `[receipt] ${reason}; received:`,
      typeof received,
      JSON.stringify(received)?.slice(0, 400),
    );
  }
  throw new Error('INVALID_RECEIPT_RESPONSE');
}

/**
 * The body as an object. A gateway that hands back a JSON-encoded string instead
 * of a JSON object leaves axios with a string, so parse that rather than failing.
 */
function readBody(body: unknown): ReceiptExtractionResponse {
  const parsed =
    typeof body === 'string'
      ? (() => {
          try {
            return JSON.parse(body) as unknown;
          } catch {
            return reject('body is not JSON', body);
          }
        })()
      : body;
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return reject('body is not an object', parsed);
  }
  return parsed as ReceiptExtractionResponse;
}

/** A missing list is a receipt with no lines of that kind, not a malformed response. */
function readLines(value: ReceiptLine[] | null | undefined): ReceiptLine[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return reject('line list is not an array', value);
  const bad = value.find(
    (line) =>
      line === null ||
      typeof line !== 'object' ||
      !Number.isFinite(line.amount) ||
      typeof line.category !== 'string' ||
      line.category.trim().length === 0 ||
      !(
        line.item === null ||
        line.item === undefined ||
        typeof line.item === 'string'
      ),
  );
  if (bad !== undefined) return reject('unreadable receipt line', bad);
  return value;
}

/**
 * Flattens the response into one list of expenses. `service` lines are kept: the
 * receipt's total includes them, so dropping them would under-report the spend.
 */
function toExtraction(
  body: unknown,
  fallbackCurrency: string,
): ReceiptExtraction {
  const response = readBody(body);
  const data = response.data;
  if (data === null || data === undefined || typeof data !== 'object') {
    return reject('response has no data object', response);
  }
  const currency =
    typeof data.currency === 'string' && data.currency.trim().length > 0
      ? data.currency.trim()
      : fallbackCurrency;
  const expenses = [...readLines(data.details), ...readLines(data.service)].map(
    (line) => ({
      name:
        typeof line.item === 'string' && line.item.trim().length > 0
          ? line.item.trim()
          : null,
      amount: line.amount,
      currency,
      category: line.category,
    }),
  );
  return {
    expenses,
    currency,
    totalAmount: Number.isFinite(data.total_amount)
      ? (data.total_amount as number)
      : null,
    date: typeof data.date === 'string' ? data.date : null,
    savedPath:
      typeof response.saved_path === 'string' ? response.saved_path : null,
  };
}

export function useExtractReceipt() {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);

  return useMutation({
    mutationFn: async ({ asset, currency }: ExtractReceiptInput) => {
      if (!sessionReady || !userId) {
        throw new Error('INVALID_SESSION');
      }

      const receiptFile = getReceiptFile(asset);
      const formData = new FormData();
      formData.append('file', receiptFile.file as Blob, receiptFile.name);
      // Extract only: the user reviews the expenses before anything is saved.
      formData.append('save', 'false');
      const response = await httpClient.post<ReceiptExtractionResponse>(
        RECEIPT_EXTRACT_PATH,
        formData,
      );
      return toExtraction(response.data, currency);
    },
  });
}
