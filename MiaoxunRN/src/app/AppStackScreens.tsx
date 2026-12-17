import { isXunScheme } from '../shared/theme/schemes';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ApplicantGroupJoinSheet } from '../features/messages/ApplicantGroupJoinSheet';
import {
  ChatThread,
  useMiaoxunSession,
} from '../features/session/useMiaoxunSession';
import {
  LoadingState,
  PublicProfileScreen,
} from '../features/profile/PublicProfileScreen';
import { PublicProfilePage } from '../features/profile/PublicProfilePage';
import { ProfileMoreAction } from '../features/profile/ProfileMoreAction';
import { ReportReasonSheet } from '../features/profile/ReportReasonSheet';
import { useReduceMotion } from '../shared/useReduceMotion';
import { useProfileFlows } from '../features/profile/useProfileFlows';
import { SearchScreen } from '../features/search/SearchScreen';
import { AvatarConfigDTO, PublicProfileDTO } from '../models/api';
import { appErrorText, textFor } from '../shared/i18n';
import { confirm } from '../shared/dialog';
import { socialApi } from '../services/api/socialApi';
import { reportApi } from '../services/api/reportApi';
import { MiaoxunApiError } from '../services/api/http';
import { styles } from '../shared/styles';
import { ThemeColors } from '../shared/theme';
import { resolveMessagePalette } from '../features/messages/messagePalette';
import { paletteForScheme } from '../shared/theme/tokens';
import { useAndroidEscape } from '../shared/overlay/useAndroidEscape';

type ScreenProps = {
  palette: ThemeColors;
  session: ReturnType<typeof useMiaoxunSession>;
  voiceCallOverlay?: React.ReactNode;
};

type RenderUserAvatar = (props: {
  text: string;
  config?: AvatarConfigDTO;
  small?: boolean;
}) => React.ReactNode;

type OpenFriendThread = (
  friendUserId: string,
  isProfileCurrent?: () => boolean,
) => Promise<void>;

export function StationAvatar3dStackScreen({
  backgroundColor,
  callOwnsBack,
  children,
  onBack,
  voiceCallOverlay,
}: React.PropsWithChildren<{
  backgroundColor: string;
  callOwnsBack: boolean;
  onBack: () => void;
  voiceCallOverlay?: React.ReactNode;
}>) {
  const focused = useIsFocused();
  useAndroidEscape(focused && !callOwnsBack, onBack);
  return (
    <SafeAreaProvider>
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.safeArea, { backgroundColor }]}
      >
        {children}
      </SafeAreaView>
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

export function GroupJoinStackScreen({
  palette,
  session,
  voiceCallOverlay,
  code,
  targetRequestId,
  onCloseGroupJoin,
  onOpenApprovedGroupThread,
  isGroupJoinCurrent,
}: ScreenProps & {
  code?: string;
  targetRequestId?: string;
  onCloseGroupJoin: () => void;
  onOpenApprovedGroupThread: (threadId: string) => Promise<void>;
  isGroupJoinCurrent: () => boolean;
}) {
  const navigation = useNavigation();
  const cancelConfirmation = useRef<(() => void) | undefined>(undefined);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const rememberConfirmationBack = useCallback((cancel?: () => void) => {
    cancelConfirmation.current = cancel;
    setConfirmationOpen(Boolean(cancel));
  }, []);

  usePreventRemove(confirmationOpen, ({ data }) => {
    const cancel = isGroupJoinCurrent() && cancelConfirmation.current;
    if (cancel) cancel();
    else navigation.dispatch(data.action);
  });

  if (!session.token) return null;
  const messagePalette = resolveMessagePalette(palette);
  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[
          styles.safeArea,
          { backgroundColor: messagePalette.background },
        ]}
      >
        <ApplicantGroupJoinSheet
          token={session.token}
          palette={messagePalette}
          language={session.language}
          code={code}
          targetRequestId={targetRequestId}
          onClose={onCloseGroupJoin}
          onOpenThread={onOpenApprovedGroupThread}
          onConfirmationBackChange={rememberConfirmationBack}
        />
        {voiceCallOverlay}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export function SearchStackScreen({
  active,
  palette,
  session,
  voiceCallOverlay,
  searchQuery,
  renderUserAvatar,
  onCloseModal,
  onOpenThread,
  onSelectTab,
  onComposeWithButler,
  onOpenTaskInbox,
  onAssistantExpandedChange,
  onSearchQueryChange,
  onOpenFriendThread,
  onToast,
}: ScreenProps & {
  active: boolean;
  searchQuery: string;
  renderUserAvatar: RenderUserAvatar;
  onCloseModal: () => void;
  onOpenThread: (thread: ChatThread) => void;
  onSelectTab: (tab: 'agents' | 'messages' | 'station') => void;
  onComposeWithButler: (draft?: string) => void;
  onOpenTaskInbox: () => void;
  onAssistantExpandedChange: (expanded: boolean) => void;
  onSearchQueryChange: (query: string) => void;
  onOpenFriendThread: OpenFriendThread;
  onToast: (message: string) => void;
}) {
  if (!session.token) return null;
  const messagePalette = resolveMessagePalette(palette);
  // Search uses the cooler V15 canvas from the other xun-v3 states.
  const searchPalette = isXunScheme(messagePalette.scheme)
    ? paletteForScheme('xunV3', 'light')
    : messagePalette;
  const composeWithButler = (draft?: string) => {
    onCloseModal();
    onComposeWithButler(draft);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView
        testID="app-modal-search"
        edges={['top']}
        style={[styles.safeArea, { backgroundColor: searchPalette.background }]}
      >
        <SafeAreaView
          edges={['bottom']}
          style={[
            styles.safeArea,
            styles.searchBottomSafeArea,
            { backgroundColor: searchPalette.surface },
          ]}
        >
          <SearchScreen
            active={active}
            palette={searchPalette}
            language={session.language}
            query={searchQuery}
            threads={session.threads}
            agents={session.agents}
            friends={session.relationships.friends}
            searchHistory={session.searchHistory}
            renderUserAvatar={renderUserAvatar}
            onBack={onCloseModal}
            onSelectTab={tab => {
              onCloseModal();
              onSelectTab(tab);
            }}
            onChangeQuery={onSearchQueryChange}
            onOpenThread={onOpenThread}
            onOpenFriend={onOpenFriendThread}
            onSaveSearch={session.saveSearchQuery}
            onClearSearchHistory={session.clearSearchHistory}
            onDeleteSearchHistory={session.deleteSearchHistoryItem}
            onError={onToast}
            onComposeAssistant={composeWithButler}
            onOpenAssistant={composeWithButler}
            onOpenTasks={() => {
              onCloseModal();
              onOpenTaskInbox();
            }}
            onAssistantExpandedChange={onAssistantExpandedChange}
          />
          {voiceCallOverlay}
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export function PublicProfileStackScreen({
  palette,
  session,
  voiceCallOverlay,
  profileFlows,
  renderUserAvatar,
  onOpenFriendThread,
  onToast,
}: ScreenProps & {
  profileFlows: ReturnType<typeof useProfileFlows>;
  renderUserAvatar: RenderUserAvatar;
  onOpenFriendThread: OpenFriendThread;
  onToast: (message: string) => void;
}) {
  const reduceMotion = useReduceMotion();
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const token = session.token;
  const profile = profileFlows.publicProfile;
  const historyRecovery = session.chatHistoryRecoveryGeneration;
  const recoveredAt = useRef(historyRecovery);
  const { loadPublicProfileByAiId } = session;
  useEffect(() => {
    if (recoveredAt.current === historyRecovery) return;
    recoveredAt.current = historyRecovery;
    if (!token || !profile || profile.relation.isSelf) return;
    if (!profile.user.aiId) {
      profileFlows.closeProfile();
      return;
    }
    loadPublicProfileByAiId(profile.user.aiId).catch(error => {
      if (
        error instanceof MiaoxunApiError &&
        error.status === 404 &&
        profileFlows.isCurrentProfile()
      )
        profileFlows.closeProfile();
    });
  }, [historyRecovery, loadPublicProfileByAiId, profile, profileFlows, token]);
  if (!token) return null;
  const finishRelationChange = async (
    relation: Partial<PublicProfileDTO['relation']>,
    notice: string,
  ) => {
    profileFlows.updateRelation(relation);
    await session.refreshBootstrap(session.token, false);
    await session.refreshRelationships();
    if (profileFlows.isCurrentProfile()) onToast(notice);
  };

  return (
    <PublicProfilePage
      voiceCallOverlay={voiceCallOverlay}
      backLabel={textFor(session.language, '返回', 'Back')}
      onBack={profileFlows.closeProfile}
      palette={palette}
      reduceMotion={reduceMotion}
      title={textFor(session.language, '用户主页', 'Profile')}
      moreAction={
        profile && !profile.relation.isSelf ? (
          <ProfileMoreAction
            key={profile.user.id}
            language={session.language}
            palette={palette}
            items={[
              ...(profile.relation.isFriend
                ? [
                    {
                      label: textFor(
                        session.language,
                        '删除好友',
                        'Remove friend',
                      ),
                      destructive: true,
                      onPress: async () => {
                        const remove = await confirm({
                          title: textFor(
                            session.language,
                            '删除好友',
                            'Remove friend',
                          ),
                          message: textFor(
                            session.language,
                            '确认解除你们的好友关系？',
                            'Remove this friendship?',
                          ),
                          destructive: true,
                          cancel: {
                            text: textFor(session.language, '取消', 'Cancel'),
                          },
                          accept: {
                            text: textFor(session.language, '删除', 'Remove'),
                          },
                        });
                        if (!remove || !profileFlows.isCurrentProfile()) return;
                        try {
                          await socialApi.removeFriend(profile.user.id, token);
                          await finishRelationChange(
                            { isFriend: false },
                            textFor(
                              session.language,
                              '已删除好友',
                              'Friend removed',
                            ),
                          );
                        } catch (error) {
                          if (profileFlows.isCurrentProfile()) {
                            onToast(
                              appErrorText(
                                session.language,
                                error,
                                '删除好友失败',
                                'Could not remove friend',
                              ),
                            );
                          }
                        }
                      },
                    },
                  ]
                : []),
              {
                label: textFor(session.language, '屏蔽', 'Block'),
                destructive: true,
                onPress: async () => {
                  const blocked = await confirm({
                    title: textFor(session.language, '屏蔽用户', 'Block user'),
                    message: textFor(
                      session.language,
                      '屏蔽后双方无法查看彼此的小站内容，也不会收到对方的消息。',
                      'Blocking hides each other’s station content and messages.',
                    ),
                    destructive: true,
                    cancel: {
                      text: textFor(session.language, '取消', 'Cancel'),
                    },
                    accept: {
                      text: textFor(session.language, '屏蔽', 'Block'),
                    },
                  });
                  if (!blocked || !profileFlows.isCurrentProfile()) return;
                  try {
                    await socialApi.setBlockedUser(
                      profile.user.id,
                      true,
                      token,
                    );
                  } catch (error) {
                    if (profileFlows.isCurrentProfile()) {
                      onToast(
                        appErrorText(
                          session.language,
                          error,
                          '屏蔽失败',
                          'Could not block user',
                        ),
                      );
                    }
                    return;
                  }
                  if (profileFlows.isCurrentProfile()) {
                    profileFlows.closeProfile();
                    onToast(textFor(session.language, '已屏蔽', 'Blocked'));
                  }
                  await Promise.allSettled([
                    session.incrementalSync(false, true),
                    session.refreshRelationships(),
                  ]);
                },
              },
              {
                label: textFor(session.language, '举报', 'Report'),
                onPress: () => setReportTargetId(profile.user.id),
              },
            ]}
          />
        ) : null
      }
    >
      {profile ? (
        <PublicProfileScreen
          key={profile.user.id}
          palette={palette}
          language={session.language}
          profile={profile}
          renderUserAvatar={renderUserAvatar}
          onOpenFriendThread={() =>
            onOpenFriendThread(profile.user.id, profileFlows.isCurrentProfile)
          }
          onFollow={async () => {
            await session.followUser(profile.user.id);
            await finishRelationChange(
              { isFollowing: true },
              textFor(session.language, '已关注', 'Followed'),
            );
          }}
          onUnfollow={async () => {
            await session.unfollowUser(profile.user.id);
            await finishRelationChange(
              { isFollowing: false },
              textFor(session.language, '已取消关注', 'Unfollowed'),
            );
          }}
          onRequestFriend={async () => {
            const request = await session.requestFriend(profile.user.id);
            await finishRelationChange(
              { pendingFriendRequestId: request.id },
              textFor(
                session.language,
                '好友申请已发送',
                'Friend request sent',
              ),
            );
          }}
          onAcceptFriendRequest={async () => {
            const requestId = profile.relation.incomingFriendRequestId;
            if (!requestId) return;
            await session.acceptFriendRequest(requestId);
            await finishRelationChange(
              {
                isFriend: true,
                pendingFriendRequestId: null,
                incomingFriendRequestId: null,
              },
              textFor(session.language, '已成为好友', 'You are now friends'),
            );
          }}
          onCancelFriendRequest={async () => {
            const requestId = profile.relation.pendingFriendRequestId;
            if (!requestId) {
              return;
            }
            await session.cancelFriendRequest(requestId);
            await finishRelationChange(
              { pendingFriendRequestId: null },
              textFor(
                session.language,
                '已取消好友申请',
                'Friend request cancelled',
              ),
            );
          }}
        />
      ) : profileFlows.loadingProfile ? (
        <LoadingState
          palette={palette}
          message={textFor(
            session.language,
            '正在打开用户主页',
            'Opening profile',
          )}
        />
      ) : null}
      {reportTargetId && reportTargetId === profile?.user.id ? (
        <ReportReasonSheet
          language={session.language}
          palette={palette}
          onClose={() => setReportTargetId(null)}
          onSubmit={async reason => {
            await reportApi.submit('user', reportTargetId, reason, token);
            if (profileFlows.isCurrentProfile()) {
              onToast(
                textFor(session.language, '举报已提交', 'Report submitted'),
              );
            }
          }}
        />
      ) : null}
    </PublicProfilePage>
  );
}
