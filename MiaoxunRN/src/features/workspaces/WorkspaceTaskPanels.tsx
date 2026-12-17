import React from 'react';
import { Text, TextInput, View } from 'react-native';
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
import type { AgentDTO } from '../../models/api';
import { ContextReference } from '../ai';
import { agentScopeListLabel } from '../agents/public';
import { workspaceStatusLabel } from './workspacePresentation';
import { WorkspacePlanSummary } from './WorkspacePlanSummary';

type Props = {
  token: string;
  workspace: AgentWorkspace;
  agents: AgentDTO[];
  colors: ThemeColors;
  language: Language;
  foreground: boolean;
  submission: WorkspaceSubmissionState;
  onNewTask: (workspace: AgentWorkspace) => void;
};

export function WorkspaceTaskPanels({
  token,
  workspace,
  agents,
  colors,
  language,
  foreground,
  submission,
  onNewTask,
  onManageAgents,
  onOpenSource,
}: Props & {
  onManageAgents: () => void;
  onOpenSource?: (workspace: AgentWorkspace) => void;
}) {
  const { busy, reply, setReply, decide } = submission;
  return (
    <>
      <WorkspacePanel palette={colors}>
        <Text
          style={[
            workspaceTokens.typography.caption,
            { color: colors.secondaryText },
          ]}
        >
          {textFor(
            language,
            `第 ${workspace.currentRound} 轮`,
            `Round ${workspace.currentRound}`,
          )}
        </Text>
        <Text
          style={[workspaceTokens.typography.heading, { color: colors.text }]}
        >
          {workspace.goal}
        </Text>
        {workspace.currentRound > 1 ? (
          <Text
            testID="workspace-current-instruction"
            style={[workspaceTokens.typography.body, { color: colors.text }]}
          >
            {workspace.rounds[workspace.currentRound - 1].instruction}
          </Text>
        ) : null}
        <ContextReference
          references={workspace.contextRefs}
          palette={colors}
          language={language}
          token={token}
        />
        {workspace.origin ? (
          <View style={s.origin}>
            <Text style={{ color: colors.secondaryText }}>
              {textFor(
                language,
                '来自专业 Agent 会话：',
                'From Agent conversation: ',
              )}
              {agents.find(agent => agent.key === workspace.origin?.agentId)
                ?.name || workspace.origin.agentId}
            </Text>
            {onOpenSource ? (
              <WorkspaceButton
                testID="workspace-open-source"
                palette={colors}
                variant="secondary"
                label={textFor(
                  language,
                  '返回原会话',
                  'Open original conversation',
                )}
                disabled={busy || !foreground}
                onPress={() => onOpenSource(workspace)}
              />
            ) : null}
            {workspace.origin.capability === 'media.select' &&
            !workspace.allowedActions.includes('continue') ? (
              <Text style={{ color: colors.secondaryText }}>
                {textFor(
                  language,
                  '继续修改选材尚未接入，可返回原会话提出新的选材需求。',
                  'Revising a media selection is not supported yet; request a new selection in the original conversation.',
                )}
              </Text>
            ) : null}
          </View>
        ) : null}
        <Text
          accessibilityLiveRegion="polite"
          style={[
            workspaceTokens.typography.title,
            { color: workspace.error ? colors.rose : colors.text },
          ]}
        >
          {workspace.inputRequest?.kind === 'agent_access'
            ? textFor(language, '需要处理授权', 'Agent access required')
            : workspaceStatusLabel(
                workspace.status,
                language,
                workspace.executionMode,
              )}
        </Text>
        {workspace.readAccess ? (
          <WorkspaceState
            palette={colors}
            tone="error"
            title={textFor(
              language,
              '文件内容不可用',
              'File content unavailable',
            )}
          />
        ) : null}
        {workspace.summary ? (
          <Text
            style={[workspaceTokens.typography.body, { color: colors.text }]}
          >
            {workspace.summary}
          </Text>
        ) : null}
        {workspace.error ? (
          <WorkspaceState
            palette={colors}
            tone="error"
            title={workspace.error.message}
          />
        ) : null}
      </WorkspacePanel>
      {workspace.inputRequest?.kind === 'agent_access' ? (
        <WorkspacePanel palette={colors}>
          <Text
            accessibilityRole="header"
            style={[workspaceTokens.typography.title, { color: colors.text }]}
          >
            {textFor(language, '当前待办', 'Action required')}
          </Text>
          <Text
            style={[workspaceTokens.typography.body, { color: colors.text }]}
          >
            {workspace.inputRequest.question}
          </Text>
          {workspace.inputRequest.requirements.map(requirement => (
            <Text
              key={`${requirement.agentId}:${requirement.capability}`}
              style={[
                workspaceTokens.typography.caption,
                { color: colors.secondaryText },
              ]}
            >
              {requirement.agentName} ·{' '}
              {agentScopeListLabel(requirement.requiredScopes, language)}
            </Text>
          ))}
          {workspace.inputRequest.nextAction ===
          'manage_agents_then_restart' ? (
            <WorkspaceButton
              testID="workspace-manage-access"
              palette={colors}
              label={textFor(language, '前往我的 Agent', 'Manage my agents')}
              disabled={busy || !foreground}
              onPress={onManageAgents}
            />
          ) : null}
          <WorkspaceButton
            testID="workspace-new-task"
            palette={colors}
            variant="secondary"
            label={textFor(
              language,
              '以此目标准备新任务',
              'Prepare a new task with this goal',
            )}
            disabled={busy || !foreground}
            onPress={() => onNewTask(workspace)}
          />
          <Text
            style={[
              workspaceTokens.typography.caption,
              { color: colors.secondaryText },
            ]}
          >
            {textFor(
              language,
              '将保留目标、已补充的要求和引用，先打开草稿，不会自动执行。',
              'The draft retains your goal, follow-ups and references. Nothing runs until you submit it.',
            )}
          </Text>
        </WorkspacePanel>
      ) : null}
      {workspace.inputRequest?.kind === 'clarification' &&
      workspace.allowedActions.includes('reply') ? (
        <WorkspacePanel palette={colors}>
          <Text
            style={[workspaceTokens.typography.title, { color: colors.text }]}
          >
            {workspace.question}
          </Text>
          <TextInput
            testID="workspace-reply-input"
            accessibilityLabel={textFor(
              language,
              '补充需求',
              'Additional information',
            )}
            value={reply}
            onChangeText={setReply}
            multiline
            maxLength={2000}
            editable={!busy && foreground}
            style={[
              s.input,
              { color: colors.text, borderColor: colors.border },
            ]}
          />
          <WorkspaceButton
            testID="workspace-reply"
            palette={colors}
            label={textFor(language, '提交补充并继续', 'Reply and continue')}
            disabled={!reply.trim() || busy || !foreground}
            onPress={() => decide('reply')}
          />
        </WorkspacePanel>
      ) : null}
    </>
  );
}

export function WorkspaceActionPanels({
  workspace,
  agents,
  colors,
  language,
  foreground,
  submission,
  onNewTask,
  decisionError,
  reviewKey,
  reviewed,
  onRefresh,
}: Omit<Props, 'token'> & {
  decisionError: string;
  reviewKey: string;
  reviewed: string;
  onRefresh: () => void;
}) {
  const { busy, decide, continuationStorage, continuationUnknown } = submission;
  return (
    <>
      {workspace.status === 'awaiting_plan_confirmation' &&
      !workspace.readAccess ? (
        <WorkspacePanel palette={colors}>
          <WorkspacePlanSummary
            workspace={workspace}
            agents={agents}
            palette={colors}
            language={language}
            busy={busy}
            disabled={!foreground}
            onConfirm={() => decide('approve_plan')}
          />
        </WorkspacePanel>
      ) : null}
      {workspace.status === 'awaiting_confirmation' ? (
        <Text
          style={[
            workspaceTokens.typography.body,
            { color: colors.secondaryText },
          ]}
        >
          {textFor(
            language,
            '完整预览页面后再确认保存，仅自己可见。',
            'Review the full page before saving it privately.',
          )}
        </Text>
      ) : null}
      {decisionError ? (
        <WorkspaceState palette={colors} title={decisionError} tone="error" />
      ) : null}
      {workspace.allowedActions.includes('confirm') ? (
        <WorkspaceButton
          testID="workspace-confirm"
          palette={colors}
          label={textFor(language, '确认保存页面', 'Save page')}
          disabled={busy || !foreground || !reviewKey || reviewed !== reviewKey}
          busy={busy}
          onPress={() => decide('confirm')}
        />
      ) : null}
      {workspace.allowedActions.includes('reject') ? (
        <WorkspaceButton
          palette={colors}
          variant="secondary"
          label={textFor(language, '不保存此方案', 'Discard proposal')}
          disabled={busy || !foreground}
          onPress={() => decide('reject')}
        />
      ) : null}
      {workspace.allowedActions.includes('cancel') ? (
        <WorkspaceButton
          testID="workspace-cancel"
          palette={colors}
          variant="secondary"
          label={textFor(
            language,
            workspace.executionMode === 'direct' ? '取消任务' : '取消协作',
            'Cancel task',
          )}
          disabled={busy || !foreground}
          busy={busy}
          onPress={() => decide('cancel')}
        />
      ) : null}
      {workspace.executionMode === 'direct' &&
      workspace.origin &&
      ['succeeded', 'failed', 'interrupted', 'cancelled'].includes(
        workspace.status,
      ) &&
      !workspace.allowedActions.includes('continue') ? (
        <WorkspacePanel palette={colors}>
          <WorkspaceButton
            testID="workspace-new-task"
            palette={colors}
            variant="secondary"
            label={textFor(
              language,
              '以此目标准备新任务',
              'Prepare a new task with this goal',
            )}
            disabled={
              busy ||
              !foreground ||
              continuationStorage !== 'ready' ||
              continuationUnknown
            }
            onPress={() => onNewTask(workspace)}
          />
          <Text
            style={[
              workspaceTokens.typography.caption,
              { color: colors.secondaryText },
            ]}
          >
            {textFor(
              language,
              '回到原专业 Agent 会话编辑草稿，保留目标、历轮修改要求和引用；确认发送后才会处理。',
              'Edit a draft in the original Agent conversation, retaining the goal, revision instructions and references. It is processed only after you send it.',
            )}
          </Text>
        </WorkspacePanel>
      ) : null}
      <WorkspaceButton
        palette={colors}
        variant="ghost"
        label={textFor(
          language,
          workspace.executionMode === 'direct'
            ? '刷新任务进展'
            : '刷新协作进展',
          'Refresh task',
        )}
        disabled={busy || !foreground}
        onPress={onRefresh}
      />
    </>
  );
}
