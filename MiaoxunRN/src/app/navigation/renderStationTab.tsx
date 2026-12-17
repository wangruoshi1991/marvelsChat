import React from 'react';
import { StyleSheet, View } from 'react-native';
import { navigationRef } from './routes';
import type { AppNavigation } from './useAppNavigation';
import { StationScreen } from '../../features/station/StationScreen';
import { appErrorText } from '../../shared/i18n';
import { ThemeProvider } from '../../shared/theme/ThemeProvider';

export function renderStationTab(navigation: AppNavigation) {
  const {
    stationVisited,
    selectedTab,
    secondFloorOpen,
    openSecondFloor,
    selectedStationTab,
    setSelectedStationTab,
    palette,
    appearance,
    session,
    renderUserAvatar,
    workspaceOwner,
    workspaceOwnerRef,
    showToast,
  } = navigation.shell;
  if (!stationVisited && selectedTab !== 'station') return null;

  const { rootFocused, isPostComposerOpen, routeName, openStationAvatar3d } =
    navigation.stack;
  const { requestComposerOpen, miaoTask, agentWorkspace } = navigation.drafts;
  const { stationVisible } = navigation.lifecycle;
  const { copyFriendCode, profileFlows } = navigation.profile;
  const { openAgentThread } = navigation.workspace;
  const { isChatRoute } = navigation.presentation;

  const visible = selectedTab === 'station' && !secondFloorOpen;
  return (
    <View
      style={[
        appStyles.retained,
        selectedTab !== 'station' && appStyles.hidden,
      ]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <ThemeProvider scheme="station" appearance={appearance}>
        <StationScreen
          key={session.user?.id}
          active={
            visible &&
            !isChatRoute &&
            rootFocused &&
            !isPostComposerOpen &&
            !requestComposerOpen &&
            !miaoTask &&
            !agentWorkspace
          }
          pollAvatar3d={
            routeName === 'StationContent' || routeName === 'StationOutfit'
              ? stationVisible
              : undefined
          }
          palette={palette}
          language={session.language}
          session={session}
          selectedStationTab={selectedStationTab}
          onSelectStationTab={setSelectedStationTab}
          onOpenSiteTask={task => {
            if (
              visible &&
              rootFocused &&
              workspaceOwnerRef.current === workspaceOwner &&
              navigationRef.getCurrentRoute()?.name === 'Root'
            )
              navigation.workspace.openTask(task);
          }}
          onOpenWorkspace={workspace => {
            if (
              visible &&
              rootFocused &&
              workspaceOwnerRef.current === workspaceOwner &&
              navigationRef.getCurrentRoute()?.name === 'Root'
            ) {
              navigation.drafts.setSelectedWorkspace({
                owner: workspaceOwner,
                workspace,
              });
            }
          }}
          onOpenTool={tool => {
            if (
              visible &&
              rootFocused &&
              workspaceOwnerRef.current === workspaceOwner &&
              navigationRef.getCurrentRoute()?.name === 'Root'
            )
              openSecondFloor(tool);
          }}
          renderUserAvatar={renderUserAvatar}
          onOpenLocation={() => navigationRef.navigate('StationLocation')}
          onOpenProfileEdit={() => navigationRef.navigate('StationProfileEdit')}
          onOpenAvatar3d={openStationAvatar3d}
          onOpenOutfit={() => {
            if (
              session.user &&
              workspaceOwnerRef.current === workspaceOwner &&
              navigationRef.getCurrentRoute()?.name === 'Root'
            ) {
              navigationRef.navigate('StationOutfit', {
                ownerId: session.user.id,
              });
            }
          }}
          onOpenStationContent={entry => {
            if (
              session.user &&
              workspaceOwnerRef.current === workspaceOwner &&
              navigationRef.getCurrentRoute()?.name === 'Root'
            ) {
              navigationRef.navigate('StationContent', {
                entry,
                ownerId: session.user.id,
              });
            }
          }}
          onCopyFriendCode={copyFriendCode}
          onOpenQRCode={profileFlows.openQRCode}
          onOpenAgentThread={openAgentThread}
          onActionMessage={showToast}
          onActionError={error =>
            showToast(
              appErrorText(
                session.language,
                error,
                '操作失败',
                'Action failed',
              ),
            )
          }
        />
      </ThemeProvider>
    </View>
  );
}

const appStyles = StyleSheet.create({
  hidden: { display: 'none' },
  retained: { flex: 1 },
});
