import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { AgentWorkspace } from '../../models/agentWorkspace';
import { useAgentWorkspaces } from '../workspaces/useAgentWorkspaces';
import { AgentWorkspaceCard } from '../workspaces/AgentWorkspaceCard';
import { AgentDTO } from '../../models/api';
import { AITaskDTO, canRetryAITask } from '../../models/aiTask';
import { displayText, textFor } from '../../shared/i18n';
import { ThemeColors } from '../../shared/theme';
import { WorkspaceState, workspaceTokens } from '../../shared/workspaceUi';
import { useAITasks } from '../ai/useAITasks';
import { AITaskRetryAction } from '../ai/AITaskRetryAction';
import { taskPhaseLabel, taskStatusLabel } from '../ai/taskPresentation';
import { MiaoTaskCard } from './MiaoTaskCard';
import { MiaoCardViewState } from './miaoCardState';
import {
  miaoFeedEntryId,
  miaoFeedRows,
  type MiaoFeedEntry,
  type MiaoFeedRow,
} from './miaoFeedRows';
import { relativeTimeText } from '../messages/messageUtils';
export { MiaoTaskAgent } from './MiaoTaskAgent';
import { Language } from '../session/sessionTypes';
import { useTheme } from '../../shared/theme/ThemeProvider';
import {
  fontSizes,
  lineHeights,
  miaoFeedTokens,
  semanticColors,
  spaces,
} from '../../shared/theme/tokens';
import type { UIPreferences } from '../../models/uiPreferences';
import { isUIModuleVisible, uiFontSize, uiRowGap } from '../ui';
import type { AIAssistObjectReference } from '../assist/aiAssistTypes';

const feedRowKey = (row: MiaoFeedRow) => row.key;
const feedContentPosition = { disabled: true };
const emptyCardStates: Readonly<Record<string, MiaoCardViewState>> = {};

export function MiaoTaskFeed({
  token,
  active,
  palette,
  language,
  agents,
  waterfall,
  voiceMenuExpanded = false,
  onOpenTask,
  onOpenWorkspace,
  onOpenAgentParticipant,
  onKeyboard,
  uiPreferences,
}: {
  token: string;
  active: boolean;
  palette: ThemeColors;
  language: Language;
  agents: AgentDTO[];
  waterfall: boolean;
  voiceMenuExpanded?: boolean;
  onOpenTask: (task: AITaskDTO) => void;
  onOpenWorkspace?: (workspace: AgentWorkspace) => void;
  onOpenAgentParticipant?: (
    workspace: AgentWorkspace,
    step: AgentWorkspace['steps'][number],
  ) => void;
  onKeyboard?: (object: AIAssistObjectReference) => void;
  uiPreferences?: UIPreferences;
}) {
  const { appearance } = useTheme();
  const colors = useMemo<ThemeColors>(() => {
    const roles = semanticColors[appearance];
    return {
      scheme: palette.scheme,
      variant: 'semantic',
      background: roles.surface,
      surface: roles.raisedSurface,
      soft: roles.accentSoft,
      border: roles.border,
      text: roles.bodyText,
      secondaryText: roles.mutedText,
      shadow: roles.scrim,
      mint: roles.accent,
      rose: roles.danger,
      sun: roles.accent,
      input: roles.raisedSurface,
    };
  }, [appearance, palette.scheme]);
  const { width, fontScale } = useWindowDimensions();
  const miaoRowGap = uiRowGap(uiPreferences, 'miao', spaces.space8);
  const feedVisible = isUIModuleVisible(uiPreferences, 'miao', 'taskFeed');
  const {
    tasks,
    hasLoaded,
    error,
    refresh,
    decide,
    pendingTaskId,
    decisionError,
    decisionErrorTaskId,
  } = useAITasks({
    token,
    active: active && feedVisible,
  });
  const collaboration = useAgentWorkspaces({
    token,
    active: active && feedVisible && Boolean(onOpenWorkspace),
  });
  const entries = useMemo(
    () =>
      [
        ...tasks.map(task => ({ kind: 'task' as const, task })),
        ...collaboration.workspaces.map(workspace => ({
          kind: 'workspace' as const,
          task: workspace,
        })),
      ].sort((a, b) => b.task.createdAt.localeCompare(a.task.createdAt)),
    [collaboration.workspaces, tasks],
  );
  const allLoaded = hasLoaded && (!onOpenWorkspace || collaboration.loaded);
  const loadError = error || collaboration.error;
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const manualRequest = useRef<symbol | null>(null);
  useEffect(() => {
    manualRequest.current = null;
    setManualRefreshing(false);
    return () => {
      manualRequest.current = null;
    };
  }, [active, token, feedVisible]);
  const refreshManually = async () => {
    if (!token || !active || !feedVisible || manualRequest.current) return;
    const request = Symbol('manual-task-refresh');
    manualRequest.current = request;
    setManualRefreshing(true);
    try {
      // The task hook owns fetch errors. Its background polling must never
      // activate the native pull-to-refresh control or move the task feed.
      await Promise.all([refresh(), collaboration.refresh()]);
    } finally {
      if (manualRequest.current === request) {
        manualRequest.current = null;
        setManualRefreshing(false);
      }
    }
  };
  // Large text retains one column rather than squeezing task content.
  const columns = waterfall && width >= 360 && fontScale <= 1.3 ? 2 : 1;
  // Local presentation belongs to the account and entry, not the row. Row
  // regrouping or polling snapshots must not collapse an expanded card.
  const currentToken = useRef(token);
  currentToken.current = token;
  const [presentation, setPresentation] = useState<{
    token: string;
    states: Record<string, MiaoCardViewState>;
  }>({ token, states: {} });
  useEffect(() => {
    setPresentation({ token, states: {} });
  }, [token]);
  const cardStates =
    presentation.token === token ? presentation.states : emptyCardStates;
  const updateCardState = useCallback(
    (id: string, next: MiaoCardViewState) => {
      if (currentToken.current !== token) return;
      setPresentation(previous => ({
        token,
        states: {
          ...(previous.token === token ? previous.states : {}),
          [id]: next,
        },
      }));
    },
    [token],
  );
  const rows = useMemo(
    () => miaoFeedRows(entries, columns, cardStates),
    [cardStates, columns, entries],
  );
  const renderEntry = useCallback(
    (item: MiaoFeedEntry, grid: boolean) => {
      if (item.kind === 'workspace')
        return (
          <AgentWorkspaceCard
            viewState={cardStates[miaoFeedEntryId(item)] || 'summary'}
            onViewStateChange={next =>
              updateCardState(miaoFeedEntryId(item), next)
            }
            workspace={item.task}
            token={token}
            active={active}
            agents={agents}
            palette={colors}
            language={language}
            grid={grid}
            uiPreferences={uiPreferences}
            onOpen={() => onOpenWorkspace?.(item.task)}
            onPlanApproved={collaboration.accept}
            onOpenParticipant={step =>
              onOpenAgentParticipant?.(item.task, step)
            }
            onKeyboard={onKeyboard}
          />
        );
      const task = item.task;
      return (
        <MiaoTaskCard
          viewState={cardStates[miaoFeedEntryId(item)] || 'summary'}
          onViewStateChange={next =>
            updateCardState(miaoFeedEntryId(item), next)
          }
          active={active}
          testID={`miao-task-${task.id}`}
          object={{
            kind: 'ai-task',
            id: task.id,
            title: task.goal,
            scene: {
              page: 'miao.feed',
              label: textFor(language, '妙 · 任务动态', 'Miao · Task activity'),
              module: {
                key: 'task-feed',
                label: textFor(language, '任务动态', 'Task activity'),
              },
              task: {
                id: task.id,
                goal: task.goal,
                status: task.status,
                phase: task.phase,
                agentId: task.agentId,
                revision: task.revision,
                inputMessageId: task.inputMessageId,
              },
            },
          }}
          goal={
            task.goal.trim() ||
            textFor(
              language,
              '原任务内容已不可用',
              'Original task content is unavailable',
            )
          }
          status={taskStatusLabel(task.status, language)}
          updatedLabel={displayText(language, relativeTimeText(task.updatedAt))}
          detail={
            task.status === 'cancelled'
              ? null
              : task.status === 'running'
              ? taskPhaseLabel(task.phase, language)
              : task.artifacts[0]?.title
          }
          participantIds={[task.agentId]}
          agents={agents}
          grid={grid}
          failed={Boolean(task.error)}
          footerAction={
            token && canRetryAITask(task) ? (
              <AITaskRetryAction
                taskId={task.id}
                language={language}
                palette={colors}
                busy={pendingTaskId === task.id}
                disabled={!active || Boolean(pendingTaskId)}
                error={
                  decisionErrorTaskId === task.id ? decisionError : undefined
                }
                onRetry={() => decide(task, 'retry')}
              />
            ) : null
          }
          uiPreferences={uiPreferences}
          palette={colors}
          language={language}
          openLabel={textFor(language, '查看任务', 'View task')}
          accessibilityLabel={
            task.goal.trim() ||
            textFor(
              language,
              '原任务内容已不可用',
              'Original task content is unavailable',
            )
          }
          onOpen={() => onOpenTask(task)}
          onKeyboard={onKeyboard}
        />
      );
    },
    [
      active,
      agents,
      cardStates,
      collaboration.accept,
      colors,
      decide,
      decisionError,
      decisionErrorTaskId,
      language,
      onKeyboard,
      onOpenAgentParticipant,
      onOpenTask,
      onOpenWorkspace,
      pendingTaskId,
      token,
      uiPreferences,
      updateCardState,
    ],
  );
  const renderRow = useCallback<ListRenderItem<MiaoFeedRow>>(
    ({ item }) => (
      <FeedRow row={item} gap={miaoRowGap} renderEntry={renderEntry} />
    ),
    [miaoRowGap, renderEntry],
  );
  const separatorHeight = miaoRowGap + (columns === 1 ? spaces.space4 : 0);
  const renderSeparator = useCallback(
    () => <View style={{ height: separatorHeight }} />,
    [separatorHeight],
  );
  if (!feedVisible) {
    return (
      <View
        testID="miao-task-feed-hidden"
        style={[s.empty, { backgroundColor: colors.background }]}
      >
        <Text
          style={{
            color: colors.secondaryText,
            fontSize: uiFontSize(uiPreferences, fontSizes.size14),
          }}
        >
          {textFor(
            language,
            '此模块已隐藏，可在设置中恢复默认界面。',
            'This section is hidden. Restore the default interface in Settings.',
          )}
        </Text>
      </View>
    );
  }
  return (
    <FlashList
      testID="miao-task-feed"
      accessibilityLabel={textFor(
        language,
        'Agent 任务动态',
        'Agent task activity',
      )}
      data={rows}
      keyExtractor={feedRowKey}
      numColumns={1}
      maintainVisibleContentPosition={feedContentPosition}
      style={[
        s.screen,
        { backgroundColor: colors.background },
        voiceMenuExpanded && s.voiceMenuExpanded,
      ]}
      contentContainerStyle={s.content}
      refreshControl={
        <RefreshControl
          refreshing={manualRefreshing}
          onRefresh={refreshManually}
          tintColor={colors.secondaryText}
        />
      }
      ListHeaderComponentStyle={{ marginBottom: miaoRowGap }}
      ListHeaderComponent={
        <View>
          <Text
            style={[
              s.title,
              {
                color: colors.text,
                fontSize: uiFontSize(uiPreferences, fontSizes.size22),
                lineHeight: uiFontSize(uiPreferences, lineHeights.size22),
              },
            ]}
          >
            {textFor(language, '任务实时动态', 'Live task activity')}
          </Text>
          {loadError ? (
            <View style={s.error} accessibilityLiveRegion="polite">
              <WorkspaceState
                palette={colors}
                tone="error"
                title={loadError}
                retryLabel={textFor(
                  language,
                  '重试读取任务',
                  'Retry loading tasks',
                )}
                onRetry={() => {
                  refresh();
                  collaboration.refresh();
                }}
              />
            </View>
          ) : null}
        </View>
      }
      ItemSeparatorComponent={separatorHeight ? renderSeparator : undefined}
      ListEmptyComponent={
        <View style={s.empty} accessibilityLiveRegion="polite">
          {!allLoaded && !loadError ? (
            <WorkspaceState
              palette={colors}
              busy
              title={textFor(language, '正在读取任务…', 'Loading tasks…')}
            />
          ) : !loadError ? (
            <WorkspaceState
              palette={colors}
              title={textFor(
                language,
                '还没有任务动态',
                'No task activity yet',
              )}
              description={textFor(
                language,
                '告诉 Agent 你想做什么，执行进展与成果会留在这里。',
                'Tell an Agent what you want to do. Follow task progress and results here.',
              )}
            />
          ) : null}
        </View>
      }
      ListFooterComponentStyle={{ marginTop: miaoRowGap }}
      ListFooterComponent={
        tasks.length === 30 || collaboration.workspaces.length === 30 ? (
          <Text style={[s.footer, { color: colors.secondaryText }]}>
            {textFor(
              language,
              '分别显示最近 30 项 Agent 任务和历史任务',
              'Showing up to 30 recent Agent tasks and 30 legacy tasks',
            )}
          </Text>
        ) : null
      }
      renderItem={renderRow}
    />
  );
}

const FeedRow = React.memo(function MiaoFeedRowView({
  row,
  gap,
  renderEntry,
}: {
  row: MiaoFeedRow;
  gap: number;
  renderEntry: (entry: MiaoFeedEntry, grid: boolean) => React.ReactNode;
}) {
  return (
    <View testID="miao-feed-row" style={[s.row, { gap }]}>
      {row.entries.map(entry => (
        // Keep card gestures, presses and private detail state with their entry.
        <View key={miaoFeedEntryId(entry)} style={s.cell}>
          {renderEntry(entry, !row.fullWidth)}
        </View>
      ))}
      {!row.fullWidth && row.entries.length === 1 ? (
        <View style={s.cell} />
      ) : null}
    </View>
  );
});

const s = StyleSheet.create({
  screen: { flex: 1 },
  voiceMenuExpanded: { opacity: 0.72 },
  content: {
    flexGrow: 1,
    paddingTop: spaces.space8,
    paddingHorizontal: spaces.space16,
    paddingBottom: miaoFeedTokens.voiceDockClearance,
  },
  title: {
    fontWeight: '700',
    marginBottom: spaces.space4,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  cell: { flex: 1, minWidth: 0 },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spaces.space32,
    gap: spaces.space8,
  },
  error: { padding: workspaceTokens.space.md },
  footer: {
    fontSize: fontSizes.size11,
    textAlign: 'center',
    paddingTop: spaces.space16,
  },
});
