import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { rootTabThemes } from './routes';
import { useMiaoxunSession } from '../../features/session/useMiaoxunSession';
import { UserAvatar } from '../../features/avatar/AvatarBadges';
import { MessageTab } from '../../features/messages/MessagesScreen';
import { resolveMessagePalette } from '../../features/messages/messagePalette';
import { useStationOutfitSave } from '../../features/station/StationOutfitScreen';
import type { StationTab } from '../../features/station/stationTypes';
import { AvatarConfigDTO } from '../../models/api';
import { appErrorText } from '../../shared/i18n';
import { useCallOverlayStore, useSecondFloorStore } from '../appUIStores';
import { useReduceMotion } from '../../shared/useReduceMotion';
import { bottomBarTokens, paletteForScheme } from '../../shared/theme/tokens';
import { RootTab } from '../../shared/ui';

import { useVoiceCalls } from '../../features/voiceCalls/useVoiceCalls';
import { canMinimizeVoiceCall } from '../../features/voiceCalls/voiceCallPresentation';

export function useRootTabs() {
  const session = useMiaoxunSession();
  const reduceMotion = useReduceMotion();
  const voiceCalls = useVoiceCalls({
    token: session.token,
    userId: session.user?.id,
    capability: session.chatVoiceCalls,
    language: session.language,
  });
  const callController = voiceCalls.controller;
  const voiceCallOpen = Boolean(
    voiceCalls.display &&
      !['ended', 'failed'].includes(voiceCalls.display.phase),
  );
  const [
    { callMinimized, callPosition, appCallLayerBlocking },
    { setCallMinimized, setCallPosition, setAppCallLayerBlocking },
  ] = useCallOverlayStore();
  const callDisplay = voiceCalls.display;
  const showCallBar = callMinimized && canMinimizeVoiceCall(callDisplay);
  const callExpanded = Boolean(callDisplay && !callMinimized);
  const restoreCall = () => setCallMinimized(false);
  useEffect(() => {
    if (!callDisplay || ['ended', 'failed'].includes(callDisplay.phase)) {
      setCallPosition(undefined);
    }
  }, [callDisplay, setCallPosition]);
  // V15 keeps Xun's conversation and second-floor states light while Miao and
  // Station retain the dark canvas used by their existing flows.
  const [selectedTab, setSelectedTab] = useState<RootTab>('messages');
  const [
    {
      secondFloorOpen,
      secondFloorBusy,
      secondFloorPreview,
      secondFloorViewport,
      secondFloorTool,
    },
    {
      setSecondFloorOpen,
      setSecondFloorBusy,
      setSecondFloorPreview,
      setSecondFloorViewport,
      setSecondFloorTool,
    },
  ] = useSecondFloorStore();
  const secondFloorProgress = useSharedValue(0);
  const openSecondFloor = useCallback(() => {
    secondFloorProgress.value = 1;
    setSecondFloorOpen(true);
  }, [secondFloorProgress, setSecondFloorOpen]);
  const appearance = session.appearance;
  const conversationPalette = useMemo(
    () => paletteForScheme('xunV3', appearance),
    [appearance],
  );
  const floorPalette = useMemo(
    () => paletteForScheme('floor', appearance),
    [appearance],
  );
  const rootThemeScheme = !session.token
    ? 'auth'
    : selectedTab === 'messages' && secondFloorOpen
    ? 'floor'
    : rootTabThemes[selectedTab];
  const palette =
    rootThemeScheme === 'xunV3'
      ? conversationPalette
      : rootThemeScheme === 'floor'
      ? floorPalette
      : paletteForScheme(rootThemeScheme, appearance);
  const messagePalette = resolveMessagePalette(palette);
  // The app opens on 讯 (messages): the conversations are what the user comes
  // back to, and the prototype's first tab is 妙 only because the sheet lays
  // the states out in that order.
  const closeSecondFloor = useCallback(() => {
    secondFloorProgress.value = 0;
    setSecondFloorOpen(false);
  }, [secondFloorProgress, setSecondFloorOpen]);
  const [selectedStationTab, setSelectedStationTab] =
    useState<StationTab>('posts');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showLaunchAnimation, setShowLaunchAnimation] = useState(true);
  const [launchDismissed, setLaunchDismissed] = useState(false);
  const launchOverlayVisible = !launchDismissed;
  const dismissLaunch = useCallback(() => setLaunchDismissed(true), []);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMessageTab, setSelectedMessageTab] =
    useState<MessageTab>('chat');
  const [stationVisited, setStationVisited] = useState(false);
  // V15 uses one fixed 89pt navigation surface for every root tab. Keeping
  // this as a constant avoids the voice dock and page content jumping when
  // the palette changes between Miao and Xun.
  const navigationHeight = bottomBarTokens.height;
  const workspaceOwner = `${session.user?.id || ''}:${session.token || ''}`;
  const deletionBusy =
    session.accountDeletionStatus === ('processing' as string);
  const workspaceOwnerRef = useRef(workspaceOwner);
  workspaceOwnerRef.current = workspaceOwner;
  useEffect(() => {
    const timer = setTimeout(() => {
      setShowLaunchAnimation(false);
    }, 1800);
    return () => clearTimeout(timer);
  }, []);

  const renderUserAvatar = useCallback(
    ({
      text,
      config,
      small,
      size,
    }: {
      text: string;
      config?: AvatarConfigDTO;
      small?: boolean;
      size?: number;
    }) => (
      <UserAvatar
        text={text}
        config={config}
        palette={palette}
        small={small}
        size={size}
      />
    ),
    [palette],
  );
  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(current => (current === message ? null : current));
    }, 1600);
  }, []);
  const stationOutfitSave = useStationOutfitSave({
    session,
    onSaved: () => setSelectedStationTab('posts'),
    onActionMessage: showToast,
    onActionError: error =>
      showToast(
        appErrorText(session.language, error, '操作失败', 'Action failed'),
      ),
  });

  useEffect(() => {
    const notice = session.realtimeNotificationNotice;
    if (!notice) {
      return;
    }
    showToast(notice.title || notice.body);
  }, [session.realtimeNotificationNotice, showToast]);

  return {
    workspaceOwner,
    session,
    selectedTab,
    secondFloorOpen,
    secondFloorBusy,
    setSecondFloorBusy,
    workspaceOwnerRef,
    setStationVisited,
    setSelectedTab,
    setSelectedMessageTab,
    closeSecondFloor,
    setSearchQuery,
    selectedStationTab,
    selectedMessageTab,
    voiceCallOpen,
    secondFloorTool,
    showToast,
    callMinimized,
    callDisplay,
    setCallMinimized,
    callController,
    callExpanded,
    appCallLayerBlocking,
    setSelectedStationTab,
    launchDismissed,
    launchOverlayVisible,
    rootThemeScheme,
    appearance,
    messagePalette,
    navigationHeight,
    palette,
    showCallBar,
    conversationPalette,
    restoreCall,
    callPosition,
    setCallPosition,
    toastMessage,
    setSecondFloorViewport,
    openSecondFloor,
    secondFloorProgress,
    secondFloorViewport,
    setSecondFloorPreview,
    renderUserAvatar,
    stationVisited,
    secondFloorPreview,
    setSecondFloorTool,
    showLaunchAnimation,
    dismissLaunch,
    searchQuery,
    deletionBusy,
    reduceMotion,
    stationOutfitSave,
    setAppCallLayerBlocking,
  } as const;
}
