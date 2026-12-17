import React from 'react';
import {
  type GestureResponderEvent,
  Pressable,
  Text,
  View,
} from 'react-native';
import { Megaphone } from 'lucide-react-native';
import type { Language } from '../../../models/language';
import type { UIPreferences } from '../../../models/uiPreferences';
import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import { uiFontSize } from '../../ui';
import { threadListStyles as s } from './threadListStyles';
import type { ThreadRowModel } from './threadRowModel';

export function ThreadRowPreview({
  thread,
  active,
  language,
  palette,
  xunTheme,
  uiPreferences,
  mentionLabel,
  mentionHint,
  announcementLabel,
  openMention,
  openAnnouncement,
  reserveBadgeSpace,
  children,
}: {
  thread: ThreadRowModel;
  active: boolean;
  language: Language;
  palette: ThemeColors;
  xunTheme: boolean;
  uiPreferences?: UIPreferences;
  mentionLabel: string;
  mentionHint: string;
  announcementLabel: string;
  openMention?: (event: GestureResponderEvent) => void;
  openAnnouncement?: (event: GestureResponderEvent) => void;
  reserveBadgeSpace: boolean;
  children: React.ReactNode;
}) {
  const combinedPreviewActions = Boolean(openMention && openAnnouncement);
  const previewStyle = [
    s.preview,
    xunTheme && s.xunPreview,
    {
      color: palette.secondaryText,
      fontSize: uiFontSize(uiPreferences, 12),
    },
  ];

  return (
    <View
      testID={`conversation-preview-${thread.stableId}`}
      style={[
        s.previewLine,
        combinedPreviewActions && s.combinedPreviewLine,
        xunTheme && (openMention || openAnnouncement) && s.previewWithActions,
        reserveBadgeSpace && s.xunUnreadPreview,
      ]}
    >
      {openMention ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mentionLabel}
          accessibilityHint={mentionHint}
          testID={`conversation-mention-${thread.stableId}`}
          disabled={!active}
          onPress={openMention}
          style={({ pressed }) => [
            s.previewAction,
            combinedPreviewActions && s.combinedPreviewAction,
            pressed && s.pressedPreviewAction,
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              s.mention,
              {
                color: palette.text,
                fontSize: uiFontSize(uiPreferences, 12),
              },
            ]}
          >
            {mentionLabel}
          </Text>
        </Pressable>
      ) : null}
      {openAnnouncement ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={announcementLabel}
          disabled={!active}
          testID={`conversation-announcement-${thread.stableId}`}
          onPress={openAnnouncement}
          style={({ pressed }) => [
            s.previewAction,
            combinedPreviewActions && s.combinedPreviewAction,
            s.announcementAction,
            pressed && s.pressedPreviewAction,
          ]}
        >
          <Megaphone accessible={false} size={13} color={palette.text} />
          <Text
            numberOfLines={1}
            style={[
              s.mention,
              s.announcementLabel,
              {
                color: palette.text,
                fontSize: uiFontSize(uiPreferences, 12),
              },
            ]}
          >
            {textFor(language, '群公告更新', 'Announcement')}
          </Text>
        </Pressable>
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          previewStyle,
          s.previewSummary,
          combinedPreviewActions && s.combinedPreviewSummary,
        ]}
      >
        {thread.mention && !openMention ? (
          <Text
            testID={`conversation-mention-${thread.stableId}`}
            style={[s.mention, { color: palette.text }]}
          >
            {mentionLabel}
            {' · '}
          </Text>
        ) : null}
        {thread.preview}
      </Text>
      {children}
    </View>
  );
}
