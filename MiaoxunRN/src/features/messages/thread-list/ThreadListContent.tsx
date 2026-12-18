import React, { useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ListRenderItem } from '@shopify/flash-list';
import { textFor } from '../../../shared/i18n';
import { AITaskInbox } from '../../ai';
import { isUIModuleVisible, uiFontSize } from '../../ui';
import {
  GroupJoinTaskNotices,
  hasGroupJoinTaskNotices,
} from '../GroupJoinTaskNotices';
import { NoticeList } from '../NoticeList';
import { type ThreadRowAccents, ThreadSwipeRow } from './ThreadListRow';
import { threadListStyles as s } from './threadListStyles';
import type { ThreadListScreenProps } from './threadListTypes';
import { ThreadListView } from './ThreadListView';
import type { ThreadRowModel } from './threadRowModel';
import type { ThreadListDisplay } from './useThreadListDisplay';
import type { ThreadListGestures } from './useThreadListGestures';
import type { ThreadListState } from './useThreadListState';

export function ThreadListContent({
  screen: {
    language,
    selectedMessageTab,
    renderUserAvatar,
    agents,
    notices,
    chatSyncFailed,
    onRetryChatSync,
    onMarkNotificationRead,
    onAcceptFriendRequest,
    onRejectFriendRequest,
    onOpenTask,
    onOpenWorkspace,
    onOpenAgentParticipant,
    groupJoinTasks,
    uiPreferences,
  },
  state: {
    active,
    token,
    rows,
    revision,
    scope,
    isCurrentAccount,
    busy,
    revealedThread,
    setRevealedThread,
    openMenu,
    dispatch,
  },
  gestures: {
    reduceMotion,
    listTouches,
    swipeOwner,
    touchObserver,
    scrollGesture,
    onAtTopChange,
    renderScroll,
    onListScroll,
  },
  display: { colors, xunTheme, messageRowGap, taskInboxVisible },
  accents,
}: {
  screen: ThreadListScreenProps;
  state: ThreadListState;
  gestures: ThreadListGestures;
  display: ThreadListDisplay;
  accents: ThreadRowAccents;
}) {
  const renderThread = useCallback<ListRenderItem<ThreadRowModel>>(
    ({ item }) => (
      <ThreadSwipeRow
        active={active}
        reduceMotion={reduceMotion}
        managed={item.allowedActions.includes('more')}
        revealed={revealedThread === item.stableId}
        busy={busy}
        listScope={scope}
        listTouches={listTouches}
        swipeOwner={swipeOwner}
        touchObserver={touchObserver}
        thread={item}
        palette={colors}
        accents={accents}
        language={language}
        renderUserAvatar={renderUserAvatar}
        onReveal={setRevealedThread}
        onMenu={openMenu}
        onAction={dispatch}
        uiPreferences={uiPreferences}
      />
    ),
    [
      accents,
      active,
      busy,
      colors,
      dispatch,
      language,
      listTouches,
      openMenu,
      reduceMotion,
      renderUserAvatar,
      revealedThread,
      scope,
      setRevealedThread,
      swipeOwner,
      touchObserver,
      uiPreferences,
    ],
  );
  const renderSeparator = useCallback(
    () => <View style={{ height: messageRowGap }} />,
    [messageRowGap],
  );
  const noticeMode = selectedMessageTab === 'notice';

  return (
    <>
      {active &&
      selectedMessageTab === 'chat' &&
      chatSyncFailed &&
      onRetryChatSync ? (
        <Pressable
          testID="chat-sync-retry"
          accessibilityRole="button"
          onPress={() => onRetryChatSync()}
          style={s.chatSyncRetry}
        >
          <Text style={[s.preview, { color: colors.secondaryText }]}>
            {textFor(
              language,
              '聊天同步未完成，点按重试',
              'Chat sync incomplete. Tap to retry.',
            )}
          </Text>
        </Pressable>
      ) : null}
      {selectedMessageTab === 'chat' &&
      isUIModuleVisible(uiPreferences, 'messages', 'threadList') ? (
        <ThreadListView
          // Visibility changes retain the native list and its scroll offset;
          // rows cancel their own gestures while this surface is inactive.
          key={`chat-list:${selectedMessageTab}`}
          isCurrentAccount={isCurrentAccount}
          authToken={token}
          active={active}
          busy={busy}
          reduceMotion={reduceMotion}
          language={language}
          theme={colors}
          rowGap={messageRowGap}
          cardRadius={uiPreferences?.surfaces.messages.cardRadius ?? 7}
          scrollGesture={scrollGesture}
          onAtTopChange={onAtTopChange}
          onReveal={setRevealedThread}
          onAction={dispatch}
          onMenu={openMenu}
          renderScrollComponent={renderScroll}
          onScroll={onListScroll}
          rows={rows}
          revision={revision}
          contentContainerStyle={xunTheme ? s.xunList : s.list}
          ItemSeparatorComponent={messageRowGap ? renderSeparator : undefined}
          style={s.screen}
          ListEmptyComponent={
            <View style={s.empty}>
              <Text style={{ color: colors.secondaryText }}>
                {textFor(language, '还没有对话', 'No conversations yet')}
              </Text>
              <Text style={[s.preview, { color: colors.secondaryText }]}>
                {textFor(
                  language,
                  '点击右上角 + 新建对话，或前往我页添加 Agent。',
                  'Tap + to start a conversation, or add an agent in Me.',
                )}
              </Text>
            </View>
          }
          renderItem={renderThread}
        />
      ) : selectedMessageTab === 'tasks' && taskInboxVisible ? (
        <AITaskInbox
          token={token}
          active={active}
          palette={colors}
          language={language}
          agents={agents}
          onRefreshTaskNotices={groupJoinTasks?.onRefresh}
          tasksHeader={
            hasGroupJoinTaskNotices(groupJoinTasks) ? (
              <GroupJoinTaskNotices
                palette={colors}
                language={language}
                fontSize={uiFontSize(uiPreferences, 14)}
                tasks={groupJoinTasks}
              />
            ) : undefined
          }
          onOpenTask={task => onOpenTask?.(task)}
          onOpenWorkspace={onOpenWorkspace}
          onOpenAgentParticipant={onOpenAgentParticipant}
        />
      ) : noticeMode ? (
        <NoticeList
          palette={colors}
          language={language}
          notices={notices}
          onMarkNotificationRead={onMarkNotificationRead}
          onAcceptFriendRequest={onAcceptFriendRequest}
          onRejectFriendRequest={onRejectFriendRequest}
        />
      ) : (
        <View testID="messages-module-hidden" style={s.empty}>
          <Text style={{ color: colors.secondaryText }}>
            {textFor(
              language,
              '此模块已隐藏，可在设置中恢复默认界面。',
              'This section is hidden. Restore the default interface in Settings.',
            )}
          </Text>
        </View>
      )}
    </>
  );
}
