import React from 'react';
import { Text, TextInput } from 'react-native';
import type { AgentWorkspace } from '../../models/agentWorkspace';
import type { Language } from '../../models/language';
import type { ThemeColors } from '../../shared/theme';
import { textFor } from '../../shared/i18n';
import {
  WorkspaceButton,
  WorkspacePanel,
  WorkspaceState,
  workspaceTokens,
} from '../../shared/workspaceUi';
import type { WorkspaceSubmissionState } from './useWorkspaceSubmission';
import { workspaceDetailStyles as s } from './workspaceDetailStyles';
import { sameWorkspaceContext } from '../../models/workspaceContext';

type Props = {
  colors: ThemeColors;
  language: Language;
  foreground: boolean;
  submission: WorkspaceSubmissionState;
};

export function WorkspaceRecoveryPanels({
  colors,
  language,
  foreground,
  submission,
  workspace,
  onManageAgents,
}: Props & {
  workspace: AgentWorkspace | null;
  onManageAgents: () => void;
}) {
  const {
    busy,
    continuationStorage,
    continuationStorageError,
    retryStorage,
    incomingDraft,
    continuationUnknown,
    continuationOpen,
    acceptIncomingDraft,
    pendingAttempt,
    continuationAccessIssue,
    continueWorkspace,
  } = submission;
  return (
    <>
      {continuationStorage === 'loading' ? (
        <WorkspaceState
          palette={colors}
          busy
          title={textFor(
            language,
            '正在读取修改提交记录…',
            'Loading pending revision…',
          )}
        />
      ) : null}
      {continuationStorageError ? (
        <WorkspacePanel palette={colors}>
          <WorkspaceState
            palette={colors}
            tone="error"
            title={continuationStorageError}
          />
          <WorkspaceButton
            testID="workspace-continue-storage-retry"
            palette={colors}
            label={textFor(
              language,
              '重试读取修改记录',
              'Retry revision recovery',
            )}
            disabled={busy || !foreground || continuationStorage === 'loading'}
            onPress={retryStorage}
          />
        </WorkspacePanel>
      ) : null}
      {incomingDraft ? (
        <WorkspacePanel palette={colors}>
          <Text
            style={[workspaceTokens.typography.title, { color: colors.text }]}
          >
            {textFor(
              language,
              '从管家带来的修改草稿',
              'Revision draft from Butler',
            )}
          </Text>
          <Text selectable style={{ color: colors.text }}>
            {incomingDraft.text}
          </Text>
          <Text style={{ color: colors.secondaryText }}>
            {textFor(
              language,
              continuationUnknown
                ? '请先核对原修改提交。新草稿已保留，不会覆盖原请求。'
                : '新草稿已保留，不会覆盖本页已有编辑。',
              continuationUnknown
                ? 'Check the original submission first. This new draft will not replace it.'
                : 'The new draft is retained without replacing edits on this page.',
            )}
          </Text>
          {continuationOpen && !continuationUnknown ? (
            <WorkspaceButton
              testID="workspace-continue-load-incoming"
              palette={colors}
              variant="secondary"
              label={textFor(
                language,
                '用管家草稿替换本页编辑',
                'Replace these edits with the Butler draft',
              )}
              disabled={
                busy ||
                !foreground ||
                !workspace ||
                continuationStorage !== 'ready'
              }
              onPress={acceptIncomingDraft}
            />
          ) : null}
        </WorkspacePanel>
      ) : null}
      {continuationUnknown && pendingAttempt ? (
        <WorkspacePanel palette={colors}>
          <Text
            accessibilityLiveRegion="polite"
            style={[workspaceTokens.typography.title, { color: colors.text }]}
          >
            {textFor(
              language,
              '修改请求结果待确认',
              'Revision outcome is unconfirmed',
            )}
          </Text>
          <Text
            style={[
              workspaceTokens.typography.body,
              { color: colors.secondaryText },
            ]}
          >
            {textFor(
              language,
              '请先核对本次提交。核对会使用原请求，已接收的修改不会再次执行。',
              'Check this submission before editing again. The original request is reused; an accepted revision will not run twice.',
            )}
          </Text>
          <Text
            style={[workspaceTokens.typography.body, { color: colors.text }]}
          >
            {pendingAttempt.text}
          </Text>
          {continuationAccessIssue ? (
            <>
              <Text
                style={[
                  workspaceTokens.typography.body,
                  { color: colors.secondaryText },
                ]}
              >
                {textFor(
                  language,
                  '请检查当前账号及 Agent 授权，再核对原提交。修改记录会保留，核对继续使用原请求。',
                  'Check your account and agent access before checking the original submission. Its request remains saved.',
                )}
              </Text>
              <WorkspaceButton
                testID="workspace-continue-manage-access"
                palette={colors}
                variant="secondary"
                label={textFor(language, '前往我的 Agent', 'Manage my agents')}
                disabled={busy || !foreground}
                onPress={onManageAgents}
              />
            </>
          ) : null}
          <WorkspaceButton
            testID="workspace-continue-recover"
            palette={colors}
            label={textFor(language, '核对提交结果', 'Check submission result')}
            disabled={busy || !foreground || continuationStorage !== 'ready'}
            busy={busy}
            onPress={() => continueWorkspace(true)}
          />
        </WorkspacePanel>
      ) : null}
    </>
  );
}

export function WorkspaceRevisionPanel({
  colors,
  language,
  foreground,
  submission,
  workspace,
}: Props & { workspace: AgentWorkspace }) {
  const {
    busy,
    continuationStorage,
    continuationUnknown,
    continuationBase,
    continuationOpen,
    continuationConflictRevision,
    continuation,
    acceptCurrentResult,
    editContinuation,
    continueWorkspace,
    openContinuation,
  } = submission;
  return !workspace.readAccess &&
    continuationStorage === 'ready' &&
    !continuationUnknown &&
    (workspace.allowedActions.includes('continue') || continuationBase) ? (
    <WorkspacePanel palette={colors}>
      {continuationOpen ? (
        <>
          <Text
            style={[workspaceTokens.typography.title, { color: colors.text }]}
          >
            {textFor(language, '继续修改当前成果', 'Revise the current result')}
          </Text>
          <Text
            style={[
              workspaceTokens.typography.caption,
              { color: colors.secondaryText },
            ]}
          >
            {textFor(
              language,
              `修改基准为第 ${
                continuationBase?.currentRound || workspace.currentRound
              } 轮；当前任务为第 ${
                workspace.currentRound
              } 轮。历史成果会保留。`,
              `Revision base: round ${
                continuationBase?.currentRound || workspace.currentRound
              }; current task: round ${
                workspace.currentRound
              }. Previous results are retained.`,
            )}
          </Text>
          {continuationBase &&
          !sameWorkspaceContext(continuationBase, workspace) ? (
            <>
              <WorkspaceState
                palette={colors}
                tone="error"
                title={textFor(
                  language,
                  '任务版本已变化，带来的修改原文已保留。请查看当前成果，再明确确认以当前版本修改；现在不会执行。',
                  'The task version changed. Your revision text is retained. Review the current result, then explicitly use its current version. Nothing has run.',
                )}
              />
              <WorkspaceButton
                testID="workspace-continue-accept-current"
                palette={colors}
                variant="secondary"
                label={textFor(
                  language,
                  '已核对，使用当前成果修改',
                  'Reviewed; revise the current result',
                )}
                disabled={
                  busy ||
                  !foreground ||
                  !workspace.allowedActions.includes('continue')
                }
                onPress={acceptCurrentResult}
              />
            </>
          ) : null}
          {!workspace.allowedActions.includes('continue') ? (
            <WorkspaceState
              palette={colors}
              title={textFor(
                language,
                '当前任务状态暂不允许继续修改，原文已保留。请先查看任务进展。',
                'The task cannot be revised in its current state. Your text is retained. Check its progress first.',
              )}
            />
          ) : null}
          <TextInput
            testID="workspace-continue-input"
            accessibilityLabel={textFor(
              language,
              '修改要求',
              'Revision instructions',
            )}
            value={continuation}
            onChangeText={editContinuation}
            multiline
            maxLength={2000}
            editable={!busy && foreground}
            style={[
              s.input,
              { color: colors.text, borderColor: colors.border },
            ]}
          />
          <WorkspaceButton
            testID="workspace-continue-submit"
            palette={colors}
            label={textFor(language, '提交修改并继续', 'Submit revision')}
            disabled={
              !continuation.trim() ||
              !workspace.allowedActions.includes('continue') ||
              Boolean(
                continuationBase &&
                  !sameWorkspaceContext(continuationBase, workspace),
              ) ||
              busy ||
              !foreground ||
              continuationConflictRevision === workspace.revision
            }
            busy={busy}
            onPress={() => continueWorkspace()}
          />
        </>
      ) : (
        <WorkspaceButton
          testID="workspace-continue"
          palette={colors}
          variant="secondary"
          label={textFor(language, '继续修改', 'Continue editing')}
          disabled={busy || !foreground}
          onPress={openContinuation}
        />
      )}
    </WorkspacePanel>
  ) : null;
}
