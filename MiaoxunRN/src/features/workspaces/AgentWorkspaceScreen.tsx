import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, ScrollView, View } from 'react-native';
import type { AgentDTO } from '../../models/api';
import type { WorkspaceContinuationDraft } from '../../models/workspaceContext';
import type { WorkspaceArtifact } from '../../models/agentWorkspace';
import type { AgentWorkspace } from '../../models/agentWorkspace';
import type { Language } from '../../models/language';
import type { ThemeColors } from '../../shared/theme';
import { agentWorkspaceApi } from '../../services/api/agentWorkspaceApi';
import { createMobileQueryScope } from '../../shared/query/mobileQuerySession';
import { useMobilePolling } from '../../shared/query/useMobilePolling';
import { MiaoxunApiError } from '../../services/api/http';
import { Header } from '../../shared/ui';
import { textFor } from '../../shared/i18n';
import { workspacePalette } from '../../shared/workspacePalette';
import { WorkspaceState } from '../../shared/workspaceUi';
import {
  WorkspaceRecoveryPanels,
  WorkspaceRevisionPanel,
} from './WorkspaceContinuationPanels';
import {
  WorkspaceTaskPanels,
  WorkspaceActionPanels,
} from './WorkspaceTaskPanels';
import {
  WorkspaceResultPanels,
  WorkspaceHistoryPanels,
} from './WorkspaceResultPanels';
import { useWorkspacePreviews } from './useWorkspacePreviews';
import { useWorkspaceSubmission } from './useWorkspaceSubmission';
import { workspaceDetailStyles as s } from './workspaceDetailStyles';

type Props = {
  token: string;
  userId: string;
  workspace: AgentWorkspace;
  agents: AgentDTO[];
  palette: ThemeColors;
  language: Language;
  onClose: () => void;
  onManageAgents: () => void;
  onNewTask: (workspace: AgentWorkspace) => void;
  onOpenSource?: (workspace: AgentWorkspace) => void;
  initialContinuationDraft?: WorkspaceContinuationDraft;
  onContinuationDraftConsumed?: () => void;
};

export function AgentWorkspaceScreen(props: Props) {
  return (
    <WorkspaceScreen
      key={`${props.token}:${props.userId}:${props.workspace.id}`}
      {...props}
    />
  );
}

function WorkspaceScreen({
  token,
  userId,
  workspace: initial,
  agents,
  palette,
  language,
  onClose,
  onManageAgents,
  onNewTask,
  onOpenSource,
  initialContinuationDraft,
  onContinuationDraftConsumed,
}: Props) {
  const colors = workspacePalette(palette);
  const [workspace, setWorkspace] = useState<AgentWorkspace | null>(null);
  const current = useRef<AgentWorkspace | null>(null);
  const [error, setError] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [historyRound, setHistoryRound] = useState<number | null>(null);
  const [reviewed, setReviewed] = useState('');
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive',
  );
  const alive = useRef(true);
  const foregroundRef = useRef(foreground);
  const pending = useRef(false);
  const sequence = useRef(0);
  const mediaSequence = useRef(0);
  const {
    closeMedia,
    setPreview,
    resultView,
    reviewKey,
    previews,
    refreshText,
  } = useWorkspacePreviews({
    token,
    initial,
    workspace,
    current,
    alive,
    foregroundRef,
    foreground,
    mediaSequence,
    colors,
    language,
    setDecisionError,
    setReviewed,
  });

  const accept = useCallback((next: AgentWorkspace) => {
    if (!current.current || next.revision >= current.current.revision) {
      current.current = next;
      setWorkspace(next);
    }
  }, []);
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!alive.current || !foregroundRef.current || pending.current) return;
      const seq = ++sequence.current;
      try {
        const next = await agentWorkspaceApi.get(token, initial.id, signal);
        if (
          signal.aborted ||
          !alive.current ||
          !foregroundRef.current ||
          sequence.current !== seq
        )
          return;
        accept(next);
        setError('');
      } catch (issue) {
        if (signal.aborted || !alive.current || sequence.current !== seq)
          return;
        if (
          issue instanceof MiaoxunApiError &&
          [401, 403, 404].includes(issue.status || 0)
        ) {
          current.current = null;
          setWorkspace(null);
          setPreview(null);
          closeMedia();
          setReviewed('');
        }
        setError(issue instanceof Error ? issue.message : '无法读取协作进展。');
      }
    },
    [accept, closeMedia, initial.id, token, setPreview],
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      sequence.current += 1;
      mediaSequence.current += 1;
    };
  }, []);

  const submission = useWorkspaceSubmission({
    token,
    userId,
    workspaceId: initial.id,
    workspace,
    current,
    alive,
    foregroundRef,
    foreground,
    pending,
    sequence,
    reviewed,
    setReviewed,
    setDecisionError,
    accept,
    refresh,
    initialContinuationDraft,
    onContinuationDraftConsumed,
  });

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      foregroundRef.current = state === 'active';
      setForeground(state === 'active');
      if (state !== 'active') {
        sequence.current += 1;
        setReviewed('');
        closeMedia();
      }
    });
    return () => sub.remove();
  }, [closeMedia]);
  const queryScope = useMemo(createMobileQueryScope, [token]);
  const polling = useMobilePolling({
    queryKey: ['workspaces', 'detail', initial.id, queryScope],
    enabled: Boolean(token && foreground),
    intervalMs: 3000,
    run: load,
  });
  function refresh() {
    return polling.refresh({ cancelInFlight: true });
  }
  const panelProps = { colors, language, foreground, submission };
  const resultProps = {
    colors,
    language,
    agents,
    resultView: (artifact: WorkspaceArtifact, key: string) =>
      resultView(artifact, key, submission.busy),
  };
  return (
    <View style={[s.screen, { backgroundColor: colors.background }]}>
      <Header
        palette={colors}
        title={
          initial.executionMode === 'direct'
            ? textFor(language, 'Agent 任务', 'Agent task')
            : textFor(language, '协作工作空间', 'Agent workspace')
        }
        onBack={onClose}
      />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
      >
        {error ? (
          <WorkspaceState
            palette={colors}
            tone="error"
            title={error}
            onRetry={refresh}
            retryLabel={textFor(language, '刷新进展', 'Refresh')}
          />
        ) : null}
        {!workspace && !error ? (
          <WorkspaceState
            palette={colors}
            busy
            title={textFor(language, '正在读取协作进展…', 'Loading workspace…')}
          />
        ) : null}
        <WorkspaceRecoveryPanels
          {...panelProps}
          workspace={workspace}
          onManageAgents={onManageAgents}
        />
        {workspace ? (
          <>
            <WorkspaceTaskPanels
              {...panelProps}
              workspace={workspace}
              token={token}
              agents={agents}
              onNewTask={onNewTask}
              onOpenSource={onOpenSource}
              onManageAgents={onManageAgents}
            />
            <WorkspaceResultPanels {...resultProps} workspace={workspace} />
            <WorkspaceRevisionPanel {...panelProps} workspace={workspace} />
            <WorkspaceHistoryPanels
              {...resultProps}
              workspace={workspace}
              foreground={foreground}
              busy={submission.busy}
              historyRound={historyRound}
              setHistoryRound={setHistoryRound}
            />
            <WorkspaceActionPanels
              {...panelProps}
              workspace={workspace}
              agents={agents}
              onNewTask={onNewTask}
              decisionError={decisionError}
              reviewKey={reviewKey}
              reviewed={reviewed}
              onRefresh={() => {
                refreshText();
                refresh();
              }}
            />
          </>
        ) : null}
      </ScrollView>
      {previews}
    </View>
  );
}
