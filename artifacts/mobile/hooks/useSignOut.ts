import { useAppStore } from "@/stores/appStore";
import { clearMpin } from "@/stores/mpinStore";
import { usePreferencesStore } from "@/stores/preferencesStore";
import { useSessionLogout } from "./useConsumerSession";

/** Ends the session and clears this account's local data and preferences. */
export function useSignOut() {
  const logout = useSessionLogout();
  return async () => {
    await logout();
    // The PIN unlocks this account's saved session only; the next sign-in sets its own.
    await clearMpin();
    useAppStore.getState().reset();
    usePreferencesStore.getState().resetAccountPreferences();
  };
}
