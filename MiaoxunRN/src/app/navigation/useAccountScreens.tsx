import React, { useCallback } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { navigationRef, goBackFrom } from './routes';
import {
  GroupJoinStackScreen,
  PublicProfileStackScreen,
  SearchStackScreen,
  StationAvatar3dStackScreen,
} from '../AppStackScreens';
import { GroupChatCreateScreen } from '../../features/messages/GroupChatCreateScreen';
import { AddFriendScreen } from '../../features/profile/AddFriendScreen';
import { SettingsScreen } from '../../features/settings/SettingsScreen';
import { DeleteAccountSheet } from '../../features/settings/DeleteAccountSheet';
import { StationLocationScreen } from '../../features/station/StationLocationScreen';
import { StationProfileEditScreen } from '../../features/station/StationProfileEditScreen';
import { resolveMessagePalette } from '../../features/messages/messagePalette';
import { Avatar3DCreateScreen } from '../../features/station/Avatar3DCreateScreen';
import { resolveStationColors } from '../../features/station/stationTheme';
import { appErrorText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';

import { useChangePassword } from '../../features/settings/useChangePassword';
import type { AppNavigation } from './useAppNavigation';

export function useAccountScreens(navigation: AppNavigation) {
  const {
    palette,
    session,
    searchQuery,
    renderUserAvatar,
    closeSecondFloor,
    setSelectedTab,
    setSearchQuery,
    showToast,
    workspaceOwner,
    workspaceOwnerRef,
    deletionBusy,
    callExpanded,
    appCallLayerBlocking,
  } = navigation.shell;
  const {
    routeName,
    activeGroupJoin,
    activeStationAvatar3d,
    stationAvatar3dRef,
  } = navigation.stack;
  const { setMiaoVoiceExpanded } = navigation.drafts;
  const { openThread, language } = navigation.messages;
  const {
    openFriendThread,
    isGroupJoinCurrent,
    closeGroupJoin,
    openApprovedGroupThread,
    profileFlows,
  } = navigation.profile;
  const { composeWithButler, openTaskInbox } = navigation.workspace;
  const { screenCallOverlay } = navigation.presentation;

  const stackScreenProps = { palette, session };
  const searchElement = (
    <SearchStackScreen
      {...stackScreenProps}
      active={routeName === 'Search'}
      voiceCallOverlay={routeName === 'Search' ? screenCallOverlay : null}
      searchQuery={searchQuery}
      renderUserAvatar={renderUserAvatar}
      onCloseModal={() => goBackFrom('Search')}
      onOpenThread={openThread}
      onSelectTab={tab => {
        closeSecondFloor();
        setSelectedTab(tab);
      }}
      onComposeWithButler={composeWithButler}
      onOpenTaskInbox={openTaskInbox}
      onAssistantExpandedChange={setMiaoVoiceExpanded}
      onSearchQueryChange={setSearchQuery}
      onOpenFriendThread={openFriendThread}
      onToast={showToast}
    />
  );
  const groupJoinElement = activeGroupJoin ? (
    <GroupJoinStackScreen
      {...stackScreenProps}
      code={activeGroupJoin.code}
      targetRequestId={activeGroupJoin.targetRequestId}
      voiceCallOverlay={routeName === 'GroupJoin' ? screenCallOverlay : null}
      isGroupJoinCurrent={isGroupJoinCurrent}
      onCloseGroupJoin={closeGroupJoin}
      onOpenApprovedGroupThread={openApprovedGroupThread}
    />
  ) : null;
  const addFriendElement = session.token ? (
    <AddFriendScreen
      key={workspaceOwner}
      active={routeName === 'AddFriend'}
      token={session.token}
      palette={resolveMessagePalette(palette)}
      language={language}
      onBack={() => goBackFrom('AddFriend')}
      onOpenProfile={profile => {
        if (
          workspaceOwnerRef.current === workspaceOwner &&
          navigationRef.getCurrentRoute()?.name === 'AddFriend'
        ) {
          profileFlows.openResolvedPublicProfile(profile);
        }
      }}
      voiceCallOverlay={routeName === 'AddFriend' ? screenCallOverlay : null}
    />
  ) : null;
  const publicProfileElement = (
    <PublicProfileStackScreen
      {...stackScreenProps}
      voiceCallOverlay={
        routeName === 'PublicProfile' ? screenCallOverlay : null
      }
      profileFlows={profileFlows}
      renderUserAvatar={renderUserAvatar}
      onOpenFriendThread={openFriendThread}
      onToast={showToast}
    />
  );
  const changePassword = useChangePassword(
    session.token,
    session.language,
    showToast,
  );
  const settingsElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <SettingsScreen
        active
        palette={palette}
        userName={session.user?.displayName || '未登录'}
        userRole={session.user?.role || 'user'}
        language={session.language}
        appearance={session.appearance}
        profileVisibility={session.profileVisibility}
        blockedUsersToken={session.token}
        uiPreferences={session.uiPreferences}
        onPreviewUIPreferences={session.previewUIPreferences}
        onConfirmUIPreferences={session.confirmUIPreferences}
        onResetUIPreferences={session.resetUIPreferences}
        onUndoUIPreferences={session.undoUIPreferences}
        onBack={() => goBackFrom('Settings')}
        onSetLanguage={session.setLanguage}
        onSetAppearance={session.setAppearance}
        onUpdateProfileVisibility={session.updateProfileVisibility}
        onActionError={showToast}
        onChangePassword={changePassword}
        onDeleteAccount={() => {
          navigationRef.navigate('DeleteAccount');
        }}
        onSignOut={async () => {
          try {
            await session.signOut();
          } catch (error) {
            showToast(
              appErrorText(
                session.language,
                error,
                '退出登录失败',
                'Logout failed',
              ),
            );
          }
        }}
      />
    </SafeAreaView>
  ) : null;

  const deleteAccountElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <DeleteAccountSheet
        palette={palette}
        language={session.language}
        isBusy={deletionBusy as boolean}
        status={session.accountDeletionStatus}
        onBack={() => goBackFrom('DeleteAccount')}
        onRecheck={session.recheckAccountDeletion}
        onDeleteAccount={async password => {
          if (!(await session.deleteAccount(password))) return;
          showToast(textFor(session.language, '账号已注销', 'Account deleted'));
        }}
      />
    </SafeAreaView>
  ) : null;

  const stationLocationElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <StationLocationScreen
        palette={palette}
        language={session.language}
        profile={session.profile}
        onBack={() => goBackFrom('StationLocation')}
        onResolveLocation={session.resolveLocation}
        onUpdateProfile={session.updateProfile}
        onActionError={showToast}
      />
    </SafeAreaView>
  ) : null;

  const stationProfileEditElement = session.token ? (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <StationProfileEditScreen
        palette={palette}
        language={session.language}
        profile={session.profile}
        onResolveLocation={session.resolveLocation}
        onBack={() => goBackFrom('StationProfileEdit')}
        onUpdateProfile={session.updateProfile}
        onActionError={showToast}
      />
    </SafeAreaView>
  ) : null;

  const ownsStationAvatar3d = useCallback(
    () =>
      activeStationAvatar3d !== null &&
      stationAvatar3dRef.current === activeStationAvatar3d &&
      workspaceOwnerRef.current === activeStationAvatar3d.owner,
    [activeStationAvatar3d, stationAvatar3dRef, workspaceOwnerRef],
  );
  const closeStationAvatar3d = useCallback(() => {
    if (ownsStationAvatar3d()) goBackFrom('StationAvatar3d');
  }, [ownsStationAvatar3d]);
  const refreshStationAvatar3d = useCallback(() => {
    if (ownsStationAvatar3d()) activeStationAvatar3d?.onChanged();
  }, [activeStationAvatar3d, ownsStationAvatar3d]);
  const stationAvatar3dElement = activeStationAvatar3d ? (
    <StationAvatar3dStackScreen
      backgroundColor={resolveStationColors(palette).surface}
      callOwnsBack={callExpanded || appCallLayerBlocking}
      onBack={closeStationAvatar3d}
      voiceCallOverlay={screenCallOverlay}
    >
      <Avatar3DCreateScreen
        initialBootstrap={activeStationAvatar3d.initialBootstrap}
        language={session.language}
        onBack={closeStationAvatar3d}
        onChanged={refreshStationAvatar3d}
        onSelectModel={modelId => {
          if (!ownsStationAvatar3d()) return;
          activeStationAvatar3d.onSelectModel(modelId);
          closeStationAvatar3d();
        }}
        palette={palette}
        token={session.token}
      />
    </StationAvatar3dStackScreen>
  ) : null;

  const createGroupElement = session.token ? (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: palette.background }]}
      >
        <GroupChatCreateScreen
          token={session.token}
          palette={resolveMessagePalette(palette)}
          language={session.language}
          onBack={() => goBackFrom('CreateGroup')}
          onActionError={showToast}
          onCreated={result => {
            if (navigationRef.getCurrentRoute()?.name === 'CreateGroup')
              openThread({ ...result.thread, messages: result.messages });
          }}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  ) : null;

  return {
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
  };
}
