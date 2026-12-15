import type { NavigatorState } from './useNavigationState';
import { useCurrentScope } from '../../shared/useCurrentScope';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StackActions } from '@react-navigation/native';
import { navigationRef, goBackFrom, type RootStackParamList } from './routes';
import { createThreadSettingsSource } from '../threadSettingsSource';
import { createReceiptScope } from '../../features/messages/timeline/receiptVisibility';
import type { ConversationManagement } from '../../features/messages/ConversationActionsSheet';
import { ChatThread } from '../../features/session/useMiaoxunSession';
import {
  groupMembershipForThread,
  isOrdinaryConversation,
} from '../../features/session/sessionMappers';
import { appErrorText, textFor } from '../../shared/i18n';
import type {
  GroupChatDetailsDTO,
  GroupChatLeaveResult,
} from '../../services/api/groupChatApi';

import { canMinimizeVoiceCall } from '../../features/voiceCalls/voiceCallPresentation';

export function useMessageNavigation(navigatorState: NavigatorState) {
  const {
    session,
    workspaceOwner,
    workspaceOwnerRef,
    showToast,
    callMinimized,
    callDisplay,
    setCallMinimized,
    callController,
    callExpanded,
    secondFloorOpen,
    launchDismissed,
    launchOverlayVisible,
  } = navigatorState.shell;
  const {
    stackState,
    activeThread,
    activeThreadOwner,
    activeThreadCaptureGeneration,
    setActiveThread,
    allowChatRemoval,
    workspaceContribution,
    setUnreadMentionEntry,
    setActiveThreadOwner,
    chatInStack,
    setWorkspaceContribution,
    routeName,
    unreadMentionEntry,
    chatFocused,
    isPostComposerOpen,
    focusedRoute,
  } = navigatorState.stack;
  const { requestComposerOpen, miaoTask, agentWorkspace, sessionToken } =
    navigatorState.drafts;

  const activeChatRoute = stackState?.routes.find(
    route => route.name === 'Chat' || route.name === 'Butler',
  );
  const routeThreadId = (
    activeChatRoute?.params as RootStackParamList['Chat'] | undefined
  )?.threadId;
  const historyRecoveryGeneration = session.chatHistoryRecoveryGeneration ?? 0;
  const sessionThread = session.threads.find(
    thread => thread.id === routeThreadId,
  );
  const recoveredWithoutThread = Boolean(
    routeThreadId &&
      activeThread?.id === routeThreadId &&
      activeThreadOwner === session.user?.id &&
      isOrdinaryConversation(activeThread) &&
      activeThreadCaptureGeneration.current !== historyRecoveryGeneration &&
      !sessionThread,
  );
  const openedThread = useMemo(() => {
    if (!routeThreadId || activeThreadOwner !== session.user?.id) return null;
    return (
      sessionThread ||
      (!recoveredWithoutThread && activeThread?.id === routeThreadId
        ? activeThread
        : null)
    );
  }, [
    activeThread,
    activeThreadOwner,
    recoveredWithoutThread,
    routeThreadId,
    session.user?.id,
    sessionThread,
  ]);
  useEffect(() => {
    if (!recoveredWithoutThread || !navigationRef.isReady()) return;
    setActiveThread(null);
    allowChatRemoval.current = true;
    try {
      navigationRef.dispatch(StackActions.popToTop());
    } finally {
      allowChatRemoval.current = false;
    }
  }, [allowChatRemoval, recoveredWithoutThread, setActiveThread]);
  const threadSettingsScope = `${workspaceOwner}:${openedThread?.id ?? ''}`;
  const threadSettingsSource = useMemo(
    () => createThreadSettingsSource(threadSettingsScope),
    [threadSettingsScope],
  );
  const openedContribution =
    workspaceContribution?.owner === workspaceOwner &&
    workspaceContribution.threadId === openedThread?.id
      ? workspaceContribution.contribution
      : undefined;
  const sessionUserId = session.user?.id;
  const threadOwner = useRef({ sessionUserId, historyRecoveryGeneration });
  useLayoutEffect(() => {
    threadOwner.current = { sessionUserId, historyRecoveryGeneration };
  }, [sessionUserId, historyRecoveryGeneration]);
  const {
    setActiveThreadId,
    clearConversationHistory,
    hideConversation,
    markConversationRead,
    setConversationPreferences,
  } = session;
  const openThread = useCallback(
    (thread: ChatThread, locateUnreadMention = false) => {
      if (
        !navigationRef.isReady() ||
        workspaceOwnerRef.current !== workspaceOwner
      )
        return;
      setUnreadMentionEntry(
        locateUnreadMention
          ? { owner: workspaceOwner, threadId: thread.id }
          : null,
      );
      activeThreadCaptureGeneration.current =
        threadOwner.current.historyRecoveryGeneration;
      setActiveThread(thread);
      setActiveThreadOwner(threadOwner.current.sessionUserId || null);
      setActiveThreadId(thread.id);
      const chatRoute = thread.agentId === 'miaoxun-butler' ? 'Butler' : 'Chat';
      const state = navigationRef.getRootState();
      if (!state) return;
      const current = state.routes[state.index];
      const params = { threadId: thread.id };
      if (current.name === chatRoute) {
        navigationRef.setParams(params);
        return;
      }
      if (current.name === 'Root') {
        navigationRef.navigate(chatRoute, params);
        return;
      }

      // Transient pages, including tasks, do not remain under a new chat.
      allowChatRemoval.current = true;
      try {
        if (state.index === 1) {
          navigationRef.dispatch(StackActions.replace(chatRoute, params));
        } else if (state.routes[1]?.name === chatRoute) {
          navigationRef.dispatch(StackActions.popTo(chatRoute, params));
        } else {
          navigationRef.resetRoot({
            routes: [
              { name: 'Root', key: state.routes[0].key },
              { name: chatRoute, params },
            ],
          });
        }
      } finally {
        allowChatRemoval.current = false;
      }
    },
    [
      activeThreadCaptureGeneration,
      allowChatRemoval,
      setActiveThread,
      setActiveThreadId,
      setActiveThreadOwner,
      setUnreadMentionEntry,
      workspaceOwner,
      workspaceOwnerRef,
    ],
  );
  const openUnreadMention = useCallback(
    (thread: ChatThread) => openThread(thread, true),
    [openThread],
  );

  const manageConversation = useCallback<ConversationManagement>(
    async (thread, action) => {
      if (action === 'hide') return hideConversation(thread.id);
      if (action === 'clear') return clearConversationHistory(thread.id);
      if (action === 'pin')
        return setConversationPreferences(thread.id, {
          pinned: !thread.pinned,
        });
      if (action === 'mute')
        return setConversationPreferences(thread.id, { muted: !thread.muted });
      return thread.unreadCount || thread.manualUnread
        ? markConversationRead(thread.id)
        : setConversationPreferences(thread.id, { manualUnread: true });
    },
    [
      clearConversationHistory,
      hideConversation,
      markConversationRead,
      setConversationPreferences,
    ],
  );

  const hadChatInStack = useRef(false);
  useEffect(() => {
    if (hadChatInStack.current && !chatInStack) {
      setActiveThread(null);
      setActiveThreadOwner(null);
      setUnreadMentionEntry(null);
      setWorkspaceContribution(null);
      setActiveThreadId(null);
    }
    hadChatInStack.current = chatInStack;
  }, [
    chatInStack,
    setActiveThread,
    setActiveThreadId,
    setActiveThreadOwner,
    setUnreadMentionEntry,
    setWorkspaceContribution,
  ]);

  const closeThread = () => {
    if (workspaceOwnerRef.current !== workspaceOwner) return;
    allowChatRemoval.current = true;
    try {
      if (routeName === 'Chat' || routeName === 'Butler') goBackFrom(routeName);
    } finally {
      allowChatRemoval.current = false;
    }
  };

  const openedGroupId = openedThread?.groupId;
  const { refreshGroupChat, language } = session;
  const refreshOpenedGroup = useCallback(
    async (receipt?: GroupChatDetailsDTO | GroupChatLeaveResult) => {
      if (!openedGroupId || workspaceOwnerRef.current !== workspaceOwner)
        return;
      await refreshGroupChat(openedGroupId, receipt);
    },
    [openedGroupId, refreshGroupChat, workspaceOwner, workspaceOwnerRef],
  );
  const applyOpenedGroupLeave = useCallback(
    async (revision?: number) => {
      try {
        await refreshOpenedGroup({
          ok: true,
          groupManagementRevision: revision,
        });
      } catch (error) {
        if (workspaceOwnerRef.current !== workspaceOwner) return;
        showToast(
          appErrorText(
            language,
            error,
            '群聊状态同步失败',
            'Could not refresh the group status',
          ),
        );
      }
    },
    [
      language,
      refreshOpenedGroup,
      showToast,
      workspaceOwner,
      workspaceOwnerRef,
    ],
  );

  useEffect(() => {
    if (!callMinimized || canMinimizeVoiceCall(callDisplay)) return;
    setCallMinimized(false);
    if (
      !callDisplay ||
      (callDisplay.phase !== 'ended' && callDisplay.phase !== 'failed')
    )
      return;
    showToast(
      callDisplay.message ??
        textFor(
          session.language,
          callDisplay.phase === 'failed' ? '通话失败' : '通话已结束',
          callDisplay.phase === 'failed' ? 'Call failed' : 'Call ended',
        ),
    );
    callController?.dismiss();
  }, [
    callController,
    callDisplay,
    callMinimized,
    session.language,
    setCallMinimized,
    showToast,
  ]);

  const openedThreadId = openedThread?.id;
  const openedUnreadMention =
    unreadMentionEntry?.owner === workspaceOwner &&
    unreadMentionEntry.threadId === openedThreadId
      ? unreadMentionEntry
      : null;
  const readSequence = openedThread?.readSequence ?? 0;
  const readableSequence =
    openedThread?.messages.reduce(
      (latest, message) => Math.max(latest, message.unreadSequence ?? 0),
      activeThread?.unreadSequence ?? 0,
    ) ?? 0;
  const markThreadRead = session.markThreadRead;
  const manualUnreadOnEntry =
    session.chatConversationManagementEnabled &&
    openedThread?.manualUnread === true;
  const receiptScope = useMemo(createReceiptScope, [
    workspaceOwner,
    openedThreadId,
  ]);
  const readEntry = useRef<typeof receiptScope | null>(null);
  const useViewportRead = Boolean(
    openedThread && isOrdinaryConversation(openedThread),
  );
  const [overlayBlocking, setOverlayBlocking] = useState(false);
  const chatVisible =
    chatFocused &&
    !callExpanded &&
    !secondFloorOpen &&
    !isPostComposerOpen &&
    !requestComposerOpen &&
    !miaoTask &&
    !agentWorkspace;
  const receiptActive = Boolean(
    chatVisible &&
      launchDismissed &&
      sessionToken &&
      sessionUserId &&
      openedThreadId &&
      activeThreadOwner === sessionUserId,
  );
  const readScope = useMemo(
    () => ({
      receiptScope,
      routeKey: focusedRoute?.key,
      openedUnreadMention,
      receiptActive,
    }),
    [receiptScope, focusedRoute?.key, openedUnreadMention, receiptActive],
  );
  const isCurrentReadScreen = useCurrentScope(readScope);
  const canReadOnRoute = useCallback(
    () =>
      readScope.receiptActive &&
      isCurrentReadScreen() &&
      !receiptScope.isSuspended() &&
      navigationRef.isReady() &&
      navigationRef.getCurrentRoute()?.key === readScope.routeKey,
    [isCurrentReadScreen, readScope, receiptScope],
  );
  useEffect(() => {
    if (!openedThreadId || !chatFocused) readEntry.current = null;
  }, [openedThreadId, chatFocused]);

  const readVisibleMessages = useCallback(
    (readThrough: number) => {
      if (
        !openedThreadId ||
        openedUnreadMention ||
        !canReadOnRoute() ||
        readThrough <= readSequence
      )
        return;
      const clearManualUnread =
        readEntry.current !== receiptScope && manualUnreadOnEntry;
      readEntry.current = receiptScope;
      if (clearManualUnread)
        markThreadRead(openedThreadId, readThrough, canReadOnRoute, {
          clearManualUnread: true,
        });
      else markThreadRead(openedThreadId, readThrough, canReadOnRoute);
    },
    [
      canReadOnRoute,
      manualUnreadOnEntry,
      markThreadRead,
      openedThreadId,
      openedUnreadMention,
      readSequence,
      receiptScope,
    ],
  );
  const acknowledgeUnreadMention = useCallback(
    async (readThrough: number) => {
      if (!openedUnreadMention || !canReadOnRoute()) return;
      await markThreadRead(
        openedUnreadMention.threadId,
        readThrough,
        canReadOnRoute,
        { requireReceipt: true },
      );
    },
    [canReadOnRoute, markThreadRead, openedUnreadMention],
  );
  const returnFromUnreadMention = useCallback(() => {
    if (!isCurrentReadScreen()) return;
    setUnreadMentionEntry(entry =>
      entry === openedUnreadMention ? null : entry,
    );
  }, [isCurrentReadScreen, openedUnreadMention, setUnreadMentionEntry]);
  const onTimelineReadable = useCallback(
    (canReadNow: () => boolean) => {
      if (!openedThreadId || openedUnreadMention) return;
      const canRead = () => canReadOnRoute() && canReadNow();
      if (!canRead()) return;
      const clearManualUnread =
        readEntry.current !== receiptScope && manualUnreadOnEntry;
      // Ordinary chats must wait for a real viewport before advancing the cursor.
      if (useViewportRead && !clearManualUnread) return;
      readEntry.current = receiptScope;
      const through = useViewportRead ? readSequence : readableSequence;
      if (clearManualUnread)
        markThreadRead(openedThreadId, through, canRead, {
          clearManualUnread: true,
        });
      else if (through > readSequence)
        markThreadRead(openedThreadId, through, canRead);
    },
    [
      canReadOnRoute,
      manualUnreadOnEntry,
      markThreadRead,
      openedThreadId,
      openedUnreadMention,
      readableSequence,
      readSequence,
      receiptScope,
      useViewportRead,
    ],
  );

  const typingThreadId =
    session.chatTypingEnabled &&
    session.user &&
    routeName === 'Chat' &&
    chatVisible &&
    !launchOverlayVisible &&
    openedThread &&
    !openedThread.agentId &&
    ((openedThread.kind === 'direct' &&
      openedThread.peerUserId &&
      !openedThread.groupId) ||
      (openedThread.groupId &&
        groupMembershipForThread(openedThread) === 'active'))
      ? openedThread.id
      : null;
  const typingPeerUserId =
    typingThreadId && openedThread?.kind === 'direct'
      ? openedThread.peerUserId ?? undefined
      : undefined;
  const { setTypingThread, reportTyping, typingSnapshot } = session;
  const isCurrentTypingThread = useCurrentScope(typingThreadId);

  useLayoutEffect(() => {
    if (!typingThreadId) return;
    setTypingThread(typingThreadId, typingPeerUserId);
    return () => setTypingThread(null);
  }, [setTypingThread, typingPeerUserId, typingThreadId]);
  return {
    openedContribution,
    openedThread,
    openThread,
    language,
    sessionUserId,
    openedThreadId,
    openUnreadMention,
    manageConversation,
    threadSettingsSource,
    openedGroupId,
    openedUnreadMention,
    acknowledgeUnreadMention,
    returnFromUnreadMention,
    receiptActive,
    overlayBlocking,
    receiptScope,
    onTimelineReadable,
    useViewportRead,
    readVisibleMessages,
    typingThreadId,
    typingSnapshot,
    isCurrentTypingThread,
    reportTyping,
    closeThread,
    applyOpenedGroupLeave,
    refreshOpenedGroup,
    setOverlayBlocking,
  };
}
