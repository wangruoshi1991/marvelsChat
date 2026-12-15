import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { type NavigationState } from '@react-navigation/native';
import { navigationRef, type RootStackParamList } from './routes';
import { ChatThread } from '../../features/session/useMiaoxunSession';
import type { ChatAttachmentPreviewRequest } from '../../features/messages/chatAttachmentPreviewContext';
import { type StationPhotoPreviewRequest } from '../../features/station/StationPhotoPreview';
import type { ChatPhotoAlbumSource } from '../../features/messages/ChatPhotoAlbumRegistration';
import type { ChatAttachmentReviewSource } from '../../features/messages/ChatAttachmentReviewRegistration';
import type { ChatForwardSource } from '../../features/messages/ChatForwardRegistration';
import { type PersonalQRCodeRequest } from '../../features/profile/useProfileFlows';
import { type StationAvatar3dRequest } from '../../features/station/StationScreen';
import type { ComicPublishDraft } from '../../models/chatContentPreview';
import type { WorkspaceContribution } from '../../features/messages/WorkspaceContributionCard';

import type { useRootTabs } from './useRootTabs';

export type ChatMediaPage =
  | { name: 'ChatAttachmentReview'; source: ChatAttachmentReviewSource }
  | { name: 'ChatPhotoAlbum'; source: ChatPhotoAlbumSource };
type PendingScan = {
  owner: string;
  rootKey: string;
  started: boolean;
};
export type MessageMenuEntry = {
  owner: string;
  rootKey: string;
  anchorTop?: number;
  pullHintVisible?: boolean;
  restoreFocus?: () => void;
};

export function useStackState(shell: ReturnType<typeof useRootTabs>) {
  const {
    workspaceOwner,
    session,
    selectedTab,
    secondFloorOpen,
    workspaceOwnerRef,
  } = shell;

  const [stackState, setStackState] = useState<NavigationState>();
  const focusedRoute = stackState?.routes[stackState.index];
  const routeName = focusedRoute?.name ?? 'Root';
  const isPostComposerOpen = routeName === 'StationPostComposer';
  const attachmentPreviewOpen =
    routeName === 'ChatFilePreview' ||
    routeName === 'ChatImagePreview' ||
    routeName === 'ChatVideoPreview';
  const stationPhotoPreviewOpen = routeName === 'StationPhotoPreview';
  const workspacePhotoOpen =
    stationPhotoPreviewOpen &&
    stackState?.routes[stackState.index - 1]?.name === 'Task';
  const mergedForwardRoute =
    routeName === 'MergedForward'
      ? focusedRoute
      : attachmentPreviewOpen &&
        stackState?.routes[stackState.index - 1]?.name === 'MergedForward'
      ? stackState.routes[stackState.index - 1]
      : undefined;
  const groupAnnouncementRoute =
    routeName === 'GroupAnnouncement' ? focusedRoute : undefined;
  const threadSettingsOpen = routeName === 'ThreadSettings';
  const chatForwardOpen = routeName === 'ChatForward';
  const chatAttachmentReviewOpen = routeName === 'ChatAttachmentReview';
  const chatPhotoAlbumOpen = routeName === 'ChatPhotoAlbum';
  const [presentedChatPageKey, setPresentedChatPageKey] = useState<string>();
  const taskSourceRoute =
    (routeName === 'Task' ||
      isPostComposerOpen ||
      mergedForwardRoute ||
      groupAnnouncementRoute ||
      threadSettingsOpen ||
      chatForwardOpen ||
      chatAttachmentReviewOpen ||
      chatPhotoAlbumOpen ||
      attachmentPreviewOpen ||
      stationPhotoPreviewOpen) &&
    stackState
      ? stackState.routes[
          stackState.index -
            ((attachmentPreviewOpen && mergedForwardRoute) || workspacePhotoOpen
              ? 2
              : 1)
        ]
      : focusedRoute;
  const chatFocused = routeName === 'Chat' || routeName === 'Butler';
  const chatInStack = Boolean(
    stackState?.routes.some(
      route => route.name === 'Chat' || route.name === 'Butler',
    ),
  );
  const allowChatRemoval = useRef(false);
  const [messageMenu, setMessageMenu] = useState<MessageMenuEntry>();
  const messageMenuRef = useRef<MessageMenuEntry>(undefined);
  const dismissingMessageMenu = useRef<{
    entry: MessageMenuEntry;
    action: 'close' | 'scan';
  }>(undefined);
  const [activeThread, setActiveThread] = useState<ChatThread | null>(null);
  const activeThreadCaptureGeneration = useRef(0);
  const [activeThreadOwner, setActiveThreadOwner] = useState<string | null>(
    null,
  );
  const [unreadMentionEntry, setUnreadMentionEntry] = useState<{
    owner: string;
    threadId: string;
  } | null>(null);
  const [workspaceContribution, setWorkspaceContribution] = useState<{
    owner: string;
    threadId: string;
    contribution: WorkspaceContribution;
  } | null>(null);
  const pendingScan = useRef<PendingScan | null>(null);
  type QRCodeEntry = PersonalQRCodeRequest & {
    owner: string;
    sourceKey: string;
  };
  const [qrEntry, setQREntry] = useState<QRCodeEntry>();
  const qrEntryRef = useRef<QRCodeEntry>(undefined);
  const dismissedQR = useRef<QRCodeEntry>(undefined);
  const activeQR =
    qrEntry?.owner === workspaceOwner &&
    qrEntry.aiId === session.user?.aiId &&
    routeName === 'Root' &&
    focusedRoute?.key === qrEntry.sourceKey &&
    selectedTab === 'station'
      ? qrEntry
      : undefined;
  const qrOpen = Boolean(activeQR);
  const activeMessageMenu =
    messageMenu?.owner === workspaceOwner &&
    routeName === 'Root' &&
    focusedRoute?.key === messageMenu.rootKey &&
    selectedTab === 'messages' &&
    !secondFloorOpen
      ? messageMenu
      : undefined;
  const rootFocused = routeName === 'Root' && !qrOpen && !activeMessageMenu;
  useLayoutEffect(() => {
    if (messageMenu && !activeMessageMenu) {
      messageMenuRef.current = undefined;
      dismissingMessageMenu.current = undefined;
      setMessageMenu(undefined);
    }
  }, [activeMessageMenu, messageMenu]);
  useLayoutEffect(() => {
    if (qrEntry && !activeQR) {
      qrEntryRef.current = undefined;
      dismissedQR.current = undefined;
      setQREntry(undefined);
    }
  }, [activeQR, qrEntry]);
  type AttachmentPreviewEntry = ChatAttachmentPreviewRequest & {
    sourceKey: string;
    owner: string;
  };
  const [attachmentPreview, setAttachmentPreview] =
    useState<AttachmentPreviewEntry>();
  const attachmentPreviewRef = useRef<AttachmentPreviewEntry | undefined>(
    undefined,
  );
  const activeAttachmentPreview =
    attachmentPreview?.owner === workspaceOwner ? attachmentPreview : undefined;
  type StationPhotoPreviewEntry = StationPhotoPreviewRequest & {
    owner: string;
    sourceKey: string;
  };
  const [stationPhotoPreview, setStationPhotoPreview] =
    useState<StationPhotoPreviewEntry>();
  const stationPhotoPreviewRef = useRef<StationPhotoPreviewEntry>(undefined);
  const photoFocusOnReturn =
    useRef<
      Pick<StationPhotoPreviewEntry, 'owner' | 'sourceKey' | 'restoreFocus'>
    >(undefined);
  type ChatForwardEntry = ChatForwardSource & {
    sourceKey: string;
    owner: string;
    threadId: string;
  };
  const [forwardRequest, setForwardRequest] = useState<ChatForwardEntry>();
  const forwardRequestRef = useRef<ChatForwardEntry | undefined>(undefined);
  type ChatMediaPageEntry = ChatMediaPage & {
    sourceKey: string;
    owner: string;
    threadId: string;
  };
  const [chatMediaPage, setChatMediaPage] = useState<ChatMediaPageEntry>();
  const chatMediaPageRef = useRef<ChatMediaPageEntry>(undefined);
  const [stationAvatar3d, setStationAvatar3d] = useState<
    (StationAvatar3dRequest & { owner: string }) | null
  >(null);
  const stationAvatar3dRef = useRef(stationAvatar3d);
  const activeStationAvatar3d =
    stationAvatar3d?.owner === workspaceOwner ? stationAvatar3d : null;
  const openStationAvatar3d = useCallback(
    (request: StationAvatar3dRequest) => {
      if (
        workspaceOwnerRef.current !== workspaceOwner ||
        !navigationRef.isReady() ||
        navigationRef.getCurrentRoute()?.name !== 'Root'
      ) {
        return;
      }
      const entry = { ...request, owner: workspaceOwner };
      stationAvatar3dRef.current = entry;
      setStationAvatar3d(entry);
      navigationRef.navigate('StationAvatar3d');
    },
    [workspaceOwner, workspaceOwnerRef],
  );
  const updateStackState = useCallback(
    (state: NavigationState | undefined) => {
      setStackState(state);
      if (
        Platform.OS === 'ios' &&
        pendingScan.current &&
        !pendingScan.current.started &&
        state &&
        !state.routes.some(route => route.name === 'Scan')
      )
        pendingScan.current = null;
      const photo = stationPhotoPreviewRef.current;
      if (
        photo &&
        state &&
        !state.routes.some(route => route.name === 'StationPhotoPreview')
      ) {
        stationPhotoPreviewRef.current = undefined;
        setStationPhotoPreview(undefined);
        photo.onRemoved?.();
        if (
          photo.restoreFocus &&
          photo.owner === workspaceOwnerRef.current &&
          state.routes[state.index]?.key === photo.sourceKey
        ) {
          const { owner, sourceKey, restoreFocus } = photo;
          photoFocusOnReturn.current = { owner, sourceKey, restoreFocus };
        }
      }
      const media = chatMediaPageRef.current;
      if (
        media &&
        state &&
        !state.routes.some(route => route.name === media.name)
      ) {
        chatMediaPageRef.current = undefined;
        setChatMediaPage(undefined);
      }
      if (
        forwardRequestRef.current &&
        state &&
        !state.routes.some(route => route.name === 'ChatForward')
      ) {
        forwardRequestRef.current = undefined;
        setForwardRequest(undefined);
      }
      if (
        attachmentPreviewRef.current &&
        state &&
        !state.routes.some(
          route =>
            route.name === 'ChatFilePreview' ||
            route.name === 'ChatImagePreview' ||
            route.name === 'ChatVideoPreview',
        )
      ) {
        const { imagePreview } = attachmentPreviewRef.current;
        attachmentPreviewRef.current = undefined;
        setAttachmentPreview(undefined);
        imagePreview?.onRemoved();
      }
      const entry = stationAvatar3dRef.current;
      if (
        !entry ||
        !state ||
        state.routes.some(route => route.name === 'StationAvatar3d')
      ) {
        return;
      }
      stationAvatar3dRef.current = null;
      setStationAvatar3d(null);
      if (workspaceOwnerRef.current === entry.owner) entry.onChanged();
    },
    [workspaceOwnerRef],
  );
  const groupJoinRequest = useRef(0);
  const closedGroupJoinRequest = useRef<number | undefined>(undefined);
  const groupJoinParams =
    focusedRoute?.name === 'GroupJoin'
      ? (focusedRoute.params as RootStackParamList['GroupJoin'])
      : undefined;
  const activeGroupJoin =
    groupJoinParams?.ownerId === session.user?.id &&
    groupJoinParams?.requestId !== closedGroupJoinRequest.current
      ? groupJoinParams
      : undefined;
  const openPostComposer = useCallback(
    (draft?: ComicPublishDraft) => {
      const source = navigationRef.getCurrentRoute()?.name;
      if (
        !session.token ||
        !session.user ||
        workspaceOwnerRef.current !== workspaceOwner ||
        (draft ? source !== 'Chat' && source !== 'Butler' : source !== 'Root')
      ) {
        return;
      }
      navigationRef.navigate('StationPostComposer', {
        ownerId: session.user.id,
        ...(draft ? { draft } : {}),
      });
    },
    [session.token, session.user, workspaceOwner, workspaceOwnerRef],
  );
  return {
    setUnreadMentionEntry,
    attachmentPreviewRef,
    setAttachmentPreview,
    forwardRequestRef,
    setForwardRequest,
    chatMediaPageRef,
    setChatMediaPage,
    setWorkspaceContribution,
    setActiveThread,
    setActiveThreadOwner,
    pendingScan,
    messageMenuRef,
    dismissingMessageMenu,
    setMessageMenu,
    qrEntryRef,
    dismissedQR,
    setQREntry,
    photoFocusOnReturn,
    allowChatRemoval,
    rootFocused,
    routeName,
    isPostComposerOpen,
    stackState,
    activeThread,
    activeThreadOwner,
    activeThreadCaptureGeneration,
    workspaceContribution,
    taskSourceRoute,
    chatInStack,
    closedGroupJoinRequest,
    activeGroupJoin,
    groupJoinRequest,
    focusedRoute,
    unreadMentionEntry,
    chatFocused,
    stationPhotoPreviewRef,
    setStationPhotoPreview,
    stationPhotoPreviewOpen,
    qrOpen,
    activeMessageMenu,
    openStationAvatar3d,
    openPostComposer,
    threadSettingsOpen,
    mergedForwardRoute,
    attachmentPreviewOpen,
    workspacePhotoOpen,
    activeStationAvatar3d,
    stationAvatar3dRef,
    chatMediaPage,
    stationPhotoPreview,
    presentedChatPageKey,
    setPresentedChatPageKey,
    activeAttachmentPreview,
    forwardRequest,
    setStackState,
    updateStackState,
    activeQR,
    chatForwardOpen,
    chatAttachmentReviewOpen,
  };
}
