import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AgentDTO } from '../../models/api';
import { ThemeColors } from '../../shared/theme';
import {
  fontSizes,
  lineHeights,
  radii,
  spaces,
} from '../../shared/theme/tokens';
import { textFor } from '../../shared/i18n';
import type { Language } from '../../models/language';
import { AgentGlyphAvatar } from '../messages/AgentGlyphAvatar';
export function MiaoTaskAgent({
  agentId,
  agent,
  palette,
  language,
  compact = false,
  size,
  showName = true,
  overlap = false,
  constrainName = false,
  header = false,
  gridHeader = false,
  thumbnail = false,
}: {
  agentId: string;
  agent?: AgentDTO;
  palette: ThemeColors;
  language: Language;
  compact?: boolean;
  /** V20 feed cards use 33px footer avatars; workspace rows keep their 44px size. */
  size?: number;
  /** Feed cards collapse Agent names until the footer disclosure is opened. */
  showName?: boolean;
  /** Apply the V20 footer's compact, overlapping avatar treatment. */
  overlap?: boolean;
  /** Keep expanded footer names inside the card's remaining width. */
  constrainName?: boolean;
  /** PDF cards keep separate named circular avatars in a fixed top row. */
  header?: boolean;
  /** Fit two named avatars beside the menu in a half-width waterfall card. */
  gridHeader?: boolean;
  thumbnail?: boolean;
}) {
  return (
    <View
      style={[
        s.agent,
        compact && s.compact,
        !showName && s.avatarOnly,
        constrainName && showName && s.constrainedName,
        header && s.header,
        header && gridHeader && s.gridHeader,
        thumbnail && s.thumbnail,
        overlap && s.overlap,
      ]}
      testID={`miao-participant-${agentId}`}
    >
      <AgentGlyphAvatar
        agentId={agent ? agentId : ''}
        identity={
          agent?.identity || {
            status: 'unavailable',
            code: 'AGENT_IDENTITY_CONTRACT_ERROR',
            message: 'Agent identity contract unavailable.',
          }
        }
        size={size ?? (compact ? 26 : 44)}
        radius={
          thumbnail ? radii.radius12 : header ? (size ?? 30) / 2 : undefined
        }
      />
      {showName ? (
        <Text
          numberOfLines={2}
          style={[
            s.agentName,
            compact && s.compactName,
            header && !thumbnail && s.headerName,
            { color: palette.secondaryText },
          ]}
        >
          {taskAgentDisplayName(agent, language)}
        </Text>
      ) : null}
    </View>
  );
}

export function taskAgentDisplayName(
  agent: AgentDTO | undefined,
  language: Language,
) {
  return agent?.name || textFor(language, '执行 Agent', 'Task agent');
}

const s = StyleSheet.create({
  agent: { alignItems: 'center', maxWidth: 112, minWidth: 48 },
  avatarOnly: { maxWidth: 32, minWidth: 32, width: 32 },
  constrainedName: { maxWidth: '100%' },
  header: { minWidth: 44, width: 52, maxWidth: 60 },
  gridHeader: { minWidth: 40, width: 40, maxWidth: 40 },
  thumbnail: { width: 104, maxWidth: 104 },
  headerName: {
    fontSize: fontSizes.size10,
    lineHeight: lineHeights.size10,
    marginTop: spaces.space4,
  },
  overlap: {
    marginLeft: -spaces.space12,
    maxWidth: spaces.space32,
    minWidth: spaces.space32,
    width: spaces.space32,
  },
  compact: { flexDirection: 'row', gap: 6, minWidth: 0, maxWidth: '100%' },
  compactName: {
    marginTop: 0,
    textAlign: 'left',
    fontWeight: '400',
    flexShrink: 1,
  },
  agentName: {
    marginTop: spaces.space8,
    fontSize: fontSizes.size12,
    lineHeight: lineHeights.size12,
    fontWeight: '400',
    textAlign: 'center',
  },
});
