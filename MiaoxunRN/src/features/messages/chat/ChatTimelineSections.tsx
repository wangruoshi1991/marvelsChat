import React, { useRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Keyboard,
  Pressable,
  Text,
  StyleSheet,
  View,
} from 'react-native';

import { Action } from '../ContentPreviewMessageCard';
import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import { ChatGroupPinBanner } from '../ChatGroupMessagePin';
import { ChevronRight, Megaphone } from 'lucide-react-native';
import type { useGroupMessagePin } from '../useGroupMessagePin';
import { AlbumAssistantStatus } from '../AlbumAssistantStatus';
import type {
  useTimelineHistory,
  useHistoryNavigation,
} from './useChatHistory';
import { ChatHistoryHeader } from '../ChatHistoryControls';
import { ChatUnreadMentionStatus } from '../ChatUnreadMentionStatus';
import type { useUnreadMentionNavigation } from '../useUnreadMentionNavigation';

import { AITaskCard, Artifact, type useAITasks } from '../../ai';
import type { useWorkspaceContributions } from '../useWorkspaceContributions';
import { WorkspaceContributionNotice } from '../WorkspaceContributionNotice';
import { styles } from '../../../shared/styles';
import type { useChatScroll } from './useChatScroll';
import type { ChatTimelineItem } from '../chatTimeline';
import type { ChatScreenProps } from './chatScreenTypes';

type TimelineHeaderProps = Pick<
  ChatScreenProps,
  | 'thread'
  | 'language'
  | 'token'
  | 'onOpenGroupAnnouncement'
  | 'onAuthorizeAlbumAI'
  | 'onActionError'
> & {
  messagePalette: ThemeColors;
  announcementGroupId?: string | null;
  selection: boolean;
  groupPin: ReturnType<typeof useGroupMessagePin>;
  pinClearButton: React.RefObject<View | null>;
  history: ReturnType<typeof useTimelineHistory>;
  openHistoryMessage: ReturnType<
    typeof useHistoryNavigation
  >['openHistoryMessage'];
  preserveDraftForAccess: () => void;
  openUnreadMention: boolean;
  unreadMention: ReturnType<typeof useUnreadMentionNavigation>;
  onOpenComics?: (restoreFocus: () => void) => void;
};

export function ChatTimelineHeader({
  thread,
  language,
  token,
  onOpenGroupAnnouncement,
  onAuthorizeAlbumAI,
  onActionError,
  messagePalette,
  announcementGroupId,
  selection,
  groupPin,
  pinClearButton,
  history,
  openHistoryMessage,
  preserveDraftForAccess,
  openUnreadMention,
  unreadMention,
  onOpenComics,
}: TimelineHeaderProps) {
  const { historyRevision, historyError, status: historyRequest } = history;
  const myComicsButton = useRef<View>(null);
  const showAnnouncementBanner = Boolean(
    announcementGroupId &&
      onOpenGroupAnnouncement &&
      thread.groupAnnouncementUnread &&
      !selection &&
      !openUnreadMention,
  );
  const showPinBanner =
    !selection &&
    !openUnreadMention &&
    Boolean(
      groupPin.pin || groupPin.hiddenClearAvailable || groupPin.readFailed,
    );
  const pairGroupBanners = showAnnouncementBanner && showPinBanner;

  return (
    <>
      {showAnnouncementBanner || showPinBanner ? (
        <View
          style={
            pairGroupBanners
              ? [
                  taskStyles.pairedGroupBanners,
                  {
                    backgroundColor: messagePalette.surface,
                    borderColor: messagePalette.border,
                  },
                ]
              : undefined
          }
        >
          {showAnnouncementBanner ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={textFor(
                language,
                '群公告更新',
                'New announcement',
              )}
              accessibilityHint={textFor(
                language,
                '查看并确认群公告',
                'View and confirm the group announcement',
              )}
              testID="chat-group-announcement-banner"
              onPress={() => onOpenGroupAnnouncement?.(thread)}
              style={({ pressed }) => [
                taskStyles.announcementBanner,
                pairGroupBanners && taskStyles.pairedAnnouncement,
                {
                  backgroundColor: pressed
                    ? messagePalette.soft
                    : messagePalette.surface,
                  borderColor: messagePalette.border,
                },
              ]}
            >
              <Megaphone size={16} color={messagePalette.text} />
              <Text
                numberOfLines={pairGroupBanners ? 2 : 1}
                style={[
                  taskStyles.announcementLabel,
                  { color: messagePalette.text },
                ]}
              >
                {textFor(language, '群公告更新', 'New announcement')}
              </Text>
              {!pairGroupBanners ? (
                <ChevronRight size={16} color={messagePalette.secondaryText} />
              ) : null}
            </Pressable>
          ) : null}
          {showPinBanner ? (
            <ChatGroupPinBanner
              palette={messagePalette}
              language={language}
              pin={groupPin.pin}
              readFailed={groupPin.readFailed}
              busy={groupPin.busy}
              compact={pairGroupBanners}
              clearButtonRef={pinClearButton}
              onOpen={() => {
                if (!groupPin.pin) return;
                Keyboard.dismiss();
                openHistoryMessage(
                  { id: groupPin.pin.messageId, historyRevision },
                  'pin',
                );
              }}
              onClear={
                groupPin.canClear
                  ? () => {
                      Keyboard.dismiss();
                      groupPin.confirmClear();
                    }
                  : undefined
              }
              onRetry={groupPin.refresh}
            />
          ) : null}
        </View>
      ) : null}
      {thread.agentId === 'album-manager' && token && onAuthorizeAlbumAI ? (
        <AlbumAssistantStatus
          token={token}
          palette={messagePalette}
          language={language}
          onAuthorize={async () => {
            preserveDraftForAccess();
            return onAuthorizeAlbumAI();
          }}
          onError={onActionError}
        />
      ) : null}
      {openUnreadMention && !selection ? (
        <ChatUnreadMentionStatus
          palette={messagePalette}
          language={language}
          status={unreadMention.status}
          hasMore={(thread.unreadMentionCount ?? 0) > 0}
          onLocate={unreadMention.locate}
          onRetryRead={
            unreadMention.canRetryRead ? unreadMention.confirmRead : undefined
          }
        />
      ) : null}
      {historyRequest?.request.around &&
      historyRequest.request.destination?.origin !== 'mention' ? (
        <ChatHistoryHeader
          palette={messagePalette}
          language={language}
          atStart={false}
          loading={historyRequest.kind === 'loading'}
          error={historyError}
          locating
          onLoad={() => history.retry()}
        />
      ) : null}

      {onOpenComics ? (
        <View style={taskStyles.comicEntry}>
          <Action
            buttonRef={myComicsButton}
            label={textFor(language, '我的漫画', 'My comics')}
            palette={messagePalette}
            onPress={() =>
              onOpenComics(() => {
                if (myComicsButton.current)
                  AccessibilityInfo.sendAccessibilityEvent(
                    myComicsButton.current,
                    'focus',
                  );
              })
            }
          />
        </View>
      ) : null}
    </>
  );
}

type ListSections = Pick<
  ChatScreenProps,
  | 'language'
  | 'palette'
  | 'token'
  | 'onRefreshThread'
  | 'onActionError'
  | 'onLoadHistory'
  | 'onOpenAgentAccess'
> & {
  messagePalette: ThemeColors;
  history: ReturnType<typeof useTimelineHistory>;
  loadHistory: ReturnType<typeof useHistoryNavigation>['loadHistory'];
  listRef: ReturnType<typeof useChatScroll>['listRef'];
  contributions: ReturnType<typeof useWorkspaceContributions>;
  tasks: ReturnType<typeof useAITasks>;
  timeline: ChatTimelineItem[];
};

export function renderTimelineSections({
  language,
  palette,
  token,
  onRefreshThread,
  onActionError,
  onLoadHistory,
  onOpenAgentAccess,
  messagePalette,
  history,
  loadHistory,
  listRef,
  contributions,
  tasks,
  timeline,
}: ListSections) {
  const {
    cursor: historyCursor,
    status: historyRequest,
    historyError,
  } = history;
  return {
    ListHeaderComponent: (
      <View>
        {onLoadHistory ? (
          <ChatHistoryHeader
            palette={messagePalette}
            language={language}
            atStart={historyCursor === null}
            loading={
              historyRequest?.kind === 'loading' &&
              !historyRequest.request.around
            }
            error={historyRequest?.request.around ? undefined : historyError}
            onLoad={loadHistory}
          />
        ) : null}
        {contributions.error ? (
          <Text accessibilityRole="alert" style={{ color: palette.rose }}>
            {contributions.error}
          </Text>
        ) : null}
        {contributions.hasMore || contributions.error ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              disabled: contributions.loading,
            }}
            disabled={contributions.loading}
            onPress={() => {
              contributions.error
                ? contributions.retry()
                : contributions.loadMore();
            }}
            style={taskStyles.refresh}
          >
            <Text style={{ color: palette.text }}>
              {contributions.loading
                ? textFor(language, '正在加载', 'Loading')
                : contributions.error
                ? textFor(language, '重试协作贡献', 'Retry contributions')
                : textFor(
                    language,
                    '加载更早的协作贡献',
                    'Load older contributions',
                  )}
            </Text>
          </Pressable>
        ) : null}
        <WorkspaceContributionNotice
          reasons={contributions.unavailableReasons}
          palette={messagePalette}
          language={language}
          loading={contributions.loading}
          onRetry={contributions.retry}
          onOpenAgentAccess={onOpenAgentAccess}
        />
      </View>
    ),
    ListFooterComponent: (
      <View>
        {tasks.error || tasks.decisionError ? (
          <View>
            <Text accessibilityRole="alert" style={{ color: palette.rose }}>
              {tasks.error || tasks.decisionError}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                tasks.refresh();
              }}
              style={taskStyles.refresh}
            >
              <Text style={{ color: palette.text }}>
                {textFor(language, '刷新任务', 'Refresh tasks')}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {tasks.tasks.map(task => (
          <AITaskCard
            key={task.id}
            task={task}
            token={token}
            palette={messagePalette}
            language={language}
            busy={tasks.pendingTaskId !== null}
            onDecision={operation => {
              tasks.decide(task, operation);
            }}
            renderArtifact={artifact => (
              <Artifact
                artifact={artifact}
                palette={messagePalette}
                language={language}
                onPreview={() => {
                  const index = timeline.findIndex(
                    item =>
                      item.kind === 'message' &&
                      item.message.id === artifact.id,
                  );
                  if (index >= 0)
                    listRef.current?.scrollToIndex({
                      index,
                      animated: true,
                    });
                  else {
                    onRefreshThread?.().catch(error =>
                      onActionError(error.message),
                    );
                    onActionError(
                      textFor(
                        language,
                        '正在刷新对话成果，请稍后查看。',
                        'Refreshing conversation results. Please check again.',
                      ),
                    );
                  }
                }}
              />
            )}
          />
        ))}
        <View style={styles.messageFooterSpacer} />
      </View>
    ),
  };
}

export function ButlerTimelineLoading({
  messagePalette,
  language,
}: Pick<TimelineHeaderProps, 'messagePalette' | 'language'>) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={textFor(
        language,
        '正在加载管家对话',
        'Loading Butler conversation',
      )}
      pointerEvents="box-none"
      style={taskStyles.butlerTimelineLoading}
      testID="butler-timeline-loading"
    >
      <ActivityIndicator
        accessible={false}
        color={messagePalette.secondaryText}
      />
      <Text accessible={false} style={{ color: messagePalette.secondaryText }}>
        {textFor(language, '正在加载管家对话', 'Loading Butler conversation')}
      </Text>
    </View>
  );
}

const taskStyles = StyleSheet.create({
  butlerTimelineLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  refresh: { minHeight: 44, padding: 12 },

  pairedGroupBanners: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pairedAnnouncement: {
    width: '43%',
    minWidth: 44,
    paddingHorizontal: 8,
    gap: 6,
    borderBottomWidth: 0,
    borderEndWidth: StyleSheet.hairlineWidth,
  },
  announcementBanner: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  announcementLabel: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: '700' },
  comicEntry: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 4,
    gap: 8,
  },
});
