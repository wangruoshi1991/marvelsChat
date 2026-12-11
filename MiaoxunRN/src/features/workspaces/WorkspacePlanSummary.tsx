import React from 'react';
import { Text, View } from 'react-native';
import { AgentDTO } from '../../models/api';
import {
  AgentWorkspace,
  workspacePlanSteps,
} from '../../models/agentWorkspace';
import { textFor } from '../../shared/i18n';
import { ThemeColors } from '../../shared/theme';
import { workspaceTokens } from '../../shared/workspaceUi';
import { participantProjection } from '../miao/miaoCardState';
import { MiaoTaskAgent } from '../miao/MiaoTaskAgent';
import { Language } from '../session/sessionTypes';

export function WorkspacePlanSummary({
  workspace,
  agents,
  palette,
  language,
}: {
  workspace: AgentWorkspace;
  agents: AgentDTO[];
  palette: ThemeColors;
  language: Language;
}) {
  const steps = workspacePlanSteps(workspace);
  if (steps.length < 2 || workspace.readAccess) return null;

  const projected = participantProjection({ ...workspace, steps }, agents);
  const byAgent = new Map(projected.map(item => [item.agentId, item.agent]));
  return (
    <View testID="workspace-plan-summary">
      <Text
        accessibilityRole="header"
        style={[workspaceTokens.typography.title, { color: palette.text }]}
      >
        {textFor(
          language,
          `协作规划 · ${steps.length} 步`,
          `Workspace plan · ${steps.length} steps`,
        )}
      </Text>
      {steps.map(step => (
        <MiaoTaskAgent
          key={step.id}
          agentId={step.agentId}
          agent={byAgent.get(step.agentId) ?? undefined}
          palette={palette}
          language={language}
          compact
        />
      ))}
    </View>
  );
}
