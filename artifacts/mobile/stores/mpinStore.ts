import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytesAsync } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { create } from "zustand";

import { hex } from "@/storage/encryptedStorageCore";
import { ensureAuthHydrated, useAuthStore } from "@/stores/authStore";

/**
 * MPIN: a short numeric PIN that unlocks the session already saved on this device, the same way
 * biometric login does. It never leaves the device: only a salted hash is kept, in the iOS
 * Keychain / Android Keystore via SecureStore, bound to the signed-in user. Brute force is
 * limited by MPIN_MAX_ATTEMPTS, after which the app signs out and the PIN is removed.
 */
export const MPIN_LENGTH = 6;
export const MPIN_MAX_ATTEMPTS = 5;

const STORAGE_KEY = "bassera.mpin.v1";

interface MpinRecord {
  v: 1;
  userId: string;
  salt: string;
  hash: string;
  failed: number;
}

interface MpinState {
  /** A PIN is set for the signed-in user on this device. */
  enabled: boolean;
  failedAttempts: number;
  /** Set after a fresh sign-in so the app can offer to create a PIN once. */
  offerPending: boolean;
}

export const useMpinStore = create<MpinState>()(() => ({
  enabled: false,
  failedAttempts: 0,
  offerPending: false,
}));

// Any sign-out or account switch (including an expired session) drops the previous user's PIN.
useAuthStore.subscribe((state, previous) => {
  const before = previous.tokens?.userId;
  if (before && state.tokens?.userId !== before) void clearMpin();
});

export function isMpinSupported(): boolean {
  return Platform.OS !== "web";
}

const secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

async function readRecord(): Promise<MpinRecord | null> {
  const raw = await SecureStore.getItemAsync(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MpinRecord;
    if (parsed?.v !== 1 || typeof parsed.userId !== "string" || typeof parsed.salt !== "string" ||
      typeof parsed.hash !== "string" || !Number.isInteger(parsed.failed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeRecord(record: MpinRecord): Promise<void> {
  await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(record), secureOptions);
}

async function hashPin(pin: string, salt: string, userId: string): Promise<string> {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, `bassera-mpin:${userId}:${salt}:${pin}`);
}

function currentUserId(): string | null {
  return useAuthStore.getState().tokens?.userId ?? null;
}

export function isValidPinFormat(pin: string): boolean {
  return new RegExp(`^\\d{${MPIN_LENGTH}}$`).test(pin);
}

/** Rejects PINs that are trivial to guess (all one digit, or a straight run like 123456). */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const digits = pin.split("").map(Number);
  const steps = digits.slice(1).map((digit, index) => digit - digits[index]);
  return steps.every((step) => step === 1) || steps.every((step) => step === -1);
}

/** Loads the PIN state at startup. A PIN saved for a different user is discarded. */
export async function hydrateMpinStore(): Promise<void> {
  if (!isMpinSupported()) return;
  await ensureAuthHydrated();
  try {
    const record = await readRecord();
    const userId = currentUserId();
    if (record && (!userId || record.userId !== userId)) {
      await SecureStore.deleteItemAsync(STORAGE_KEY);
      useMpinStore.setState({ enabled: false, failedAttempts: 0 });
      return;
    }
    useMpinStore.setState({ enabled: !!record, failedAttempts: record?.failed ?? 0 });
  } catch {
    // Failing open would skip the lock, so startup shows its retry screen instead.
    throw new Error("SESSION_STORAGE_FAILED");
  }
}

/** Creates or replaces the PIN for the signed-in user. */
export async function setMpin(pin: string): Promise<void> {
  const userId = currentUserId();
  if (!userId || !isValidPinFormat(pin)) throw new Error("INVALID_SESSION");
  const salt = hex(await getRandomBytesAsync(16));
  const hash = await hashPin(pin, salt, userId);
  try {
    await writeRecord({ v: 1, userId, salt, hash, failed: 0 });
  } catch {
    throw new Error("SESSION_STORAGE_FAILED");
  }
  useMpinStore.setState({ enabled: true, failedAttempts: 0, offerPending: false });
}

export type MpinVerifyResult =
  | { status: "ok" }
  | { status: "wrong"; remaining: number }
  | { status: "locked" };

/**
 * Checks a PIN. Failed attempts persist across app restarts; on the last allowed failure the PIN
 * is removed and "locked" is returned, and the caller must sign the user out.
 */
export async function verifyMpin(pin: string): Promise<MpinVerifyResult> {
  const record = await readRecord();
  const userId = currentUserId();
  if (!record || !userId || record.userId !== userId) {
    await clearMpin();
    return { status: "locked" };
  }
  if (isValidPinFormat(pin) && (await hashPin(pin, record.salt, userId)) === record.hash) {
    if (record.failed !== 0) await writeRecord({ ...record, failed: 0 }).catch(() => undefined);
    useMpinStore.setState({ failedAttempts: 0 });
    return { status: "ok" };
  }
  const failed = record.failed + 1;
  if (failed >= MPIN_MAX_ATTEMPTS) {
    await clearMpin();
    return { status: "locked" };
  }
  // If the counter can't be saved, refuse rather than allow unlimited guesses.
  try {
    await writeRecord({ ...record, failed });
  } catch {
    await clearMpin();
    return { status: "locked" };
  }
  useMpinStore.setState({ failedAttempts: failed });
  return { status: "wrong", remaining: MPIN_MAX_ATTEMPTS - failed };
}

/** Removes the PIN (turning MPIN login off, on sign-out, or after too many wrong attempts). */
export async function clearMpin(): Promise<void> {
  useMpinStore.setState({ enabled: false, failedAttempts: 0 });
  if (!isMpinSupported()) return;
  await SecureStore.deleteItemAsync(STORAGE_KEY).catch(() => undefined);
}

/** Called after a successful OTP sign-in so the app offers PIN setup once. */
export function requestMpinOffer(): void {
  if (isMpinSupported() && !useMpinStore.getState().enabled) useMpinStore.setState({ offerPending: true });
}

/** Returns true (once) if PIN setup should be offered now. */
export function consumeMpinOffer(): boolean {
  const { offerPending, enabled } = useMpinStore.getState();
  if (!offerPending) return false;
  useMpinStore.setState({ offerPending: false });
  return !enabled;
}
