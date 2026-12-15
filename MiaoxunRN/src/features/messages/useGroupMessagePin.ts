import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GroupChatRole } from '../../models/api';
import {
  groupMessagePinApi,
  type GroupMessagePinDuration,
  type GroupMessagePinState,
} from '../../services/api/groupMessagePinApi';
import { MiaoxunApiError } from '../../services/api/http';
import { textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { ChatMessage } from '../session';
import type { Language } from '../../models/language';

type PinIntent = {
  scope: object;
  revision: number;
} & (
  | { kind: 'set'; messageId: string; replacing: boolean }
  | { kind: 'clear'; source: 'banner' | 'message' }
);

export function useGroupMessagePin({
  historyScope,
  threadId,
  token,
  role,
  syncVersion,
  language,
  isUnavailable,
  onError,
}: {
  historyScope: string;
  threadId: string;
  token?: string;
  role?: GroupChatRole | null;
  syncVersion?: number;
  language: Language;
  isUnavailable: (id: string) => boolean;
  onError: (message: string) => void;
}) {
  const scope = useMemo(
    () => ({ historyScope, token, role }),
    [historyScope, role, token],
  );
  const isCurrent = useCurrentScope(scope);
  const request = useRef(0);
  const writing = useRef<object | null>(null);
  const [busyScope, setBusyScope] = useState<object>();
  const [loaded, setLoaded] = useState<{
    scope: object;
    state?: GroupMessagePinState;
    expires?: number;
    failed?: boolean;
  }>();
  const [prompt, setPrompt] = useState<PinIntent>();
  const currentPrompt = useRef<PinIntent | undefined>(undefined);
  const updatePrompt = (next?: PinIntent) => {
    currentPrompt.current = next;
    setPrompt(next);
  };
  const manager = role === 'owner' || role === 'admin';
  const current = loaded?.scope === scope ? loaded : undefined;
  const state = current?.state;
  const projectedPin = state?.pin;
  const hidden = Boolean(projectedPin && isUnavailable(projectedPin.messageId));
  const expired =
    current?.expires !== undefined && current.expires <= Date.now();
  const pin = hidden || expired ? null : projectedPin;
  const busy = busyScope === scope;
  const intent = manager && prompt?.scope === scope ? prompt : undefined;
  const t = (zh: string, en: string) => textFor(language, zh, en);

  const apply = useCallback(
    (result: GroupMessagePinState) => {
      const expiry = result.pin?.expiresAt ?? result.hiddenPinExpiresAt;
      setLoaded({
        scope,
        state: result,
        expires: expiry
          ? Date.now() + Date.parse(expiry) - Date.parse(result.serverTime)
          : undefined,
      });
    },
    [scope],
  );

  const refresh = useCallback(async () => {
    if (!token || !isCurrent() || writing.current === scope) return;
    const id = ++request.current;
    try {
      const result = await groupMessagePinApi.get(threadId, token);
      if (isCurrent() && id === request.current) apply(result);
    } catch {
      if (isCurrent() && id === request.current)
        setLoaded({ scope, failed: true });
    }
  }, [apply, isCurrent, scope, threadId, token]);

  useEffect(() => {
    refresh();
  }, [refresh, syncVersion]);

  useEffect(() => {
    if (hidden) refresh();
  }, [hidden, projectedPin?.messageId, refresh]);

  useEffect(() => {
    const expires = current?.expires;
    if (expires === undefined) return;
    const delay = Math.max(0, expires - Date.now());
    const timer = setTimeout(() => {
      if (!isCurrent()) return;
      setLoaded(previous => (previous === current ? undefined : previous));
      refresh();
    }, delay);
    return () => clearTimeout(timer);
  }, [current, isCurrent, refresh]);

  const canClear = Boolean(
    manager && !expired && (pin || state?.canClearHiddenPin),
  );
  const messageAction = (message: ChatMessage) => {
    if (!manager || !token || busy || !state || expired || hidden)
      return undefined;
    if (pin?.messageId === message.id) return 'clear';
    return message.senderType === 'user' &&
      message.clientMessageId &&
      !message.deletedAt &&
      !message.recalledAt &&
      !message.localStatus &&
      !isUnavailable(message.id)
      ? 'set'
      : undefined;
  };
  const confirmClear = (source: 'banner' | 'message' = 'banner') => {
    if (!state || !canClear || !isCurrent() || writing.current === scope)
      return;
    updatePrompt({ scope, kind: 'clear', revision: state.revision, source });
  };
  const begin = (message: ChatMessage) => {
    if (!state || !isCurrent() || writing.current === scope) return;
    const operation = messageAction(message);
    if (operation === 'clear') confirmClear('message');
    if (operation === 'set')
      updatePrompt({
        scope,
        kind: 'set',
        messageId: message.id,
        revision: state.revision,
        replacing: Boolean(pin || state.canClearHiddenPin),
      });
  };
  const closeCurrentPrompt = () => {
    if (
      !intent ||
      currentPrompt.current !== intent ||
      !isCurrent() ||
      writing.current === scope
    )
      return false;
    updatePrompt(undefined);
    return true;
  };
  const cancel = () => {
    closeCurrentPrompt();
  };
  const confirm = async (duration: GroupMessagePinDuration) => {
    if (!intent || !token || !closeCurrentPrompt()) return;
    if (
      !state ||
      state.revision !== intent.revision ||
      expired ||
      hidden ||
      (intent.kind === 'clear' && !canClear) ||
      (intent.kind === 'set' && isUnavailable(intent.messageId))
    ) {
      onError(
        t(
          '群置顶或消息状态已变化，请重新操作。',
          'The pin or message changed. Open the action again.',
        ),
      );
      return;
    }

    ++request.current;
    writing.current = scope;
    setBusyScope(scope);
    try {
      const result =
        intent.kind === 'clear'
          ? await groupMessagePinApi.clear(
              threadId,
              { baseRevision: intent.revision },
              token,
            )
          : await groupMessagePinApi.set(
              threadId,
              {
                baseRevision: intent.revision,
                messageId: intent.messageId,
                duration,
              },
              token,
            );
      if (isCurrent()) apply(result);
    } catch (error) {
      if (!isCurrent()) return;
      setLoaded(undefined);
      const code = error instanceof MiaoxunApiError ? error.code : undefined;
      onError(
        code === 'GROUP_PIN_CHANGED'
          ? t(
              '群置顶已变化，正在读取最新状态，请重新确认。',
              'The group pin changed. Check the latest pin and confirm again.',
            )
          : error instanceof MiaoxunApiError && error.status === 403
          ? t(
              '当前群权限无法修改置顶。',
              'Your group role cannot change the pin.',
            )
          : error instanceof MiaoxunApiError && error.status === 404
          ? t('这条消息已不可用。', 'This message is no longer available.')
          : t(
              '置顶操作未获确认，正在核对群置顶。',
              'The pin update was not confirmed. Checking the current pin.',
            ),
      );
    } finally {
      if (writing.current === scope) writing.current = null;
      if (isCurrent()) {
        setBusyScope(undefined);
        refresh();
      }
    }
  };

  return {
    pin,
    hiddenClearAvailable: canClear && !pin,
    readFailed: current?.failed === true,
    busy,
    intent,
    isCurrent,
    canClear,
    refresh,
    messageAction,
    begin,
    confirmClear,
    cancel,
    confirm,
  };
}
