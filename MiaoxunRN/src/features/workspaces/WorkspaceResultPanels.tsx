import React from 'react';
import { Text, View } from 'react-native';
import type { AgentDTO } from '../../models/api';
import {
  type WorkspaceArtifact,
  workspaceArtifactsMatch,
} from '../../models/agentWorkspace';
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
import { MiaoTaskAgent } from '../miao';
import { workspaceStatusLabel } from './workspacePresentation';
import { workspaceDetailStyles as s } from './workspaceDetailStyles';

type Props = {
  workspace: AgentWorkspace;
  agents: AgentDTO[];
  colors: ThemeColors;
  language: Language;
  resultView: (artifact: WorkspaceArtifact, key: string) => React.ReactNode;
};

export function WorkspaceResultPanels({
  workspace,
  agents,
  colors,
  language,
  resultView,
}: Props) {
  return (
    <>
      <Text
        accessibilityRole="header"
        style={[workspaceTokens.typography.title, { color: colors.text }]}
      >
        {textFor(
          language,
          workspace.executionMode === 'direct' ? '任务进展' : '协作进展',
          'Activity',
        )}
      </Text>
      {workspace.steps
        .filter(
          step =>
            step.round === workspace.currentRound &&
            step.capability !== 'workspace.coordinate',
        )
        .map(step => (
          <WorkspacePanel key={step.id} palette={colors}>
            <View style={s.stepHeader}>
              <MiaoTaskAgent
                agentId={step.agentId}
                agent={agents.find(a => a.key === step.agentId)}
                palette={colors}
                language={language}
              />
              <Text
                style={[
                  workspaceTokens.typography.caption,
                  { color: colors.secondaryText },
                ]}
              >
                {workspaceStatusLabel(
                  step.status,
                  language,
                  workspace.executionMode,
                )}
              </Text>
            </View>
            <Text
              style={[workspaceTokens.typography.body, { color: colors.text }]}
            >
              {step.goal}
            </Text>
            {(() => {
              const incoming = step.dependencies
                .map(key => {
                  const dependency = workspace.steps.find(
                    item => item.key === key,
                  );
                  return (
                    dependency &&
                    agents.find(agent => agent.key === dependency.agentId)?.name
                  );
                })
                .filter((name): name is string => Boolean(name));
              const outgoing = workspace.steps
                .filter(item => item.dependencies.includes(step.key))
                .map(
                  item =>
                    agents.find(agent => agent.key === item.agentId)?.name,
                )
                .filter((name): name is string => Boolean(name));
              return incoming.length || outgoing.length ? (
                <Text
                  style={[
                    workspaceTokens.typography.caption,
                    { color: colors.secondaryText },
                  ]}
                >
                  {[
                    incoming.length
                      ? `${textFor(
                          language,
                          '接收',
                          'Receives',
                        )} ${incoming.join('、')}`
                      : '',
                    outgoing.length
                      ? `${textFor(
                          language,
                          '交付给',
                          'Hands off to',
                        )} ${outgoing.join('、')}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null;
            })()}
            {step.summary ? (
              <Text
                style={[
                  workspaceTokens.typography.body,
                  { color: colors.secondaryText },
                ]}
              >
                {workspace.inputRequest?.kind === 'clarification' &&
                step.summary === workspace.inputRequest.question
                  ? textFor(
                      language,
                      '已提出补充问题，见当前待办。',
                      'Requested clarification; see the current action.',
                    )
                  : step.summary}
              </Text>
            ) : null}
            {step.error ? (
              <WorkspaceState
                palette={colors}
                tone="error"
                title={step.error.message}
              />
            ) : null}
            {step.status === 'succeeded' &&
            step.result &&
            (!workspace.result ||
              !workspaceArtifactsMatch(step.result, workspace.result))
              ? resultView(step.result, step.id)
              : null}
          </WorkspacePanel>
        ))}
      {workspace.result ? (
        <WorkspacePanel palette={colors}>
          {resultView(workspace.result, 'final')}
        </WorkspacePanel>
      ) : null}
    </>
  );
}

export function WorkspaceHistoryPanels({
  workspace,
  agents,
  colors,
  language,
  resultView,
  foreground,
  busy,
  historyRound,
  setHistoryRound,
}: Props & {
  foreground: boolean;
  busy: boolean;
  historyRound: number | null;
  setHistoryRound: (round: number | null) => void;
}) {
  return workspace.rounds.length > 1 ? (
    <>
      <Text
        accessibilityRole="header"
        style={[workspaceTokens.typography.title, { color: colors.text }]}
      >
        {textFor(language, '历史轮次', 'Previous rounds')}
      </Text>
      {workspace.rounds
        .slice(0, -1)
        .reverse()
        .map(round => (
          <WorkspacePanel key={round.number} palette={colors}>
            <Text
              style={[workspaceTokens.typography.title, { color: colors.text }]}
            >
              {textFor(
                language,
                `第 ${round.number} 轮`,
                `Round ${round.number}`,
              )}
              {' · '}
              {round.status === 'awaiting_confirmation'
                ? textFor(language, '未保存方案', 'Unsaved proposal')
                : workspaceStatusLabel(
                    round.status,
                    language,
                    workspace.executionMode,
                  )}
            </Text>
            <Text
              style={[workspaceTokens.typography.body, { color: colors.text }]}
            >
              {round.instruction}
            </Text>
            {round.summary ? (
              <Text
                style={[
                  workspaceTokens.typography.body,
                  { color: colors.secondaryText },
                ]}
              >
                {round.summary}
              </Text>
            ) : null}
            {round.result ? (
              <WorkspaceButton
                testID={`workspace-history-round-${round.number}`}
                palette={colors}
                variant="secondary"
                label={
                  historyRound === round.number
                    ? textFor(language, '收起本轮成果', 'Hide this result')
                    : textFor(language, '查看本轮成果', 'View this result')
                }
                disabled={busy || !foreground}
                onPress={() =>
                  setHistoryRound(
                    historyRound === round.number ? null : round.number,
                  )
                }
              />
            ) : null}
            {historyRound === round.number ? (
              <>
                <View style={s.participants}>
                  {[
                    ...new Set(
                      workspace.steps
                        .filter(step => step.round === round.number)
                        .map(step => step.agentId),
                    ),
                  ].map(agentId => (
                    <MiaoTaskAgent
                      key={agentId}
                      agentId={agentId}
                      agent={agents.find(agent => agent.key === agentId)}
                      palette={colors}
                      language={language}
                    />
                  ))}
                </View>
                {round.result
                  ? resultView(round.result, `round-${round.number}`)
                  : null}
              </>
            ) : null}
          </WorkspacePanel>
        ))}
    </>
  ) : null;
}
