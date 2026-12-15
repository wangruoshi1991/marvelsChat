import type { NavigatorState } from './useNavigationState';
import { useCallback } from 'react';
import { Keyboard } from 'react-native';
import { navigationRef, goBackFrom, type RootStackParamList } from './routes';
import { ChatThread } from '../../features/session/useMiaoxunSession';
import { groupMembershipForThread } from '../../features/session/sessionMappers';
import type { ChatAttachmentPreviewRequest } from '../../features/messages/chatAttachmentPreviewContext';
import { type StationPhotoPreviewRequest } from '../../features/station/StationPhotoPreview';
import type { ChatForwardSource } from '../../features/messages/ChatForwardRegistration';

import type { ChatMediaPage } from './useStackState';
import type { useMessageNavigation } from './useMessageNavigation';

export function useMediaNavigation(
  navigatorState: NavigatorState,
  messages: ReturnType<typeof useMessageNavigation>,
) {
  const {
    session,
    workspaceOwnerRef,
    workspaceOwner,
    callExpanded,
    appCallLayerBlocking,
  } = navigatorState.shell;
  const {
    attachmentPreviewRef,
    setAttachmentPreview,
    allowChatRemoval,
    stationPhotoPreviewRef,
    photoFocusOnReturn,
    setStationPhotoPreview,
    focusedRoute,
    forwardRequestRef,
    setForwardRequest,
    chatMediaPageRef,
    setChatMediaPage,
  } = navigatorState.stack;
  const { agentWorkspace, sessionToken } = navigatorState.drafts;
  const { openedThread, sessionUserId, openedThreadId } = messages;

  const openChatAttachmentPreview = (
    request: ChatAttachmentPreviewRequest,
    sourceKey: string,
  ) => {
    if (
      !openedThread ||
      request.token !== session.token ||
      workspaceOwnerRef.current !== workspaceOwner ||
      !navigationRef.isReady() ||
      callExpanded ||
      appCallLayerBlocking
    )
      return;
    const source = navigationRef.getCurrentRoute();
    if (
      !source ||
      source.key !== sourceKey ||
      (source.name !== 'Chat' &&
        source.name !== 'Butler' &&
        source.name !== 'MergedForward')
    )
      return;
    const entry = { ...request, sourceKey: source.key, owner: workspaceOwner };
    const destination = request.imagePreview
      ? 'ChatImagePreview'
      : request.attachment.kind === 'video'
      ? 'ChatVideoPreview'
      : 'ChatFilePreview';
    const params = {
      sourceKey: source.key,
      attachmentId: request.attachment.id,
    };
    Keyboard.dismiss();
    attachmentPreviewRef.current = entry;
    setAttachmentPreview(entry);
    navigationRef.navigate(destination, params);
    return () => {
      if (attachmentPreviewRef.current !== entry) return;
      attachmentPreviewRef.current = undefined;
      setAttachmentPreview(undefined);
      if (!navigationRef.isReady()) return;
      const current = navigationRef.getCurrentRoute();
      const currentParams = current?.params as
        | RootStackParamList['ChatFilePreview']
        | undefined;
      if (
        current?.name === destination &&
        currentParams?.sourceKey === params.sourceKey &&
        currentParams.attachmentId === params.attachmentId
      ) {
        allowChatRemoval.current = true;
        try {
          goBackFrom(destination);
        } finally {
          allowChatRemoval.current = false;
        }
      }
    };
  };
  const openStationPhotoPreview = (
    request: StationPhotoPreviewRequest,
    sourceKey: string,
  ) => {
    const source = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    if (
      !request.token ||
      request.token !== session.token ||
      workspaceOwnerRef.current !== workspaceOwner ||
      source?.key !== sourceKey ||
      stationPhotoPreviewRef.current ||
      callExpanded ||
      appCallLayerBlocking ||
      ('workspaceId' in request.origin
        ? source.name !== 'Task' ||
          agentWorkspace?.id !== request.origin.workspaceId
        : (source.name !== 'Chat' && source.name !== 'Butler') ||
          openedThread?.id !== request.origin.threadId)
    )
      return;
    const entry = { ...request, sourceKey, owner: workspaceOwner };
    photoFocusOnReturn.current = undefined;
    stationPhotoPreviewRef.current = entry;
    setStationPhotoPreview(entry);
    Keyboard.dismiss();
    navigationRef.navigate('StationPhotoPreview', {
      sourceKey,
      assetId: request.initialId,
    });
    return () => {
      if (stationPhotoPreviewRef.current !== entry) return;
      stationPhotoPreviewRef.current = undefined;
      setStationPhotoPreview(undefined);
      allowChatRemoval.current = true;
      try {
        goBackFrom('StationPhotoPreview');
      } finally {
        allowChatRemoval.current = false;
      }
    };
  };
  const { chatGroupAnnouncementReadEnabled } = session;
  const openGroupAnnouncement = useCallback(
    (thread: ChatThread) => {
      if (
        !sessionToken ||
        !sessionUserId ||
        !chatGroupAnnouncementReadEnabled ||
        workspaceOwnerRef.current !== workspaceOwner ||
        !thread.groupId ||
        callExpanded ||
        appCallLayerBlocking ||
        !navigationRef.isReady()
      )
        return;
      const source = navigationRef.getCurrentRoute();
      if (
        !source ||
        source.key !== focusedRoute?.key ||
        (source.name === 'Root'
          ? thread.groupMembershipStatus !== 'active' || thread.hidden
          : source.name !== 'Chat' ||
            thread.id !== openedThreadId ||
            groupMembershipForThread(thread) !== 'active')
      )
        return;
      if (source.name === 'Chat') Keyboard.dismiss();
      navigationRef.navigate('GroupAnnouncement', {
        ownerId: sessionUserId,
        threadId: thread.id,
        groupId: thread.groupId,
      });
    },
    [
      appCallLayerBlocking,
      callExpanded,
      chatGroupAnnouncementReadEnabled,
      focusedRoute?.key,
      openedThreadId,
      sessionToken,
      sessionUserId,
      workspaceOwner,
      workspaceOwnerRef,
    ],
  );
  const openChatForward = (source: ChatForwardSource, sourceKey: string) => {
    const origin = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    const threadId = openedThread?.id;
    if (
      !session.token ||
      !threadId ||
      workspaceOwnerRef.current !== workspaceOwner ||
      callExpanded ||
      appCallLayerBlocking ||
      origin?.key !== sourceKey ||
      (origin.name !== 'Chat' && origin.name !== 'Butler')
    )
      return;
    const entry = { ...source, sourceKey, threadId, owner: workspaceOwner };
    Keyboard.dismiss();
    forwardRequestRef.current = entry;
    setForwardRequest(entry);
    navigationRef.navigate('ChatForward', { sourceKey, threadId });
    return () => {
      if (forwardRequestRef.current !== entry) return;
      forwardRequestRef.current = undefined;
      setForwardRequest(undefined);
      allowChatRemoval.current = true;
      try {
        goBackFrom('ChatForward');
      } finally {
        allowChatRemoval.current = false;
      }
    };
  };
  const openChatMediaPage = (page: ChatMediaPage, sourceKey: string) => {
    const origin = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()
      : undefined;
    const threadId = openedThread?.id;
    if (
      !session.token ||
      !threadId ||
      workspaceOwnerRef.current !== workspaceOwner ||
      origin?.key !== sourceKey ||
      (origin.name !== 'Chat' && origin.name !== 'Butler')
    )
      return;
    const entry = { ...page, sourceKey, threadId, owner: workspaceOwner };
    Keyboard.dismiss();
    chatMediaPageRef.current = entry;
    setChatMediaPage(entry);
    navigationRef.navigate(entry.name, { sourceKey, threadId });
    return () => {
      if (chatMediaPageRef.current !== entry) return;
      allowChatRemoval.current = true;
      try {
        goBackFrom(entry.name);
      } finally {
        allowChatRemoval.current = false;
        if (chatMediaPageRef.current === entry) {
          chatMediaPageRef.current = undefined;
          setChatMediaPage(undefined);
        }
      }
    };
  };
  return {
    openGroupAnnouncement,
    openChatAttachmentPreview,
    openStationPhotoPreview,
    openChatForward,
    openChatMediaPage,
  };
}
