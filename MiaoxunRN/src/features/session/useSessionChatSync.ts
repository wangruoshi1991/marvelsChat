import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { AppSyncDTO } from '../../models/api';
import { apiClient, isAuthSessionError } from '../../services/apiClient';
import { MiaoxunApiError } from '../../services/api/http';
import {
  buildThreadsFromSync,
  mapMessage,
  mergeThreads,
  rememberHistoryCorrections,
} from './sessionMappers';
import { assertAgentDirectoryIdentity } from '../messages/public';
import type { SessionDomains } from './useSessionDomains';
import type { SessionBootstrap } from './useSessionBootstrap';
import type { SessionLifecycle } from './useSessionLifecycle';

export function useSessionChatSync(
  domains: SessionDomains,
  bootstrapActions: SessionBootstrap,
  lifecycle: SessionLifecycle,
) {
  const { scope, chat, catalog, directory } = domains;
  const {
    setCapabilities,
    setNotices,
    setUnreadNoticeCount,
    setErrorMessage,
    tokenRef,
    isCurrentSession,
    sessionVersionRef,
  } = scope;
  const {
    setChatSyncFailed,
    groupThreadsSyncRevisionRef,
    lastSyncAtRef,
    chatSyncCursorRef,
    chatSyncRetryRef,
    syncPromiseRef,
    clearChatSyncRetry,
    applyGroupMessagePinCapability,
    applyGroupAnnouncementCapability,
    setThreads,
    rememberDeletedMessages,
  } = chat;
  const { setProducts, setEntitlements, setCatalogRevision } = catalog;
  const { setAgents, setOwnedAgents } = directory;
  const { refreshBootstrapSnapshot } = bootstrapActions;
  const { expireSession } = lifecycle;

  const applySyncedThreads = useCallback(
    (
      sync: Pick<
        AppSyncDTO,
        | 'threads'
        | 'messagesByThread'
        | 'updatedMessagesByThread'
        | 'deletedMessageIdsByThread'
      >,
      replaceLatestWindow = false,
    ) => {
      rememberDeletedMessages(sync.deletedMessageIdsByThread ?? {});
      if (
        sync.threads.some(
          thread => thread.groupManagementRevision !== undefined,
        )
      )
        groupThreadsSyncRevisionRef.current += 1;
      setThreads(current => {
        const updatedMessages = sync.updatedMessagesByThread ?? {};
        return mergeThreads(
          current,
          buildThreadsFromSync(sync.threads, sync.messagesByThread),
          replaceLatestWindow,
        ).map(thread => {
          const corrections = updatedMessages[thread.id];
          return corrections?.length
            ? rememberHistoryCorrections(thread, corrections.map(mapMessage))
            : thread;
        });
      });
    },
    [groupThreadsSyncRevisionRef, rememberDeletedMessages, setThreads],
  );

  const incrementalSync = useCallback(
    function syncSession(
      showError = false,
      syncAfterPending = false,
    ): Promise<void> {
      const currentToken = tokenRef.current;
      if (!currentToken) {
        return Promise.resolve();
      }

      const version = sessionVersionRef.current;
      const isCurrent = () =>
        sessionVersionRef.current === version && isCurrentSession();
      const pending = syncPromiseRef.current;
      if (pending) {
        if (!syncAfterPending) return pending;
        // A thread-change event may commit after the pending sync selected its
        // rows. Read the new cursor once the pending request finishes.
        return pending.then(() => {
          if (isCurrent()) return syncSession(showError);
        });
      }

      clearChatSyncRetry();
      const useChatSync = chatSyncCursorRef.current !== null;
      const request = (async () => {
        try {
          const updatedAfter = lastSyncAtRef.current;
          const sync = await (useChatSync
            ? apiClient.sync(updatedAfter, currentToken, { chatSync: true })
            : apiClient.sync(updatedAfter, currentToken));
          if (!isCurrent()) return;
          applySyncedThreads(
            sync,
            !updatedAfter && sync.chatHistoryPaginationEnabled === true,
          );
          setNotices(sync.notices);
          setUnreadNoticeCount(sync.unreadNoticeCount);
          if (sync.agents) {
            assertAgentDirectoryIdentity(
              sync.agents.registered,
              sync.agents.owned,
            );
            setAgents(sync.agents.registered);
            setOwnedAgents(sync.agents.owned);
          }
          setProducts(sync.products);
          setEntitlements(sync.entitlements);
          setCatalogRevision(sync.catalogRevision);
          setCapabilities(sync);
          lastSyncAtRef.current = sync.serverTime;
          applyGroupMessagePinCapability(
            sync.chatGroupMessagePinEnabled === true,
          );
          applyGroupAnnouncementCapability(
            sync.chatGroupAnnouncementReadEnabled === true,
          );

          // The feed cursor only advances after the page enters the same
          // guarded state queue as realtime mutations and legacy sync.
          let resetAttempted = false;
          for (let cursor = chatSyncCursorRef.current; cursor; ) {
            const page = await apiClient
              .chatSyncPage(cursor, currentToken)
              .catch(async error => {
                if (!isCurrent()) return undefined;
                if (
                  resetAttempted ||
                  !(error instanceof MiaoxunApiError) ||
                  error.code !== 'CHAT_SYNC_CURSOR_RESET'
                )
                  throw error;
                resetAttempted = true;
                await refreshBootstrapSnapshot(currentToken, false, true);
                return undefined;
              });
            if (!isCurrent()) return;
            if (!page) {
              cursor = chatSyncCursorRef.current;
              continue;
            }
            applySyncedThreads(page);
            chatSyncCursorRef.current = page.nextCursor;
            cursor = page.nextCursor;
            if (page.hasMore) continue;
            setChatSyncFailed(false);
            if (page.retryAfterMs !== undefined) {
              chatSyncRetryRef.current = setTimeout(() => {
                chatSyncRetryRef.current = null;
                if (isCurrent() && AppState.currentState === 'active')
                  syncSession();
              }, page.retryAfterMs);
            }
            break;
          }
        } catch (error) {
          if (!isCurrent()) return;
          if (isAuthSessionError(error)) {
            await expireSession(currentToken);
            return;
          }
          if (showError) {
            setErrorMessage(
              error instanceof Error ? error.message : '增量同步失败。',
            );
          }
          if (useChatSync) setChatSyncFailed(true);
        }
      })();

      syncPromiseRef.current = request;
      request.then(
        () => {
          if (syncPromiseRef.current === request) {
            syncPromiseRef.current = null;
          }
        },
        () => {
          if (syncPromiseRef.current === request) {
            syncPromiseRef.current = null;
          }
        },
      );
      return request;
    },
    [
      applyGroupAnnouncementCapability,
      applyGroupMessagePinCapability,
      applySyncedThreads,
      chatSyncCursorRef,
      chatSyncRetryRef,
      clearChatSyncRetry,
      expireSession,
      isCurrentSession,
      lastSyncAtRef,
      refreshBootstrapSnapshot,
      sessionVersionRef,
      setAgents,
      setCapabilities,
      setCatalogRevision,
      setChatSyncFailed,
      setEntitlements,
      setErrorMessage,
      setNotices,
      setOwnedAgents,
      setProducts,
      setUnreadNoticeCount,
      syncPromiseRef,
      tokenRef,
    ],
  );

  useEffect(() => {
    if (!chatSyncCursorRef.current) return undefined;
    const subscription = AppState.addEventListener('change', state => {
      if (!chatSyncCursorRef.current) return;
      if (state === 'active') incrementalSync(false, true);
      else clearChatSyncRetry();
    });
    return () => subscription.remove();
  }, [chatSyncCursorRef, clearChatSyncRetry, incrementalSync]);

  return { incrementalSync };
}

export type SessionChatSync = ReturnType<typeof useSessionChatSync>;
