import { isV6Scheme, isXunScheme } from './shared/theme/schemes';
import React from 'react';
import { Platform, StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { NavigationContainer } from '@react-navigation/native';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import {
  RouteElementsProvider,
  useRouteElements,
} from './app/ChatRouteContext';
import {
  Stack,
  navigationRef,
  routeThemeScheme,
  type ThemedScreenOptions,
} from './app/navigation/routes';
import { renderMessageRoutes } from './app/navigation/messagesRoutes';
import {
  renderStationPhotoRoute,
  renderStationRoutes,
} from './app/navigation/stationRoutes';
import {
  renderSettingsRoutes,
  renderProfileRoutes,
} from './app/navigation/profileRoutes';
import { PersonalQRCodeOverlay } from './features/qr/QRCodeSheet';
import { MessageActionsOverlay } from './features/messages/MessageActionSheet';
import { androidFullScreenSlideOptions } from './app/TaskScreen';
import { groupMembershipForThread } from './features/session/sessionMappers';
import { StationPhotoPreviewContext } from './features/station/StationPhotoPreview';
import { resolveMessagePalette } from './features/messages/messagePalette';
import { appErrorText, textFor } from './shared/i18n';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
} from './shared/overlay/OverlayHost';
import { styles } from './shared/styles';
import { ThemeProvider } from './shared/theme/ThemeProvider';
import { AIAssistProvider } from './features/assist/AIAssistProvider';

import { VoiceCallLayer } from './features/voiceCalls/VoiceCallSheet';

import { useAppNavigation } from './app/navigation/useAppNavigation';
import { renderTaskScreen } from './app/navigation/renderTaskScreen';
import { renderRootTabs } from './app/navigation/renderRootTabs';
import { renderChatScreen } from './app/navigation/renderChatScreen';
import { useAccountScreens } from './app/navigation/useAccountScreens';

function renderThemedRoute({
  options,
  children,
}: {
  options: NativeStackNavigationOptions;
  children: React.ReactElement;
}) {
  const { themeScheme, themeAppearance } = options as ThemedScreenOptions;
  return (
    <ThemeProvider scheme={themeScheme} appearance={themeAppearance}>
      {children}
    </ThemeProvider>
  );
}

/** Renders the tab-shell element built by RootScreen. */
function RootNavScreen() {
  const { shell } = useRouteElements();
  return <>{shell}</>;
}

function TaskNavScreen({ route }: { route: { key: string } }) {
  const { task, stationPhotoPreview } = useRouteElements();
  return (
    <StationPhotoPreviewContext.Provider
      value={request => stationPhotoPreview.open(request, route.key)}
    >
      {task}
    </StationPhotoPreviewContext.Provider>
  );
}

export function AppNavigator(): React.JSX.Element {
  const appNavigation = useAppNavigation();
  const task = renderTaskScreen(appNavigation);
  const tabs = renderRootTabs(appNavigation, task.requestComposerContent);
  const chat = renderChatScreen(appNavigation);
  const accounts = useAccountScreens(appNavigation);
  const {
    session,
    selectedTab,
    selectedStationTab,
    secondFloorOpen,
    closeSecondFloor,
    secondFloorTool,
    selectedMessageTab,
    rootThemeScheme,
    appearance,
    workspaceOwner,
    reduceMotion,
    callExpanded,
    appCallLayerBlocking,
    workspaceOwnerRef,
    palette,
    stationOutfitSave,
    setSelectedTab,
    setSelectedStationTab,
    showToast,
    conversationPalette,
    launchOverlayVisible,
    setAppCallLayerBlocking,
  } = appNavigation.shell;
  const {
    focusedRoute,
    isPostComposerOpen,
    chatMediaPage,
    stationPhotoPreview,
    allowChatRemoval,
    routeName,
    presentedChatPageKey,
    setPresentedChatPageKey,
    photoFocusOnReturn,
    activeMessageMenu,
    activeAttachmentPreview,
    forwardRequest,
    setStackState,
    updateStackState,
    dismissingMessageMenu,
    activeQR,
    qrEntryRef,
    dismissedQR,
    setQREntry,
    threadSettingsOpen,
    chatForwardOpen,
    chatAttachmentReviewOpen,
  } = appNavigation.stack;
  const { requestComposerOpen, miaoTask, agentWorkspace } =
    appNavigation.drafts;
  const { openedThread, threadSettingsSource, setOverlayBlocking } =
    appNavigation.messages;
  const {
    startPendingScan,
    messageMenuSourceIsCurrent,
    onMessageMenuDismiss,
    handleMessageMenuAction,
    chatGroupJoinApprovalEnabled,
  } = appNavigation.profile;
  const { askButler, currentScene } = appNavigation.workspace;
  const {
    openChatAttachmentPreview,
    openStationPhotoPreview,
    openChatForward,
    openChatMediaPage,
  } = appNavigation.media;
  const {
    chatThemeScheme,
    screenCallOverlay,
    chatPalette,
    isChatRoute,
    setTaskCallHostReady,
    callOverlay,
    toast,
    callPresentation,
  } = appNavigation.presentation;
  const { taskElement } = task;
  const { shellElement } = tabs;
  const { chatElement } = chat;
  const {
    settingsElement,
    deleteAccountElement,
    stationLocationElement,
    stationProfileEditElement,
    stationAvatar3dElement,
    createGroupElement,
    addFriendElement,
    searchElement,
    groupJoinElement,
    publicProfileElement,
  } = accounts;

  const assistRouteKey = `${
    session.user?.id || ''
  }:${selectedTab}:${selectedStationTab}:${
    focusedRoute?.key || 'Root'
  }:${isPostComposerOpen}:${secondFloorOpen}:${requestComposerOpen}:${
    miaoTask?.id || agentWorkspace?.id || ''
  }:${secondFloorTool || ''}:${openedThread?.id || ''}:${selectedMessageTab}:${
    session.token
  }`;

  const rootStatusBarStyle =
    (isV6Scheme(rootThemeScheme) &&
      !(
        rootThemeScheme === 'station' &&
        selectedStationTab === 'home' &&
        appearance === 'light'
      )) ||
    (rootThemeScheme === 'auth' && appearance === 'dark')
      ? 'light'
      : 'dark';
  const chatStatusBarStyle = isXunScheme(chatThemeScheme) ? 'dark' : 'light';
  const activeChatMediaPage =
    chatMediaPage?.owner === workspaceOwner &&
    chatMediaPage.threadId === openedThread?.id
      ? chatMediaPage
      : undefined;
  const activeStationPhotoPreview =
    stationPhotoPreview?.owner === workspaceOwner &&
    ('workspaceId' in stationPhotoPreview.origin
      ? stationPhotoPreview.origin.workspaceId === agentWorkspace?.id
      : stationPhotoPreview.origin.threadId === openedThread?.id)
      ? stationPhotoPreview
      : undefined;
  const chatMediaRouteOptions = {
    reduceMotion,
    callOwnsBack: callExpanded || appCallLayerBlocking,
    allowRemoval: () => allowChatRemoval.current,
  };
  const fadeAnimation = reduceMotion ? 'none' : 'fade';
  const chatRouteOptions: NativeStackNavigationOptions = {
    ...(Platform.OS === 'ios'
      ? { presentation: 'transparentModal', animation: 'none' }
      : {}),
    gestureEnabled: false,
    statusBarStyle: chatStatusBarStyle,
    animationTypeForReplace: routeName === 'Task' ? 'pop' : 'push',
  };
  const chatPageOptions = (
    routeKey: string,
    statusBarStyle: 'light' | 'dark',
  ): NativeStackNavigationOptions => ({
    presentation: Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
    // The former iOS Modal opened before its motion preference resolved.
    animation:
      Platform.OS === 'ios' && presentedChatPageKey !== routeKey
        ? 'none'
        : fadeAnimation,
    gestureEnabled: false,
    statusBarStyle,
  });
  const chatPageListeners = {
    transitionEnd: ({
      data,
      target,
    }: {
      data: { closing: boolean };
      target?: string;
    }) => {
      if (Platform.OS === 'ios' && !data.closing)
        setPresentedChatPageKey(target);
    },
  };
  const restorePhotoSourceFocus = ({
    data,
    target,
  }: {
    data: { closing: boolean };
    target?: string;
  }) => {
    const photo = photoFocusOnReturn.current;
    if (data.closing || !photo || photo.sourceKey !== target) return;
    photoFocusOnReturn.current = undefined;
    if (
      photo.owner === workspaceOwnerRef.current &&
      navigationRef.getCurrentRoute()?.key === target &&
      !callExpanded &&
      !appCallLayerBlocking
    )
      photo.restoreFocus?.();
  };

  return (
    <AIAssistProvider
      onAskButler={askButler}
      scene={currentScene}
      routeKey={
        activeMessageMenu ? `${assistRouteKey}:message-actions` : assistRouteKey
      }
    >
      <RouteElementsProvider
        shell={shellElement}
        chat={chatElement}
        settings={settingsElement}
        deleteAccount={deleteAccountElement}
        stationLocation={stationLocationElement}
        stationProfileEdit={stationProfileEditElement}
        stationAvatar3d={stationAvatar3dElement}
        stationOutfit={{
          ownerId: session.user?.id,
          owner: session.token ? workspaceOwner : '',
          palette,
          language: session.language,
          isSaving: stationOutfitSave.isSaving,
          onSave: stationOutfitSave.save,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          voiceCallOverlay: screenCallOverlay,
        }}
        stationPostComposer={{
          session,
          palette,
          language: session.language,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          voiceCallOverlay: screenCallOverlay,
          onPublished: () => {
            closeSecondFloor();
            setSelectedTab('station');
            setSelectedStationTab('posts');
            showToast(
              textFor(session.language, '动态已发布', 'Post published'),
            );
          },
          onActionError: error =>
            showToast(
              appErrorText(
                session.language,
                error,
                '发布失败，请稍后重试',
                'Could not publish. Try again.',
              ),
            ),
        }}
        stationContent={{
          session,
          palette,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          voiceCallOverlay: screenCallOverlay,
          onSaved: () => setSelectedStationTab('posts'),
          onActionMessage: showToast,
          onActionError: error =>
            showToast(
              appErrorText(
                session.language,
                error,
                '操作失败',
                'Action failed',
              ),
            ),
        }}
        createGroup={createGroupElement}
        addFriend={addFriendElement}
        search={searchElement}
        groupJoin={groupJoinElement}
        publicProfile={publicProfileElement}
        task={taskElement}
        mergedForward={{
          ownerId: session.user?.id,
          token: session.token,
          threadId: openedThread?.id,
          language: session.language,
          reduceMotion,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        groupAnnouncement={{
          token: session.token,
          screenFor: ({ ownerId, threadId, groupId }, source, scope) => {
            if (
              !session.token ||
              ownerId !== session.user?.id ||
              !session.chatGroupAnnouncementReadEnabled
            )
              return null;
            const thread = session.threads.find(item => item.id === threadId);
            if (
              thread?.groupId !== groupId ||
              (source === 'Root'
                ? thread.groupMembershipStatus !== 'active' || thread.hidden
                : source !== 'Chat' ||
                  openedThread?.id !== threadId ||
                  groupMembershipForThread(thread) !== 'active')
            )
              return null;
            return {
              scope,
              groupId,
              palette:
                source === 'Root'
                  ? conversationPalette
                  : resolveMessagePalette(chatPalette),
              language: session.language,
              minimumVersion: thread.groupAnnouncementVersion,
              syncVersion: session.groupAnnouncementSyncVersion,
              voiceCallOverlay: screenCallOverlay,
              reduceMotion,
              callOwnsBack: callExpanded || appCallLayerBlocking,
              allowRemoval: () => allowChatRemoval.current,
              onChanged: state => {
                if (workspaceOwnerRef.current !== workspaceOwner) return;
                session.applyGroupAnnouncementState(
                  groupId,
                  state.version,
                  state.needsConfirmation,
                );
              },
            };
          },
        }}
        threadSettings={{
          source: threadSettingsSource,
          ownerId: session.user?.id,
          reduceMotion,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        chatAttachmentPreview={{
          request: activeAttachmentPreview
            ? {
                ...activeAttachmentPreview,
                language: session.language,
                palette: resolveMessagePalette(chatPalette),
                reduceMotion,
              }
            : undefined,
          open: openChatAttachmentPreview,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        stationPhotoPreview={{
          request: activeStationPhotoPreview,
          open: openStationPhotoPreview,
          ...chatMediaRouteOptions,
        }}
        chatForward={{
          request:
            forwardRequest?.owner === workspaceOwner &&
            forwardRequest?.threadId === openedThread?.id
              ? forwardRequest
              : undefined,
          open: openChatForward,
          reduceMotion,
          callOwnsBack: callExpanded || appCallLayerBlocking,
          allowRemoval: () => allowChatRemoval.current,
        }}
        chatAttachmentReview={{
          request:
            activeChatMediaPage?.name === 'ChatAttachmentReview'
              ? {
                  ...activeChatMediaPage.source,
                  sourceKey: activeChatMediaPage.sourceKey,
                  threadId: activeChatMediaPage.threadId,
                }
              : undefined,
          open: (source, sourceKey) =>
            openChatMediaPage(
              { name: 'ChatAttachmentReview', source },
              sourceKey,
            ),
          ...chatMediaRouteOptions,
        }}
        chatPhotoAlbum={{
          request:
            activeChatMediaPage?.name === 'ChatPhotoAlbum'
              ? {
                  ...activeChatMediaPage.source,
                  sourceKey: activeChatMediaPage.sourceKey,
                  threadId: activeChatMediaPage.threadId,
                }
              : undefined,
          open: (source, sourceKey) =>
            openChatMediaPage({ name: 'ChatPhotoAlbum', source }, sourceKey),
          ...chatMediaRouteOptions,
        }}
        callOverlay={screenCallOverlay}
      >
        <GestureHandlerRootView style={styles.safeArea}>
          <KeyboardProvider>
            {Platform.OS === 'android' ? (
              <StatusBar
                barStyle={
                  (isChatRoute ? chatStatusBarStyle : rootStatusBarStyle) ===
                  'light'
                    ? 'light-content'
                    : 'dark-content'
                }
              />
            ) : null}
            <OverlayProvider
              scope={assistRouteKey}
              suspendSheets={launchOverlayVisible || callExpanded}
            >
              <OverlayContent accessibilityHidden={callExpanded}>
                <NavigationContainer
                  ref={navigationRef}
                  onReady={() => setStackState(navigationRef.getRootState())}
                  onStateChange={updateStackState}
                >
                  <Stack.Navigator
                    screenOptions={({
                      route,
                      navigation,
                    }): ThemedScreenOptions => {
                      const routes = navigation.getState().routes;
                      const index = routes.findIndex(
                        item => item.key === route.key,
                      );
                      return {
                        headerShown: false,
                        animation: 'slide_from_right',
                        statusBarStyle: rootStatusBarStyle,
                        themeAppearance: appearance,
                        themeScheme: routeThemeScheme(
                          route.name,
                          routes[index - 1]?.name,
                          rootThemeScheme,
                          chatThemeScheme,
                        ),
                      };
                    }}
                    screenLayout={renderThemedRoute}
                  >
                    <Stack.Screen
                      name="Root"
                      component={RootNavScreen}
                      options={{ freezeOnBlur: false }}
                    />
                    {renderMessageRoutes({
                      chatRouteOptions,
                      chatPageOptions,
                      chatPageListeners,
                      restorePhotoSourceFocus,
                      chatStatusBarStyle,
                      statusBarStyle: isChatRoute
                        ? chatStatusBarStyle
                        : rootStatusBarStyle,
                      fadeAnimation,
                    })}
                    {renderStationPhotoRoute({
                      chatPageOptions,
                      chatPageListeners,
                    })}
                    {renderSettingsRoutes()}
                    {renderStationRoutes({
                      reduceMotion,
                      fadeAnimation,
                      statusBarStyle: isChatRoute
                        ? chatStatusBarStyle
                        : rootStatusBarStyle,
                    })}
                    {renderProfileRoutes({
                      fadeAnimation,
                      statusBarStyle: isChatRoute
                        ? chatStatusBarStyle
                        : rootStatusBarStyle,
                      startPendingScan,
                    })}
                    <Stack.Screen
                      name="Task"
                      component={TaskNavScreen}
                      options={{
                        ...(Platform.OS === 'android'
                          ? androidFullScreenSlideOptions(reduceMotion)
                          : {
                              presentation: 'fullScreenModal' as const,
                              animation: 'default' as const,
                              gestureEnabled: false,
                            }),
                        statusBarStyle: isChatRoute
                          ? chatStatusBarStyle
                          : rootStatusBarStyle,
                      }}
                      listeners={{
                        transitionEnd: event => {
                          restorePhotoSourceFocus(event);
                          if (!event.data.closing) setTaskCallHostReady(true);
                        },
                      }}
                    />
                  </Stack.Navigator>
                </NavigationContainer>
              </OverlayContent>
              {activeMessageMenu ? (
                <ThemeProvider scheme="xunV3" appearance={appearance}>
                  <MessageActionsOverlay
                    palette={palette}
                    language={session.language}
                    anchorTop={activeMessageMenu.anchorTop}
                    pullHintVisible={activeMessageMenu.pullHintVisible}
                    reduceMotion={reduceMotion}
                    callOverlay={callOverlay}
                    animateExit={() =>
                      dismissingMessageMenu.current?.entry ===
                        activeMessageMenu &&
                      messageMenuSourceIsCurrent(activeMessageMenu)
                    }
                    onDismiss={() => onMessageMenuDismiss(activeMessageMenu)}
                    onBack={() =>
                      handleMessageMenuAction(activeMessageMenu, 'close')
                    }
                    onStartChat={() =>
                      handleMessageMenuAction(activeMessageMenu, 'search')
                    }
                    onCreateGroup={() =>
                      handleMessageMenuAction(activeMessageMenu, 'create-group')
                    }
                    onScanQRCode={() =>
                      handleMessageMenuAction(activeMessageMenu, 'scan')
                    }
                    groupJoinAvailable={chatGroupJoinApprovalEnabled}
                    onAddFriend={() =>
                      handleMessageMenuAction(activeMessageMenu, 'add-friend')
                    }
                  />
                </ThemeProvider>
              ) : null}
              {activeQR ? (
                <ThemeProvider scheme="station" appearance={appearance}>
                  <PersonalQRCodeOverlay
                    aiId={activeQR.aiId}
                    payload={activeQR.payload}
                    palette={palette}
                    language={session.language}
                    callOverlay={callOverlay}
                    onBack={() => {
                      if (
                        qrEntryRef.current !== activeQR ||
                        callExpanded ||
                        appCallLayerBlocking
                      )
                        return;
                      dismissedQR.current = activeQR;
                      qrEntryRef.current = undefined;
                      setQREntry(undefined);
                    }}
                    animateExit={() =>
                      dismissedQR.current === activeQR &&
                      workspaceOwnerRef.current === activeQR.owner
                    }
                    onDismiss={() => {
                      if (dismissedQR.current !== activeQR) return;
                      dismissedQR.current = undefined;
                      if (
                        workspaceOwnerRef.current === activeQR.owner &&
                        navigationRef.getCurrentRoute()?.key ===
                          activeQR.sourceKey
                      )
                        activeQR.restoreFocus?.();
                    }}
                  />
                </ThemeProvider>
              ) : null}
              <OverlayHost
                onBlockingChange={setOverlayBlocking}
                handleAndroidBack={!appCallLayerBlocking}
              >
                {toast}
              </OverlayHost>
            </OverlayProvider>
            <VoiceCallLayer
              scope={workspaceOwner}
              onBlockingChange={setAppCallLayerBlocking}
              restoreKeyboardScope={
                Platform.OS === 'android' ||
                routeName === 'Task' ||
                threadSettingsOpen ||
                chatForwardOpen ||
                chatAttachmentReviewOpen ||
                routeName === 'StationContent' ||
                routeName === 'StationOutfit' ||
                isPostComposerOpen
                  ? assistRouteKey
                  : undefined
              }
            >
              {callPresentation}
            </VoiceCallLayer>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </RouteElementsProvider>
    </AIAssistProvider>
  );
}
