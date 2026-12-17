import type { NavigatorState } from './useNavigationState';
import { isV6Scheme } from '../../shared/theme/schemes';
import React, { useEffect, useState } from 'react';
import { navigationRef, goBackFrom } from './routes';
import { Toast } from '../../shared/overlay/OverlayHost';
import { ThemeProvider } from '../../shared/theme/ThemeProvider';
import { paletteForScheme, semanticColors } from '../../shared/theme/tokens';
import { workspacePalette } from '../../shared/workspacePalette';

import { VoiceCallSheet } from '../../features/voiceCalls/VoiceCallSheet';
import { VoiceCallBar } from '../../features/voiceCalls/VoiceCallBar';

import type { useMessageNavigation } from './useMessageNavigation';

export function useRoutePresentation(
  navigatorState: NavigatorState,
  messages: ReturnType<typeof useMessageNavigation>,
) {
  const {
    rootThemeScheme,
    appearance,
    messagePalette,
    session,
    navigationHeight,
    selectedTab,
    selectedStationTab,
    palette,
    secondFloorOpen,
    showCallBar,
    launchOverlayVisible,
    callDisplay,
    conversationPalette,
    restoreCall,
    callPosition,
    setCallPosition,
    toastMessage,
    callController,
    showToast,
    callExpanded,
    setCallMinimized,
  } = navigatorState.shell;
  const {
    chatInStack,
    stackState,
    routeName,
    stationPhotoPreviewOpen,
    rootFocused,
    chatFocused,
    qrOpen,
    activeMessageMenu,
    workspacePhotoOpen,
  } = navigatorState.stack;
  const {
    miaoKeyboardComposer,
    requestComposerOpen,
    miaoTask,
    agentWorkspace,
  } = navigatorState.drafts;
  const { openedThread } = messages;

  const isChatRoute = Boolean(openedThread) && chatInStack;
  const chatThemeScheme =
    isChatRoute || (rootThemeScheme === 'auth' && appearance === 'light')
      ? 'xun'
      : rootThemeScheme;
  const chatPalette = isChatRoute
    ? paletteForScheme('xun', appearance)
    : messagePalette;
  const isRootTabRoute = Boolean(session.token);
  const voiceDockBottomOffset = navigationHeight + 102;
  const topSafeAreaColor =
    rootThemeScheme === 'miao' ||
    (rootThemeScheme === 'station' && selectedStationTab === 'home')
      ? semanticColors[appearance].surface
      : isRootTabRoute && (selectedTab !== 'station' || secondFloorOpen)
      ? workspacePalette(palette).background
      : palette.background;
  const bottomSafeAreaColor =
    session.token && secondFloorOpen
      ? workspacePalette(palette).background
      : isV6Scheme(rootThemeScheme)
      ? semanticColors[appearance].raisedSurface
      : palette.surface;
  const callBar =
    showCallBar && !launchOverlayVisible ? (
      <VoiceCallBar
        display={callDisplay}
        language={session.language}
        palette={conversationPalette}
        onRestore={restoreCall}
        position={callPosition}
        onPositionChange={setCallPosition}
      />
    ) : null;
  const taskOpen = Boolean(
    session.token &&
      !miaoKeyboardComposer &&
      (requestComposerOpen || miaoTask || agentWorkspace),
  );
  const [taskCallHostReady, setTaskCallHostReady] = useState(false);
  const taskRouteInStack = stackState?.routes.some(
    route => route.name === 'Task',
  );
  useEffect(() => {
    if (!taskOpen) setTaskCallHostReady(false);
  }, [taskOpen]);
  useEffect(() => {
    if (!stackState) return;
    if (taskOpen && !taskRouteInStack) navigationRef.navigate('Task');
    else if (!taskOpen && routeName === 'Task') goBackFrom('Task');
  }, [routeName, stackState, taskOpen, taskRouteInStack]);
  const toast =
    toastMessage && !launchOverlayVisible ? (
      <Toast message={toastMessage} palette={palette} />
    ) : null;
  const endCall = async () => {
    const notice = await callController?.end();
    if (notice) showToast(notice);
  };
  const callPresentation = (
    <ThemeProvider scheme="xunV3" appearance={appearance}>
      <VoiceCallSheet
        display={callExpanded && !launchOverlayVisible ? callDisplay : null}
        onMinimize={() => setCallMinimized(true)}
        palette={conversationPalette}
        language={session.language}
        onAccept={() => callController?.accept()}
        onDecline={endCall}
        onEnd={endCall}
        onToggleMute={() => callController?.mute()}
        onDismiss={() => callController?.dismiss()}
      />
    </ThemeProvider>
  );
  const callOverlay = callBar ? (
    <ThemeProvider scheme="xunV3" appearance={appearance}>
      {React.cloneElement(callBar, {
        topInset:
          stationPhotoPreviewOpen ||
          (!taskOpen &&
            (rootFocused ||
              chatFocused ||
              qrOpen ||
              Boolean(activeMessageMenu) ||
              routeName === 'Scan')),
      })}
    </ThemeProvider>
  ) : null;

  const screenCallOverlay =
    (!taskOpen || workspacePhotoOpen) && !rootFocused ? callOverlay : null;
  return {
    taskOpen,
    taskCallHostReady,
    callOverlay,
    topSafeAreaColor,
    bottomSafeAreaColor,
    isChatRoute,
    voiceDockBottomOffset,
    chatPalette,
    screenCallOverlay,
    chatThemeScheme,
    setTaskCallHostReady,
    toast,
    callPresentation,
  } as const;
}
