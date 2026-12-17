import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { navigationRef } from './routes';
import { renderStationTab } from './renderStationTab';
import { LaunchAnimation } from '../LaunchAnimation';
import { RestoreErrorScreen } from '../RestoreErrorScreen';
import { AuthScreen } from '../../features/auth/AuthScreen';
import { MessagesScreen } from '../../features/messages/MessagesScreen';
import { appErrorText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { ThemeProvider } from '../../shared/theme/ThemeProvider';
import { BottomBar } from '../../shared/ui';
import { MiaoTaskFeed } from '../../features/miao/MiaoTaskFeed';
import { VoiceShortcutDock } from '../../features/agents/VoiceShortcutDock';
import { SecondFloorScreen } from '../../features/second-floor/SecondFloorScreen';
import { SecondFloorEntranceLayer } from '../../features/second-floor/SecondFloorEntranceLayer';
import { workspacePalette } from '../../shared/workspacePalette';

import type { AppNavigation } from './useAppNavigation';

export function renderRootTabs(
  navigation: AppNavigation,
  requestComposerContent: React.ReactNode,
) {
  const {
    palette,
    launchOverlayVisible,
    session,
    showToast,
    setSecondFloorViewport,
    selectedTab,
    workspaceOwner,
    secondFloorOpen,
    secondFloorTool,
    secondFloorBusy,
    setSecondFloorBusy,
    appearance,
    workspaceOwnerRef,
    openSecondFloor,
    secondFloorProgress,
    secondFloorViewport,
    setSecondFloorPreview,
    conversationPalette,
    selectedMessageTab,
    renderUserAvatar,
    setSelectedMessageTab,
    rootThemeScheme,
    closeSecondFloor,
    setSelectedTab,
    voiceCallOpen,
    secondFloorPreview,
    setSecondFloorTool,
    showLaunchAnimation,
    dismissLaunch,
  } = navigation.shell;
  const {
    rootFocused,
    isPostComposerOpen,
    activeMessageMenu,
    openPostComposer,
  } = navigation.stack;
  const {
    miaoKeyboardComposer,
    requestComposerOpen,
    miaoTask,
    agentWorkspace,
    miaoVoiceExpanded,
    miaoWaterfall,
    setSelectedWorkspace,
    setSelectedMiaoTask,
    setMiaoVoiceExpanded,
    setMiaoWaterfall,
    selectedRequest,
    setRequestContext,
    setRequestComposer,
    setMiaoVoiceRequest,
    setAccessDrafts,
  } = navigation.drafts;
  const { openThread, openUnreadMention, manageConversation } =
    navigation.messages;
  const {
    conversationNotices,
    groupJoinTasks,
    openMessageMenu,
    openMessageSearch,
    profileFlows,
    openFriendThread,
  } = navigation.profile;
  const {
    openObjectRequest,
    openAgentWorkspaceParticipant,
    openTask,
    openAgentThread,
    composeWithButler,
    openTaskInbox,
    miaoVoiceActive,
    currentScene,
    activeMiaoVoiceRequest,
    submitMiaoVoice,
  } = navigation.workspace;
  const { openGroupAnnouncement } = navigation.media;
  const {
    topSafeAreaColor,
    bottomSafeAreaColor,
    isChatRoute,
    voiceDockBottomOffset,
    taskOpen,
    callOverlay,
  } = navigation.presentation;

  const floating = secondFloorOpen;
  const shellElement = (
    <SafeAreaProvider>
      <View
        testID="app-background-root"
        style={[styles.safeArea, { backgroundColor: palette.background }]}
      >
        <SafeAreaView
          edges={['top']}
          testID="app-top-safe-area"
          accessibilityElementsHidden={launchOverlayVisible}
          importantForAccessibility={
            launchOverlayVisible ? 'no-hide-descendants' : 'auto'
          }
          style={[styles.safeArea, { backgroundColor: topSafeAreaColor }]}
        >
          <SafeAreaView
            edges={session.token ? [] : ['bottom']}
            testID="app-bottom-safe-area"
            style={[styles.safeArea, { backgroundColor: bottomSafeAreaColor }]}
          >
            {session.isRestoring ? null : session.restoreStatus ===
              'networkError' ? (
              <RestoreErrorScreen
                palette={palette}
                language={session.language}
                message={session.errorMessage}
                isBusy={session.isBusy}
                onRetry={() => {
                  session.retryRestoreSession().catch(error => {
                    showToast(
                      appErrorText(
                        session.language,
                        error,
                        '同步失败',
                        'Sync failed',
                      ),
                    );
                  });
                }}
                onSignOut={() => {
                  session.signOut().catch(error => {
                    showToast(
                      appErrorText(
                        session.language,
                        error,
                        '退出登录失败',
                        'Logout failed',
                      ),
                    );
                  });
                }}
              />
            ) : session.token ? (
              <>
                <View
                  testID="app-shell"
                  onLayout={event => {
                    const { width, height } = event.nativeEvent.layout;
                    setSecondFloorViewport(previous =>
                      previous.width === width && previous.height === height
                        ? previous
                        : { width, height },
                    );
                  }}
                  style={[
                    styles.shell,
                    {
                      backgroundColor:
                        rootThemeScheme === 'miao'
                          ? topSafeAreaColor
                          : workspacePalette(palette).background,
                    },
                  ]}
                  pointerEvents={
                    isChatRoute || miaoKeyboardComposer ? 'none' : 'auto'
                  }
                  accessibilityElementsHidden={
                    isChatRoute || miaoKeyboardComposer
                  }
                  importantForAccessibility={
                    isChatRoute || miaoKeyboardComposer
                      ? 'no-hide-descendants'
                      : 'auto'
                  }
                >
                  {selectedTab === 'agents' ? (
                    <MiaoTaskFeed
                      key={workspaceOwner}
                      token={session.token}
                      active={
                        !isChatRoute &&
                        rootFocused &&
                        !requestComposerOpen &&
                        !miaoTask &&
                        !agentWorkspace &&
                        !isPostComposerOpen
                      }
                      palette={palette}
                      voiceMenuExpanded={miaoVoiceExpanded}
                      language={session.language}
                      agents={session.agents}
                      waterfall={miaoWaterfall}
                      onKeyboard={object =>
                        openObjectRequest(object, 'miaoCard')
                      }
                      onOpenWorkspace={workspace =>
                        setSelectedWorkspace({
                          owner: workspaceOwner,
                          workspace,
                        })
                      }
                      onOpenTask={task =>
                        setSelectedMiaoTask({ owner: workspaceOwner, task })
                      }
                      onOpenAgentParticipant={openAgentWorkspaceParticipant}
                      uiPreferences={session.uiPreferences}
                    />
                  ) : null}
                  {selectedTab === 'messages' ? (
                    <View
                      key={workspaceOwner}
                      testID="messages-underlay"
                      style={appStyles.retained}
                      pointerEvents={secondFloorOpen ? 'none' : 'auto'}
                      accessibilityElementsHidden={secondFloorOpen}
                      importantForAccessibility={
                        secondFloorOpen ? 'no-hide-descendants' : 'auto'
                      }
                    >
                      <ThemeProvider scheme="xunV3" appearance={appearance}>
                        <MessagesScreen
                          token={session.token}
                          chatSyncFailed={session.chatSyncFailed}
                          onRetryChatSync={session.incrementalSync}
                          active={
                            !secondFloorOpen &&
                            !isChatRoute &&
                            rootFocused &&
                            !isPostComposerOpen &&
                            !requestComposerOpen &&
                            !miaoTask &&
                            !agentWorkspace
                          }
                          onOpenTask={openTask}
                          onOpenWorkspace={workspace => {
                            if (workspaceOwnerRef.current !== workspaceOwner)
                              return;
                            setSelectedWorkspace({
                              owner: workspaceOwner,
                              workspace,
                            });
                          }}
                          onOpenAgentParticipant={openAgentWorkspaceParticipant}
                          onOpenSecondFloor={() => openSecondFloor()}
                          secondFloorProgress={secondFloorProgress}
                          secondFloorViewport={secondFloorViewport}
                          onSecondFloorPreviewChange={setSecondFloorPreview}
                          uiPreferences={session.uiPreferences}
                          messageActionsOpen={
                            Boolean(activeMessageMenu) || miaoVoiceExpanded
                          }
                          palette={conversationPalette}
                          language={session.language}
                          threadList={session.threadList}
                          agents={session.agents}
                          notices={conversationNotices}
                          groupJoinTasks={groupJoinTasks}
                          unreadNoticeCount={session.unreadNoticeCount}
                          selectedMessageTab={selectedMessageTab}
                          renderUserAvatar={renderUserAvatar}
                          onOpenThread={openThread}
                          onOpenGroupAnnouncement={
                            session.chatGroupAnnouncementReadEnabled
                              ? openGroupAnnouncement
                              : undefined
                          }
                          onOpenUnreadMention={
                            session.chatGroupUnreadMentionNavigationEnabled &&
                            session.chatHistoryPaginationEnabled
                              ? openUnreadMention
                              : undefined
                          }
                          onManageConversation={
                            session.chatConversationManagementEnabled
                              ? manageConversation
                              : undefined
                          }
                          onOpenMessageActions={openMessageMenu}
                          onOpenSearch={openMessageSearch}
                          onSelectMessageTab={setSelectedMessageTab}
                          onMarkNotificationRead={session.markNotificationRead}
                          onAcceptFriendRequest={async requestId => {
                            try {
                              await session.acceptFriendRequest(requestId);
                              await session.refreshBootstrap(undefined, false);
                              showToast(
                                textFor(
                                  session.language,
                                  '已通过好友申请',
                                  'Friend request accepted',
                                ),
                              );
                            } catch (error) {
                              showToast(
                                appErrorText(
                                  session.language,
                                  error,
                                  '操作失败',
                                  'Action failed',
                                ),
                              );
                            }
                          }}
                          onRejectFriendRequest={async requestId => {
                            try {
                              await session.rejectFriendRequest(requestId);
                              await session.refreshNotifications();
                              showToast(
                                textFor(
                                  session.language,
                                  '已拒绝好友申请',
                                  'Friend request rejected',
                                ),
                              );
                            } catch (error) {
                              showToast(
                                appErrorText(
                                  session.language,
                                  error,
                                  '操作失败',
                                  'Action failed',
                                ),
                              );
                            }
                          }}
                        />
                      </ThemeProvider>
                    </View>
                  ) : null}
                  {renderStationTab(navigation)}

                  <SafeAreaView
                    edges={floating ? ['bottom'] : []}
                    testID="root-navigation"
                    pointerEvents={floating ? 'box-none' : undefined}
                    style={floating && appStyles.floatingNavigation}
                  >
                    <ThemeProvider
                      scheme={
                        selectedTab === 'messages' ? 'xunV3' : rootThemeScheme
                      }
                      appearance={appearance}
                    >
                      <BottomBar
                        isFloating={floating}
                        disabled={floating && secondFloorBusy}
                        palette={
                          selectedTab === 'messages'
                            ? conversationPalette
                            : palette
                        }
                        language={session.language}
                        selectedTab={selectedTab}
                        onSelectTab={tab => {
                          if (floating && secondFloorBusy) return;
                          closeSecondFloor();
                          setSelectedTab(tab);
                        }}
                      />
                    </ThemeProvider>
                  </SafeAreaView>
                  {selectedTab === 'messages' && !secondFloorOpen ? (
                    <VoiceShortcutDock
                      key={`assistant:${workspaceOwner}`}
                      active={
                        !voiceCallOpen &&
                        !isChatRoute &&
                        rootFocused &&
                        !isPostComposerOpen &&
                        !requestComposerOpen &&
                        !miaoTask &&
                        !agentWorkspace
                      }
                      palette={palette}
                      language={session.language}
                      tone="xun"
                      bottomOffset={voiceDockBottomOffset}
                      onCompose={composeWithButler}
                      onOpenButler={composeWithButler}
                      onToggleFeed={openTaskInbox}
                      onExpandedChange={setMiaoVoiceExpanded}
                    />
                  ) : null}
                  {selectedTab === 'agents' ? (
                    <VoiceShortcutDock
                      key={`voice:${workspaceOwner}`}
                      active={miaoVoiceActive}
                      palette={palette}
                      language={session.language}
                      bottomOffset={voiceDockBottomOffset}
                      onExpandedChange={setMiaoVoiceExpanded}
                      onToggleFeed={() => setMiaoWaterfall(value => !value)}
                      onCompose={() => {
                        if (!selectedRequest)
                          setRequestContext({
                            owner: workspaceOwner,
                            scene: currentScene,
                          });
                        setRequestComposer({
                          owner: workspaceOwner,
                          presentation: 'miaoCard',
                        });
                      }}
                      butlerVoiceRequest={activeMiaoVoiceRequest}
                      onSubmitButlerVoice={submitMiaoVoice}
                      onCancelButlerVoiceRequest={request =>
                        setMiaoVoiceRequest(current =>
                          current === request ? null : current,
                        )
                      }
                    />
                  ) : null}
                  {secondFloorOpen ||
                  (selectedTab === 'messages' && secondFloorPreview) ? (
                    <SecondFloorEntranceLayer
                      progress={secondFloorProgress}
                      open={secondFloorOpen}
                      preview={secondFloorPreview}
                      viewport={secondFloorViewport}
                    >
                      <ThemeProvider scheme="floor" appearance={appearance}>
                        <SecondFloorScreen
                          initialTool={secondFloorTool}
                          fromMe={selectedTab === 'station'}
                          hasFloatingBar
                          onNavigationBusyChange={setSecondFloorBusy}
                          progress={secondFloorProgress}
                          viewport={secondFloorViewport}
                          active={
                            secondFloorOpen &&
                            !isChatRoute &&
                            rootFocused &&
                            !isPostComposerOpen &&
                            !requestComposerOpen
                          }
                          onToolChange={
                            secondFloorOpen ? setSecondFloorTool : undefined
                          }
                          key={workspaceOwner}
                          language={session.language}
                          session={session}
                          onClose={closeSecondFloor}
                          onOpenFriendThread={openFriendThread}
                          onOpenProfile={profileFlows.openPublicProfileByAiId}
                          onOpenSettings={() =>
                            navigationRef.navigate('Settings')
                          }
                          onOpenDeleteAccount={() =>
                            navigationRef.navigate('DeleteAccount')
                          }
                          onOpenPostComposer={() => openPostComposer()}
                          onOpenNotices={() => {
                            closeSecondFloor();
                            setSelectedTab('messages');
                            setSelectedMessageTab('notice');
                          }}
                          onOpenFileAgent={reference => {
                            const thread = session.threads.find(
                              item => item.agentId === 'file-preprocessor',
                            );
                            if (!thread) {
                              openAgentThread('file-preprocessor');
                              return;
                            }
                            setAccessDrafts({
                              owner: workspaceOwner,
                              threads: {
                                [thread.id]: {
                                  text: '',
                                  references: [reference],
                                  agentContextReset: true,
                                },
                              },
                            });
                            openThread(thread);
                          }}
                        />
                      </ThemeProvider>
                    </SecondFloorEntranceLayer>
                  ) : null}
                </View>
                {miaoKeyboardComposer ? requestComposerContent : null}
              </>
            ) : (
              <AuthScreen
                palette={palette}
                language={session.language}
                isBusy={session.isBusy}
                errorMessage={session.errorMessage}
                accountDeletionReviewNeeded={
                  session.accountDeletionStatus === 'session-expired'
                }
                onSignIn={session.signIn}
                onSignUp={async (...args) => {
                  await session.signUp(...args);
                  showToast(
                    textFor(
                      session.language,
                      '注册成功，已登录妙讯',
                      'Account created and signed in',
                    ),
                  );
                }}
              />
            )}
          </SafeAreaView>
        </SafeAreaView>
        {!taskOpen && rootFocused ? callOverlay : null}
        {launchOverlayVisible ? (
          <LaunchAnimation
            showIntro={showLaunchAnimation}
            isRestoring={session.isRestoring}
            onDismiss={dismissLaunch}
            palette={palette}
            language={session.language}
          />
        ) : null}
      </View>
    </SafeAreaProvider>
  );
  return { shellElement };
}
const appStyles = StyleSheet.create({
  retained: { flex: 1 },
  floatingNavigation: { zIndex: 2 },
});
