import { useEffect, useRef } from 'react';
import { navigationRef } from './routes';

import type { useRootTabs } from './useRootTabs';
import type { useStackState } from './useStackState';
import type { useTaskState } from './useTaskState';

export function useNavigationLifecycle(
  shell: ReturnType<typeof useRootTabs>,
  stack: ReturnType<typeof useStackState>,
  drafts: ReturnType<typeof useTaskState>,
) {
  const {
    workspaceOwner,
    selectedTab,
    setStationVisited,
    setSelectedTab,
    setSelectedStationTab,
    setSelectedMessageTab,
    closeSecondFloor,
    setSearchQuery,
    selectedStationTab,
    session,
    secondFloorOpen,
    selectedMessageTab,
  } = shell;
  const {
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
  } = stack;
  const {
    setRequestComposer,
    setMiaoVoiceRequest,
    clearDrafts,
    setSelectedMiaoTask,
    setSelectedWorkspace,
    setMiaoVoiceExpanded,
    setMiaoWaterfall,
    requestComposerOpen,
    selectedMiaoTask,
    selectedWorkspace,
    sessionToken,
    agentWorkspace,
    miaoTask,
  } = drafts;

  useEffect(() => {
    setUnreadMentionEntry(null);
    attachmentPreviewRef.current = undefined;
    setAttachmentPreview(undefined);
    forwardRequestRef.current = undefined;
    setForwardRequest(undefined);
    chatMediaPageRef.current = undefined;
    setChatMediaPage(undefined);
    setRequestComposer(null);
    setMiaoVoiceRequest(null);
    clearDrafts();
    setSelectedMiaoTask(null);
    setSelectedWorkspace(null);
    setWorkspaceContribution(null);
    setMiaoVoiceExpanded(false);
    setMiaoWaterfall(false);
  }, [
    attachmentPreviewRef,
    chatMediaPageRef,
    clearDrafts,
    forwardRequestRef,
    setAttachmentPreview,
    setChatMediaPage,
    setForwardRequest,
    setMiaoVoiceExpanded,
    setMiaoVoiceRequest,
    setMiaoWaterfall,
    setRequestComposer,
    setSelectedMiaoTask,
    setSelectedWorkspace,
    setUnreadMentionEntry,
    setWorkspaceContribution,
    workspaceOwner,
  ]);
  useEffect(() => {
    if (selectedTab === 'station') setStationVisited(true);
  }, [selectedTab, setStationVisited]);
  useEffect(() => {
    setStationVisited(false);
    // Signing in or switching accounts lands on 讯, the same page a cold start
    // opens on — not back on 妙.
    setSelectedTab('messages');
    setSelectedStationTab('home');
    setSelectedMessageTab('chat');
    closeSecondFloor();
    setActiveThread(null);
    setActiveThreadOwner(null);
    setWorkspaceContribution(null);
    pendingScan.current = null;
    messageMenuRef.current = undefined;
    dismissingMessageMenu.current = undefined;
    setMessageMenu(undefined);
    qrEntryRef.current = undefined;
    dismissedQR.current = undefined;
    setQREntry(undefined);
    photoFocusOnReturn.current = undefined;
    setSearchQuery('');
    if (navigationRef.isReady() && navigationRef.canGoBack()) {
      allowChatRemoval.current = true;
      try {
        navigationRef.resetRoot({ routes: [{ name: 'Root' }] });
      } finally {
        allowChatRemoval.current = false;
      }
    }
  }, [
    allowChatRemoval,
    closeSecondFloor,
    dismissedQR,
    dismissingMessageMenu,
    messageMenuRef,
    pendingScan,
    photoFocusOnReturn,
    qrEntryRef,
    setActiveThread,
    setActiveThreadOwner,
    setMessageMenu,
    setQREntry,
    setSearchQuery,
    setSelectedMessageTab,
    setSelectedTab,
    setSelectedStationTab,
    setStationVisited,
    setWorkspaceContribution,
    workspaceOwner,
  ]);

  // The retained station screen deliberately stays mounted so the profile
  // collapse and post timeline do not jump when switching root tabs. Its
  // server snapshot therefore needs an explicit refresh whenever the user
  // enters the station again, returns from a modal/workspace, or changes the
  // station sub-tab. Without this, Agent ownership changes made elsewhere can
  // leave the 「我的 Agent」 panel showing the first bootstrap forever.
  const stationVisible =
    selectedTab === 'station' &&
    !secondFloorOpen &&
    (rootFocused ||
      routeName === 'StationAvatar3d' ||
      routeName === 'StationContent' ||
      routeName === 'StationOutfit') &&
    !isPostComposerOpen &&
    !requestComposerOpen &&
    !selectedMiaoTask &&
    !selectedWorkspace;
  const previousStationVisible = useRef(false);
  const previousStationTab = useRef(selectedStationTab);
  const { refreshBootstrap } = session;
  useEffect(() => {
    const enteredStation = stationVisible && !previousStationVisible.current;
    const changedStationTab =
      stationVisible && previousStationTab.current !== selectedStationTab;
    previousStationVisible.current = stationVisible;
    previousStationTab.current = selectedStationTab;
    if (
      !(enteredStation || changedStationTab) ||
      !sessionToken ||
      typeof refreshBootstrap !== 'function'
    ) {
      return;
    }
    refreshBootstrap(sessionToken, false).catch(() => undefined);
  }, [
    refreshBootstrap,
    selectedStationTab,
    selectedTab,
    sessionToken,
    stationVisible,
  ]);

  // A long-press menu belongs to the page that opened it. Route changes can
  // unmount or retain the dock in different ways, so clear the parent-owned
  // visibility flag as well as the child gesture state when leaving a route.
  // This prevents returning from Butler, a task, or another modal with the
  // previous menu still hiding the navigation bar.
  useEffect(() => {
    setMiaoVoiceExpanded(false);
  }, [
    agentWorkspace?.id,
    isPostComposerOpen,
    routeName,
    requestComposerOpen,
    secondFloorOpen,
    miaoTask?.id,
    selectedMessageTab,
    selectedStationTab,
    selectedTab,
    setMiaoVoiceExpanded,
  ]);

  return { stationVisible };
}
