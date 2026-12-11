import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useLocalization } from '@/localization';
import { useAuthStore } from '@/stores/authStore';
import { httpClient } from '@/utils/httpClient';

const CHAT_PATH = '/v1/ai/fintalk/chat';
// A reply takes about two minutes and the gateway gives up at 180s, so wait
// just past that to receive the gateway's answer instead of timing out first.
const SEND_TIMEOUT_MS = 190_000;
const STALE_TIME_MS = 30_000;
const STARTER_PROMPTS = [
  'coach.whyOverspend',
  'coach.saveCar',
  'coach.analyzeSpending',
  'coach.reduceDebt',
  'coach.personality',
  'coach.emergencyFund',
];

export interface FinTalkUsage {
  user_id: string;
  date: string;
  timezone: string;
  requests_today: number;
  output_tokens_today: number;
  last_updated: string;
  /** A null limit is disabled on the server. */
  request_limit: number | null;
  output_token_limit: number | null;
  remaining_requests: number | null;
  remaining_output_tokens: number | null;
}

interface FinTalkHistoryResponse {
  user_id: string;
  day: string;
  exchanges: { time: string; user: string; assistant: string }[];
}

interface FinTalkReply {
  user_id: string;
  response: string;
  suggested_prompts: string[];
  tools_used: unknown[];
}

export interface FinTalkMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
}

export type NewLocalMessage = Pick<FinTalkMessage, 'role' | 'text'>;

/** A message that only exists on this device, such as goal planning steps. */
interface LocalMessage extends FinTalkMessage {
  day: string | undefined;
  /** How many server messages preceded it, to keep the thread chronological. */
  after: number;
}

export const finTalkKeys = {
  all: (userId?: string) => ['ai', 'fintalk', userId ?? null] as const,
  usage: (userId?: string) => [...finTalkKeys.all(userId), 'usage'] as const,
  history: (userId?: string, day?: string) =>
    [...finTalkKeys.all(userId), 'history', day ?? null] as const,
  send: (userId?: string) => [...finTalkKeys.all(userId), 'send'] as const,
};

const NO_MESSAGES: FinTalkMessage[] = [];

function isExhausted(limit: number | null, remaining: number | null) {
  return limit !== null && remaining !== null && remaining <= 0;
}

function exchangeMessages(
  index: number,
  user: string,
  assistant: string,
): FinTalkMessage[] {
  return [
    { id: `exchange-${index}-user`, role: 'user', text: user },
    { id: `exchange-${index}-ai`, role: 'ai', text: assistant },
  ];
}

/** Interleaves device-only messages with the server history, oldest first. */
function mergeThread(
  history: FinTalkMessage[],
  local: LocalMessage[],
): FinTalkMessage[] {
  const thread: FinTalkMessage[] = [];
  let next = 0;
  history.forEach((message, index) => {
    while (next < local.length && local[next].after <= index) {
      thread.push(local[next++]);
    }
    thread.push(message);
  });
  return thread.concat(local.slice(next));
}

/**
 * The Coach conversation: today's history, sending a message, the prompts
 * suggested by the latest reply, and the daily usage limit. Pass the screen's
 * focus state to prevent inactive tabs from fetching or refreshing chat data.
 */
export function useFinTalkChat(enabled = true) {
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.tokens?.userId);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const hasSession = !!userId && sessionReady;
  const isActive = enabled && hasSession;
  const { t } = useLocalization();
  const [replyPrompts, setReplyPrompts] = useState<string[]>([]);
  const [localMessages, setLocalMessages] = useState<LocalMessage[]>([]);

  const usageQuery = useQuery({
    queryKey: finTalkKeys.usage(userId),
    enabled: isActive,
    staleTime: STALE_TIME_MS,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<FinTalkUsage>(
        `${CHAT_PATH}/usage`,
        { signal },
      );
      return response.data;
    },
  });
  const usage = usageQuery.data;
  // The server's calendar day decides which history belongs to "today".
  const day = usage?.date;

  const historyQuery = useQuery({
    queryKey: finTalkKeys.history(userId, day),
    enabled: isActive && !!day,
    staleTime: STALE_TIME_MS,
    retry: 1,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<FinTalkHistoryResponse>(
        `${CHAT_PATH}/history`,
        { params: { day }, signal },
      );
      return response.data.exchanges.flatMap((exchange, index) =>
        exchangeMessages(index, exchange.user, exchange.assistant),
      );
    },
  });
  const history = historyQuery.data;

  const sendMutation = useMutation({
    mutationKey: finTalkKeys.send(userId),
    retry: false,
    mutationFn: async (message: string) => {
      if (!hasSession) throw new Error('INVALID_SESSION');
      const response = await httpClient.post<FinTalkReply>(
        CHAT_PATH,
        { message },
        { timeout: SEND_TIMEOUT_MS },
      );
      return response.data;
    },
    onSuccess: async (reply, message) => {
      const historyKey = finTalkKeys.history(userId, day);
      // An older history fetch must not overwrite the reply appended below.
      await queryClient.cancelQueries({ queryKey: historyKey });
      queryClient.setQueryData<FinTalkMessage[]>(historyKey, (current = []) => [
        ...current,
        ...exchangeMessages(current.length / 2, message, reply.response),
      ]);
      setReplyPrompts([...new Set(reply.suggested_prompts)]);
      void queryClient.invalidateQueries({
        queryKey: finTalkKeys.usage(userId),
      });
    },
    onError: () => {
      // The server may still have processed a request that failed on this side.
      void queryClient.invalidateQueries({ queryKey: finTalkKeys.all(userId) });
    },
  });

  const isReady = !!usage && !!history;
  const isFetching = usageQuery.isFetching || historyQuery.isFetching;
  // While a retry is in flight the screen shows loading again, not the error.
  const loadError =
    !isReady && !isFetching && (usageQuery.isError || historyQuery.isError);
  const limitReached =
    !!usage &&
    (isExhausted(usage.request_limit, usage.remaining_requests) ||
      isExhausted(usage.output_token_limit, usage.remaining_output_tokens));
  const isSending = sendMutation.isPending;
  const canSend = isActive && isReady && !limitReached && !isSending;
  const pendingMessage = isSending ? sendMutation.variables : undefined;

  const messages = useMemo(() => {
    const thread = mergeThread(
      history ?? NO_MESSAGES,
      localMessages.filter((message) => message.day === day),
    );
    if (pendingMessage) {
      thread.push({ id: 'pending', role: 'user', text: pendingMessage });
    }
    return thread;
  }, [history, localMessages, day, pendingMessage]);

  const suggestions = useMemo(
    () =>
      replyPrompts.length > 0
        ? replyPrompts
        : STARTER_PROMPTS.map((key) => t(key)),
    [replyPrompts, t],
  );

  const { mutateAsync } = sendMutation;
  /** Resolves to whether the coach replied; failures surface as `sendFailed`. */
  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      // Read live so a double tap cannot send the same message twice.
      const alreadySending =
        queryClient.isMutating({ mutationKey: finTalkKeys.send(userId) }) > 0;
      if (!message || !canSend || alreadySending) return false;
      try {
        await mutateAsync(message);
        return true;
      } catch {
        return false;
      }
    },
    [queryClient, userId, canSend, mutateAsync],
  );

  /** Like `send`, but resolves to the coach's reply text, or null if none came. */
  const ask = useCallback(
    async (text: string) => {
      const message = text.trim();
      const alreadySending =
        queryClient.isMutating({ mutationKey: finTalkKeys.send(userId) }) > 0;
      if (!message || !canSend || alreadySending) return null;
      try {
        const reply = await mutateAsync(message);
        return reply.response;
      } catch {
        return null;
      }
    },
    [queryClient, userId, canSend, mutateAsync],
  );

  /** Adds messages the chat API never sees, placed after the current history. */
  const addLocalMessages = useCallback(
    (items: NewLocalMessage[]) => {
      const after =
        queryClient.getQueryData<FinTalkMessage[]>(
          finTalkKeys.history(userId, day),
        )?.length ?? 0;
      setLocalMessages((current) => [
        ...current,
        ...items.map((item, index) => ({
          ...item,
          id: `local-${current.length + index}`,
          day,
          after,
        })),
      ]);
    },
    [queryClient, userId, day],
  );

  /** Refetches whatever is stale or failed: usage, and with it the current day. */
  const refresh = useCallback(() => {
    if (!isActive) return;
    // A history fetch during a send could already contain the pending exchange.
    if (queryClient.isMutating({ mutationKey: finTalkKeys.send(userId) }) > 0) {
      return;
    }
    void queryClient.refetchQueries(
      {
        queryKey: finTalkKeys.all(userId),
        type: 'active',
        // Checked against the clock: the `stale` filter lags after the app resumes.
        predicate: (query) => query.isStaleByTime(STALE_TIME_MS),
      },
      { cancelRefetch: false },
    );
  }, [isActive, queryClient, userId]);

  return {
    messages,
    suggestions,
    usage,
    limitReached,
    isReady,
    isLoading: !isReady && !loadError,
    loadError,
    isSending,
    sendFailed: sendMutation.isError,
    canSend,
    send,
    ask,
    addLocalMessages,
    refresh,
  };
}
