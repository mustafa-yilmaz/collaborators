import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { APIError, baseApiUrl, errorCauses, fetchAPI } from '@/api';

/**
 * Collaborators: joining a page from its public link. The page's managers
 * approve the request; a newcomer waits for them, not for the platform's
 * managers.
 */
export interface PublicJoinInfo {
  id: string;
  title: string;
  kind: 'page' | 'space';
  has_logo: boolean;
  /** Where the one signed in stands; null signed out or not asked yet */
  status: 'member' | 'pending' | null;
}

/** The screen to sign up or sign in and join a public page. */
export const JOIN_PAGE_PATH = '/join-page/';

export const joinPageUrl = (pageId: string) =>
  `${JOIN_PAGE_PATH}?page=${encodeURIComponent(pageId)}`;

/**
 * Read by the backend when the account is made, so that a newcomer's
 * registration goes to this page's managers: set on leaving to sign in.
 */
export const JOIN_PAGE_COOKIE = 'collaborators_join_page';

export const setJoinPageCookie = (pageId: string) => {
  document.cookie = `${JOIN_PAGE_COOKIE}=${encodeURIComponent(pageId)}; path=/; max-age=3600; samesite=lax`;
};

export const clearJoinPageCookie = () => {
  document.cookie = `${JOIN_PAGE_COOKIE}=; path=/; max-age=0; samesite=lax`;
};

const KEY_PUBLIC_JOIN = 'public-join';

const request = async (
  pageId: string,
  init?: RequestInit,
): Promise<PublicJoinInfo> => {
  const response = await fetchAPI(`documents/${pageId}/public-join/`, init);
  if (!response.ok) {
    throw new APIError('Request failed', await errorCauses(response));
  }
  return response.json() as Promise<PublicJoinInfo>;
};

export const usePublicJoinInfo = (pageId: string, signedIn: boolean) =>
  useQuery<PublicJoinInfo, APIError>({
    queryKey: [KEY_PUBLIC_JOIN, pageId, signedIn],
    queryFn: () => request(pageId),
    enabled: !!pageId,
    retry: false,
  });

export const useAskToJoin = () => {
  const queryClient = useQueryClient();
  return useMutation<PublicJoinInfo, APIError, string>({
    mutationFn: (pageId) => request(pageId, { method: 'POST' }),
    onSuccess: (info) =>
      queryClient.setQueryData([KEY_PUBLIC_JOIN, info.id, true], info),
  });
};

export const pageLogoUrl = (pageId: string) =>
  `${baseApiUrl()}documents/${pageId}/logo/`;
