import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';
import { IDENTITY_QUERY_ROOT } from './useConsumerSession';

const COUNTRIES_PATH = '/v1/identity/consumer/countries';
const MY_COUNTRY_PATH = '/v1/identity/consumer/me/country';

export interface Country {
  /** ISO 3166-1 alpha-2, upper case. */
  code: string;
  name: { en: string; ar: string };
}

export interface CountryChange {
  country: Country;
  /** Absent when the user had no country or picked the same one again. */
  previousCountry?: Country | null;
  changed: boolean;
}

export const countriesQueryKey = ['identity', 'countries'] as const;

/** GET /v1/identity/consumer/countries: every supported country, with both names. */
export function useCountries(enabled = true) {
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  return useQuery({
    queryKey: countriesQueryKey,
    enabled: enabled && !!userId && sessionReady,
    // The list carries both languages and rarely changes.
    staleTime: 24 * 60 * 60 * 1000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<Country[]>(COUNTRIES_PATH, { signal });
      return response.data;
    },
  });
}

/** PUT /v1/identity/consumer/me/country with `{ countryCode }`. */
export function useUpdateCountry() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (countryCode: string) => {
      const response = await httpClient.put<CountryChange>(MY_COUNTRY_PATH, {
        countryCode: countryCode.toUpperCase(),
      });
      return response.data;
    },
    onSuccess: () => {
      // The consumer record and the financial profile both carry the country.
      void queryClient.invalidateQueries({ queryKey: IDENTITY_QUERY_ROOT });
      void queryClient.invalidateQueries({ queryKey: ['profile', 'financial-profile'] });
    },
  });
}
