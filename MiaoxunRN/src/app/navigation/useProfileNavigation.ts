import type { NavigatorState } from './useNavigationState';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { StackActions } from '@react-navigation/native';
import { navigationRef, goBackFrom, type RootStackParamList } from './routes';
import { isGroupJoinNotice } from '../../features/messages/groupJoinNotice';
import type { GroupJoinTasks } from '../../features/messages/GroupJoinTaskNotices';
import { useGroupJoinTasks } from '../../features/messages/useGroupJoinTasks';
import {
  useProfileFlows,
  type PersonalQRCodeRequest,
} from '../../features/profile/useProfileFlows';
import { appErrorText, textFor } from '../../shared/i18n';

import type { MessageMenuEntry } from './useStackState';
import { useExternalLink } from './useExternalLink';
import type { useMessageNavigation } from './useMessageNavigation';

type MessageMenuAction =
  | 'close'
  | 'scan'
  | 'search'
  | 'create-group'
  | 'add-friend';
export function useProfileNavigation(
  navigatorState: NavigatorState,
  messages: ReturnType<typeof useMessageNavigation>,
) {
  const {
    session,
    selectedTab,
    selectedMessageTab,
    workspaceOwner,
    showToast,
    workspaceOwnerRef,
    callExpanded,
    appCallLayerBlocking,
    setSearchQuery,
    launchOverlayVisible,
    secondFloorOpen,
    launchDismissed,
  } = navigatorState.shell;
  const {
    closedGroupJoinRequest,
    activeGroupJoin,
    rootFocused,
    groupJoinRequest,
    focusedRoute,
    qrEntryRef,
    dismissedQR,
    setQREntry,
    routeName,
    pendingScan,
    messageMenuRef,
    setMessageMenu,
    dismissingMessageMenu,
    stackState,
  } = navigatorState.stack;
  const { language, openThread } = messages;

  const closePublicProfileModal = useCallback(
    () => goBackFrom('PublicProfile'),
    [],
  );
  const closeGroupJoin = useCallback(() => {
    closedGroupJoinRequest.current = activeGroupJoin?.requestId;
    goBackFrom('GroupJoin');
  }, [activeGroupJoin?.requestId, closedGroupJoinRequest]);

  const {
    chatGroupJoinApprovalEnabled,
    chatGroupJoinTaskApprovalsEnabled,
    chatGroupJoinTaskResultsEnabled,
    loadApprovedGroupThread,
  } = session;
  const showXun =
    rootFocused && selectedTab === 'messages' && Boolean(session.token);
  const showXunTasks = showXun && selectedMessageTab === 'tasks';
  const isCurrentGroupJoinTaskPage = useCurrentScope(
    showXunTasks ? workspaceOwner : null,
  );
  const groupJoinTaskData = useGroupJoinTasks({
    token: session.token,
    language,
    approvalsEnabled: showXun && chatGroupJoinTaskApprovalsEnabled === true,
    resultsEnabled: chatGroupJoinTaskResultsEnabled === true,
    myRequestsEnabled: showXunTasks && chatGroupJoinApprovalEnabled,
    onDecided: decision => {
      if (!isCurrentGroupJoinTaskPage()) return;
      showToast(
        decision === 'approve'
          ? textFor(language, '已同意入群申请', 'Join request approved')
          : textFor(language, '已拒绝入群申请', 'Join request declined'),
      );
    },
  });
  const groupJoinNotices = useMemo(
    () => session.notices.filter(isGroupJoinNotice),
    [session.notices],
  );
  const conversationNotices = useMemo(
    () => session.notices.filter(notice => !isGroupJoinNotice(notice)),
    [session.notices],
  );
  const openGroupJoin = useCallback(
    (code?: string, targetRequestId?: string) => {
      if (
        !session.user?.id ||
        !navigationRef.isReady() ||
        workspaceOwnerRef.current !== workspaceOwner
      )
        return;
      if (!chatGroupJoinApprovalEnabled) {
        showToast(
          textFor(
            language,
            '当前无法使用入群申请',
            'Group join requests are unavailable',
          ),
        );
        return;
      }
      const params = {
        ownerId: session.user.id,
        requestId: ++groupJoinRequest.current,
        ...(code ? { code } : {}),
        ...(targetRequestId ? { targetRequestId } : {}),
      };
      const from = navigationRef.getCurrentRoute()?.name;
      if (from === 'Scan') {
        navigationRef.dispatch(StackActions.replace('GroupJoin', params));
      } else {
        navigationRef.navigate('GroupJoin', params);
      }
    },
    [
      chatGroupJoinApprovalEnabled,
      groupJoinRequest,
      language,
      session.user?.id,
      showToast,
      workspaceOwner,
      workspaceOwnerRef,
    ],
  );
  const isGroupJoinCurrent = useCallback(
    () =>
      Boolean(
        activeGroupJoin &&
          closedGroupJoinRequest.current !== activeGroupJoin.requestId &&
          workspaceOwnerRef.current === workspaceOwner &&
          navigationRef.getCurrentRoute()?.key === focusedRoute?.key &&
          (
            navigationRef.getCurrentRoute()?.params as
              | RootStackParamList['GroupJoin']
              | undefined
          )?.requestId === activeGroupJoin.requestId,
      ),
    [
      activeGroupJoin,
      closedGroupJoinRequest,
      focusedRoute?.key,
      workspaceOwner,
      workspaceOwnerRef,
    ],
  );
  const groupJoinTasks: GroupJoinTasks | undefined =
    chatGroupJoinApprovalEnabled
      ? {
          ...groupJoinTaskData,
          notices: groupJoinNotices,
          onOpen: notice => {
            if (
              navigationRef.getCurrentRoute()?.name !== 'Root' ||
              selectedTab !== 'messages' ||
              selectedMessageTab !== 'tasks' ||
              workspaceOwnerRef.current !== workspaceOwner
            )
              return;
            openGroupJoin(undefined, notice?.targetId ?? undefined);
            if (!notice || notice.readAt) return;
            session.markNotificationRead(notice.id).catch(() => {
              if (workspaceOwnerRef.current !== workspaceOwner) return;
              showToast(
                textFor(
                  language,
                  '无法将入群消息标为已读，请稍后重试。',
                  'Could not mark the join result as read. Try again.',
                ),
              );
            });
          },
        }
      : undefined;
  const openApprovedGroupThread = useCallback(
    async (threadId: string) => {
      if (!isGroupJoinCurrent()) return;
      const thread = await loadApprovedGroupThread(threadId);
      if (!isGroupJoinCurrent()) return;
      if (!thread)
        throw new Error(
          textFor(
            language,
            '当前无法打开群聊，请刷新入群申请',
            'Cannot open the group. Refresh your join requests.',
          ),
        );
      closedGroupJoinRequest.current = activeGroupJoin?.requestId;
      openThread(thread);
    },
    [
      activeGroupJoin?.requestId,
      closedGroupJoinRequest,
      isGroupJoinCurrent,
      language,
      loadApprovedGroupThread,
      openThread,
    ],
  );
  const openProfileRoute = useCallback(() => {
    if (!navigationRef.isReady()) return;
    if (navigationRef.getCurrentRoute()?.name === 'Scan') {
      navigationRef.dispatch(StackActions.replace('PublicProfile'));
    } else {
      navigationRef.navigate('PublicProfile');
    }
  }, []);
  const canOpenPersonalQRCode = useCurrentScope(
    session.token &&
      rootFocused &&
      selectedTab === 'station' &&
      !callExpanded &&
      !appCallLayerBlocking
      ? `${workspaceOwner}:${focusedRoute?.key}:${session.user?.aiId}`
      : null,
  );
  const openPersonalQRCode = (request: PersonalQRCodeRequest) => {
    const source = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    if (
      !session.token ||
      request.aiId !== session.user?.aiId ||
      !canOpenPersonalQRCode() ||
      workspaceOwnerRef.current !== workspaceOwner ||
      source?.name !== 'Root' ||
      source.key !== focusedRoute?.key ||
      selectedTab !== 'station' ||
      !rootFocused ||
      qrEntryRef.current ||
      callExpanded ||
      appCallLayerBlocking
    )
      return;
    dismissedQR.current = undefined;
    const entry = { ...request, owner: workspaceOwner, sourceKey: source.key };
    qrEntryRef.current = entry;
    setQREntry(entry);
  };
  const profileFlows = useProfileFlows({
    sessionOwner: workspaceOwner,
    profileVisible: routeName === 'PublicProfile',
    language: session.language,
    user: session.user,
    loadPublicProfileByAiId: session.loadPublicProfileByAiId,
    resolveScanPayload: session.resolveScanPayload,
    openGroupJoinCode: openGroupJoin,
    showToast,
    openModal: openProfileRoute,
    openPersonalQRCode,
    closePublicProfileModal,
  });

  useExternalLink({
    owner: session.token && session.user?.id ? workspaceOwner : null,
    ready:
      !!stackState &&
      launchDismissed &&
      !session.isRestoring &&
      session.restoreStatus === 'authenticated',
    language: session.language,
    resolveScanPayload: session.resolveScanPayload,
    openResolvedPublicProfile: profileFlows.openResolvedPublicProfile,
    openGroupJoin,
    showToast,
  });
  const openFriendThread = useCallback(
    async (friendUserId: string, isProfileCurrent?: () => boolean) => {
      const canOpen = () =>
        workspaceOwnerRef.current === workspaceOwner &&
        (!isProfileCurrent || isProfileCurrent());
      try {
        const thread = await session.openFriendThread(friendUserId);
        if (!canOpen()) return;
        openThread(thread);
      } catch (error) {
        if (!canOpen()) return;
        const message = appErrorText(
          session.language,
          error,
          '无法打开好友聊天',
          'Cannot open friend chat',
        );
        if (isProfileCurrent) throw new Error(message);
        showToast(message);
      }
    },
    [openThread, session, showToast, workspaceOwner, workspaceOwnerRef],
  );

  const copyFriendCode = () => {
    const friendCode = session.user?.friendCode;
    if (!friendCode) return;
    Clipboard.setString(friendCode);
    showToast(textFor(session.language, '已复制 AI ID', 'AI ID copied'));
  };

  const { startQRCodeScan } = profileFlows;
  const startPendingScan = useCallback(
    (scanRoute: 'Root' | 'Scan', routeKey: string) => {
      const request = pendingScan.current;
      const route = navigationRef.getCurrentRoute();
      const root = navigationRef.getRootState()?.routes[0];
      if (
        !request ||
        request.started ||
        request.owner !== workspaceOwnerRef.current ||
        request.rootKey !== root?.key ||
        route?.name !== scanRoute ||
        route.key !== routeKey
      )
        return;
      request.started = true;
      startQRCodeScan()
        .finally(() => {
          if (pendingScan.current !== request) return;
          pendingScan.current = null;
          if (
            scanRoute === 'Scan' &&
            navigationRef.getCurrentRoute()?.key === route.key
          )
            goBackFrom('Scan');
        })
        .catch(() => undefined);
    },
    [pendingScan, startQRCodeScan, workspaceOwnerRef],
  );
  const messageMenuSourceIsCurrent = (entry: MessageMenuEntry) => {
    const route = navigationRef.getCurrentRoute();
    return (
      entry.owner === workspaceOwnerRef.current &&
      route?.name === 'Root' &&
      route.key === entry.rootKey
    );
  };
  const openMessageSearch = useCallback(() => {
    setSearchQuery('');
    navigationRef.navigate('Search');
  }, [setSearchQuery]);
  const handleMessageMenuAction = (
    entry: MessageMenuEntry,
    action: MessageMenuAction,
  ) => {
    if (
      messageMenuRef.current !== entry ||
      !messageMenuSourceIsCurrent(entry) ||
      callExpanded ||
      appCallLayerBlocking ||
      (action === 'scan' && (profileFlows.isScanning() || pendingScan.current))
    )
      return;
    messageMenuRef.current = undefined;
    setMessageMenu(undefined);
    switch (action) {
      case 'close':
      case 'scan':
        dismissingMessageMenu.current = { entry, action };
        return;
      case 'search':
        openMessageSearch();
        return;
      case 'create-group':
        navigationRef.navigate('CreateGroup');
        return;
      case 'add-friend':
        navigationRef.navigate('AddFriend');
        return;
    }
  };
  const onMessageMenuDismiss = (entry: MessageMenuEntry) => {
    const dismissed = dismissingMessageMenu.current;
    if (dismissed?.entry !== entry) return;
    dismissingMessageMenu.current = undefined;
    if (!messageMenuSourceIsCurrent(entry)) return;
    if (dismissed.action === 'close') {
      entry.restoreFocus?.();
      return;
    }
    if (profileFlows.isScanning() || pendingScan.current) return;
    pendingScan.current = {
      owner: entry.owner,
      rootKey: entry.rootKey,
      started: false,
    };
    if (Platform.OS === 'ios') {
      // Keep a native presenter for the scanner and its replacement route.
      navigationRef.navigate('Scan');
    } else {
      startPendingScan('Root', entry.rootKey);
    }
  };
  const currentMessageMenuSource = useCurrentScope(
    session.token &&
      rootFocused &&
      !launchOverlayVisible &&
      selectedTab === 'messages' &&
      !secondFloorOpen &&
      !callExpanded &&
      !appCallLayerBlocking
      ? `${workspaceOwner}:${focusedRoute?.key}`
      : null,
  );
  const openMessageMenu = (
    anchorTop?: number,
    pullHintVisible?: boolean,
    restoreFocus?: () => void,
  ) => {
    const source = navigationRef.getCurrentRoute();
    if (
      !session.token ||
      !rootFocused ||
      launchOverlayVisible ||
      selectedTab !== 'messages' ||
      secondFloorOpen ||
      callExpanded ||
      appCallLayerBlocking ||
      !currentMessageMenuSource() ||
      workspaceOwnerRef.current !== workspaceOwner ||
      source?.name !== 'Root' ||
      source.key !== focusedRoute?.key ||
      pendingScan.current ||
      messageMenuRef.current
    )
      return;
    const entry = {
      owner: workspaceOwner,
      rootKey: source.key,
      anchorTop,
      pullHintVisible,
      restoreFocus,
    };
    dismissingMessageMenu.current = undefined;
    messageMenuRef.current = entry;
    setMessageMenu(entry);
  };

  return {
    conversationNotices,
    groupJoinTasks,
    openMessageMenu,
    openMessageSearch,
    copyFriendCode,
    profileFlows,
    openFriendThread,
    isGroupJoinCurrent,
    closeGroupJoin,
    openApprovedGroupThread,
    startPendingScan,
    messageMenuSourceIsCurrent,
    onMessageMenuDismiss,
    handleMessageMenuAction,
    chatGroupJoinApprovalEnabled,
  };
}
