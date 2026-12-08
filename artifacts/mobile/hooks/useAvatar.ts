import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Platform } from "react-native";
import axios from "axios";
import type { ConsumerProfile } from "@workspace/api-client-react";

import { useLocalization } from "@/localization";
import { saveConsumerProfile, useAuthStore } from "@/stores/authStore";
import { useAppStore } from "@/stores/appStore";
import { authErrorMessage } from "@/utils/authErrors";
import { httpClient, HTTP_BASE_URL } from "@/utils/httpClient";
import { showProfilePhotoOptions, type SelectedPhoto } from "@/utils/profilePhoto";
import { consumerQueryKey } from "./useConsumerSession";
import { useProfile } from "./useProfile";

/** Multipart endpoint that stores the signed-in consumer's avatar. */
export const AVATAR_ENDPOINT = "/v1/identity/consumer/me/avatar";

export const AVATAR_QUERY_ROOT = ["identity", "consumer", "avatar"] as const;
export const avatarQueryKey = (path?: string | null) => [...AVATAR_QUERY_ROOT, path ?? null] as const;

/**
 * Turns the profile's `avatarUrl` into a path for the authenticated client.
 * Only this API's own URLs are followed, so a rogue value never sends the bearer token elsewhere.
 */
export function avatarRequestPath(avatarUrl: string | null | undefined): string | undefined {
  const raw = avatarUrl?.trim();
  if (!raw) return undefined;
  // Protocol-relative URLs ("//host/path") point at another host.
  if (raw.startsWith("//")) return undefined;
  if (raw.startsWith("/")) return raw;
  const base = HTTP_BASE_URL.replace(/\/+$/, "");
  if (raw === base) return "/";
  if (raw.startsWith(`${base}/`) || raw.startsWith(`${base}?`)) return raw.slice(base.length);
  return undefined;
}

/**
 * The avatar is served behind bearerAuth, so `<Image>` cannot fetch it on its own
 * (headers are ignored on web). Reading it through the API client and handing the
 * screens a data URI keeps one code path on every platform.
 */
async function fetchAvatarDataUri(path: string, signal?: AbortSignal): Promise<string | null> {
  const response = await httpClient.get<Blob>(path, { responseType: "blob", signal });
  const blob = response.data;
  if (!blob || typeof blob !== "object" || typeof (blob as Blob).size !== "number" || blob.size === 0) {
    return null;
  }
  const dataUri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("INVALID_API_RESPONSE"));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string" && result.startsWith("data:")) resolve(result);
      else reject(new Error("INVALID_API_RESPONSE"));
    };
    reader.readAsDataURL(blob);
  });
  // Servers that answer with application/octet-stream would otherwise be undisplayable.
  return dataUri.startsWith("data:image/") ? dataUri : dataUri.replace(/^data:[^;,]*/, "data:image/jpeg");
}

/** Downloads the avatar named by `avatarUrl`; the URL carries a version, so the result never goes stale. */
export function useAvatarImage(avatarUrl: string | null | undefined) {
  const path = avatarRequestPath(avatarUrl);
  const ready = useAuthStore((state) => state.sessionReady && !!state.tokens);

  return useQuery({
    queryKey: avatarQueryKey(path),
    enabled: !!path && ready,
    staleTime: Infinity,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!path) return null;
      try {
        return await fetchAvatarDataUri(path, signal);
      } catch (error) {
        // A consumer with no avatar yet is not an error worth surfacing.
        if (axios.isAxiosError(error) && error.response?.status === 404) return null;
        throw error;
      }
    },
  });
}

/** The multipart part for a picked photo: a real file on web, a `{ uri }` descriptor on native. */
function avatarFilePart(photo: SelectedPhoto): Blob {
  if (photo.file) return photo.file;
  return { uri: photo.uri, name: photo.name, type: photo.mimeType } as unknown as Blob;
}

/** Uploads a picked photo to POST /v1/identity/consumer/me/avatar as `file`. */
export function useUpdateAvatar() {
  const queryClient = useQueryClient();
  const setLocalPhoto = useAppStore((state) => state.updateLocalProfile);

  return useMutation({
    mutationFn: async (photo: SelectedPhoto) => {
      const expectedId = useAuthStore.getState().tokens?.userId;
      if (!expectedId) throw new Error("INVALID_SESSION");

      const formData = new FormData();
      formData.append("file", avatarFilePart(photo), photo.name);

      let response;
      try {
        response = await httpClient.post<ConsumerProfile | null>(AVATAR_ENDPOINT, formData);
      } catch (error) {
        // Some deployments expose the upload as a PUT; retrying once keeps both working.
        if (!axios.isAxiosError(error) || error.response?.status !== 405) throw error;
        response = await httpClient.put<ConsumerProfile | null>(AVATAR_ENDPOINT, formData);
      }

      const profile = response.data;
      if (profile && typeof profile === "object" && profile.id === expectedId) {
        await saveConsumerProfile(profile);
        queryClient.setQueryData(consumerQueryKey(expectedId), profile);
      } else {
        // A 204 (or any other body) still means the stored avatar changed: re-read /me for the new URL.
        await queryClient.invalidateQueries({ queryKey: consumerQueryKey(expectedId) });
      }

      // Keeps the photo visible straight away and offline, and is the fallback if the fetch fails.
      setLocalPhoto({ photoUri: photo.uri });
      // The version query usually changes, but drop every cached image so a reused URL still refreshes.
      queryClient.removeQueries({ queryKey: AVATAR_QUERY_ROOT });
      return profile ?? null;
    },
  });
}

/**
 * Everything a screen needs for the profile picture: the URI to render, the
 * picker/upload flow behind the camera button, and the in-flight flag.
 */
export function useAvatar() {
  const { profile } = useProfile();
  const { t, language } = useLocalization();
  const image = useAvatarImage(profile.avatarUrl);
  const upload = useUpdateAvatar();

  const choosePhoto = () => {
    showProfilePhotoOptions(t, async (photo) => {
      try {
        await upload.mutateAsync(photo);
      } catch (error) {
        const message = authErrorMessage(error, language);
        if (Platform.OS === "web") window.alert(`${t("personal.photoError")}\n${message}`);
        else Alert.alert(t("personal.photoError"), message);
      }
    });
  };

  return {
    /** Server avatar when it is loaded, otherwise the last photo saved on this device. */
    uri: image.data ?? profile.photoUri,
    isLoading: image.isLoading,
    isUploading: upload.isPending,
    choosePhoto,
  };
}
