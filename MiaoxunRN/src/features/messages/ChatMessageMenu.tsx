import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  Captions,
  ChevronLeft,
  Copy,
  Download,
  Ellipsis,
  Eye,
  FileText,
  Flag,
  Forward,
  Languages,
  ListChecks,
  Pin,
  PinOff,
  RefreshCw,
  Share2,
  ShieldOff,
  Trash2,
  Undo2,
} from 'lucide-react-native';

import { textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { Popover } from '../../shared/overlay/OverlayHost';
import { isLightPalette, ThemeColors } from '../../shared/theme';
import { MessageInlineAction, type IconComponent } from '../../shared/ui';
import type { ChatMessage } from '../session';
import type { Language } from '../../models/language';
import type { ChatAttachmentDTO } from '../../models/api';
import { chatVoiceMessageContent } from '../../services/chatVoiceAudio';
import { isChatLocationAttachment } from '../../services/chatLocation';
import {
  messageMenuHeight,
  messageMenuMinimumTargetSize,
  scaledMessageMenuHeight,
} from './messageMenuGeometry';

type MenuAction = {
  icon: IconComponent;
  title: string;
  onPress: () => void;
  danger?: boolean;
};

const actionGap = 2;
const actionPadding = 4;
const overflowPadding = 3;

export function ChatMessageMenu({
  palette,
  language,
  selectedMessage,
  position,
  arrowLeft,
  canRecall,
  onClose,
  attachmentId,
  onReply,
  onDeleteMessage,
  onRecallMessage,
  onModerateRecall,
  pinAction,
  onGroupPin,
  onActionMessage,
  onViewAttachments,
  onPreviewAttachment,
  onSaveAttachment,
  onShare,
  onForward,
  onReport,
  onSelectMessages,
  onTranslate,
  onTranscribe,
  translationVisible = false,
  transcriptionVisible = false,
}: {
  palette: ThemeColors;
  language: Language;
  selectedMessage: ChatMessage;
  position: {
    x: number;
    y: number;
    isMine: boolean;
    arrowPlacement: 'top' | 'bottom';
    anchored?: boolean;
    menuWidth?: number;
    height?: number;
    viewportHeight?: number;
    anchorSpace?: number;
    fontScale?: number;
  };
  arrowLeft: number;
  canRecall: boolean;
  onClose: () => void;
  attachmentId?: string;
  onReply: (message: ChatMessage) => void;
  onDeleteMessage: (messageId: string) => void;
  onRecallMessage: (messageId: string) => void | Promise<void>;
  onModerateRecall?: (message: ChatMessage) => void;
  pinAction?: 'set' | 'clear';
  onGroupPin?: (message: ChatMessage) => void;
  onActionMessage: (message: string) => void;
  onViewAttachments?: (message: ChatMessage, attachmentId?: string) => void;
  onPreviewAttachment?: (attachment: ChatAttachmentDTO) => void;
  onSaveAttachment?: (attachment: ChatAttachmentDTO) => void;
  onShare?: (message: ChatMessage) => void;
  onForward?: (message: ChatMessage) => void;
  onReport?: (message: ChatMessage) => void;
  onSelectMessages?: (message: ChatMessage) => void;
  onTranslate?: (message: ChatMessage) => void;
  onTranscribe?: (message: ChatMessage) => void;
  translationVisible?: boolean;
  transcriptionVisible?: boolean;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const hasText =
    selectedMessage.content.trim().length > 0 &&
    selectedMessage.content !== chatVoiceMessageContent &&
    !(
      ['[位置]', '[Location]'].includes(selectedMessage.content.trim()) &&
      Array.isArray(selectedMessage.metadata?.attachments) &&
      selectedMessage.metadata.attachments.some(isChatLocationAttachment)
    );
  const isFailed = selectedMessage.localStatus === 'failed';
  const attachments =
    !selectedMessage.deletedAt &&
    !selectedMessage.recalledAt &&
    !isFailed &&
    Array.isArray(selectedMessage.metadata?.attachments)
      ? selectedMessage.metadata.attachments.filter(
          (attachment): attachment is ChatAttachmentDTO =>
            Boolean(attachment && typeof attachment === 'object'),
        )
      : [];
  const targetAttachments = attachmentId
    ? attachments.filter(item => item.id === attachmentId)
    : attachments;
  const imageAttachment = targetAttachments.find(item => item.kind === 'image');
  const fileAttachment = targetAttachments.find(item => item.kind === 'file');
  const canReply =
    !isFailed && !selectedMessage.deletedAt && !selectedMessage.recalledAt;
  const hasVoice = targetAttachments.some(item => item.kind === 'audio');
  const run = (action: (message: ChatMessage) => void) => {
    onClose();
    action(selectedMessage);
  };
  const actionScope = JSON.stringify([selectedMessage.id, attachmentId]);
  const [expandedScope, setExpandedScope] = useState<string>();
  const toolbarRef = useRef<ScrollView>(null);
  const primaryActions: MenuAction[] = [];
  const secondaryActions: MenuAction[] = [];
  if (canReply) {
    primaryActions.push({
      icon: Undo2,
      title: t('回复', 'Reply'),
      onPress: () => {
        onReply(selectedMessage);
        onClose();
      },
    });
    if (hasText) {
      primaryActions.push({
        icon: Copy,
        title: t('复制', 'Copy'),
        onPress: () => {
          Clipboard.setString(selectedMessage.content);
          onActionMessage(t('消息已复制', 'Message copied'));
          onClose();
        },
      });
    }
    if (onForward)
      primaryActions.push({
        icon: Forward,
        title: t('转发', 'Forward'),
        onPress: () => run(onForward),
      });
  }
  if (onSelectMessages)
    primaryActions.push({
      icon: ListChecks,
      title: t('多选', 'Select'),
      onPress: () => run(onSelectMessages),
    });
  primaryActions.push({
    icon: Trash2,
    title: t('删除', 'Delete'),
    danger: true,
    onPress: () => {
      onClose();
      onDeleteMessage(selectedMessage.id);
    },
  });
  if (canReply && canRecall)
    secondaryActions.push({
      icon: RefreshCw,
      title: t('撤回', 'Recall'),
      danger: true,
      onPress: () => {
        onClose();
        Promise.resolve(onRecallMessage(selectedMessage.id)).catch(error => {
          onActionMessage(
            error instanceof Error
              ? error.message
              : t('撤回失败', 'Recall failed'),
          );
        });
      },
    });
  if (canReply && pinAction && onGroupPin)
    secondaryActions.push({
      icon: pinAction === 'clear' ? PinOff : Pin,
      title:
        pinAction === 'clear' ? t('取消置顶', 'Unpin') : t('置顶消息', 'Pin'),
      onPress: () => run(onGroupPin),
    });
  if (canReply && onModerateRecall)
    secondaryActions.push({
      icon: ShieldOff,
      title: t('管理撤回', 'Moderator recall'),
      danger: true,
      onPress: () => run(onModerateRecall),
    });
  if (imageAttachment && onViewAttachments)
    secondaryActions.push({
      icon: Eye,
      title: t('查看图片', 'View images'),
      onPress: () => {
        onViewAttachments(selectedMessage, imageAttachment.id);
        onClose();
      },
    });
  if (imageAttachment && onSaveAttachment)
    secondaryActions.push({
      icon: Download,
      title: t('保存图片', 'Save image'),
      onPress: () => {
        onSaveAttachment(imageAttachment);
        onClose();
      },
    });
  if (fileAttachment && onPreviewAttachment)
    secondaryActions.push({
      icon: FileText,
      title: t('预览文件', 'Preview file'),
      onPress: () => {
        onPreviewAttachment(fileAttachment);
        onClose();
      },
    });
  if (canReply && hasText && onTranslate)
    secondaryActions.push({
      icon: Languages,
      title: translationVisible
        ? t('收起译文', 'Hide translation')
        : t('翻译', 'Translate'),
      onPress: () => run(onTranslate),
    });
  if (canReply && hasVoice && onTranscribe)
    secondaryActions.push({
      icon: Captions,
      title: transcriptionVisible
        ? t('收起转写', 'Hide transcription')
        : t('转文字', 'Transcribe'),
      onPress: () => run(onTranscribe),
    });
  if (canReply && hasText && onShare)
    secondaryActions.push({
      icon: Share2,
      title: t('分享', 'Share'),
      onPress: () => run(onShare),
    });
  if (canReply && !position.isMine && !selectedMessage.localStatus && onReport)
    secondaryActions.push({
      icon: Flag,
      title: t('举报', 'Report'),
      onPress: () => run(onReport),
    });
  const menuWidth = position.menuWidth ?? 320;
  const fontScale = position.fontScale ?? 1;
  const menuHeight = position.height ?? scaledMessageMenuHeight(fontScale);
  const verticalInset = Math.max(
    0,
    (menuHeight - messageMenuMinimumTargetSize - 2) / 2,
  );
  const verticalPadding = Math.min(actionPadding, verticalInset);
  const overflowMargin = Math.min(6, verticalInset);
  const rowSpace =
    menuHeight - 2 - Math.max(verticalPadding, overflowMargin) * 2;
  const twoLines = Math.ceil(15 * fontScale) * 2;
  const compactRow = rowSpace < twoLines + 27;
  const rowLabelLines = rowSpace < twoLines + 8 ? 1 : 2;
  const minimumActionWidth = Math.ceil(
    compactRow ? 72 + (fontScale - 1) * 40 : 56 + (fontScale - 1) * 28,
  );
  const overflowWidth = Math.min(
    minimumActionWidth,
    Math.max(
      messageMenuMinimumTargetSize,
      Math.floor(menuWidth / 2) - overflowPadding,
    ),
  );
  const contentWidth = menuWidth - 2 - actionPadding * 2;
  const withOverflow =
    secondaryActions.length > 0 ||
    minimumActionWidth * primaryActions.length +
      actionGap * (primaryActions.length - 1) >
      contentWidth;
  const actionsWidth = withOverflow
    ? contentWidth - overflowWidth - overflowPadding - StyleSheet.hairlineWidth
    : contentWidth;
  const visibleCount = Math.max(
    1,
    Math.floor((actionsWidth + actionGap) / (minimumActionWidth + actionGap)),
  );
  secondaryActions.unshift(...primaryActions.splice(visibleCount));
  const hasSecondaryActions = secondaryActions.length > 0;
  const expanded = hasSecondaryActions && expandedScope === actionScope;
  const menuActions = expanded ? secondaryActions : primaryActions;
  const viewportHeight = position.viewportHeight ?? 320;
  const gridColumns = Math.max(
    1,
    Math.min(
      fontScale >= 1.5 ? 2 : 3,
      Math.floor(
        (actionsWidth + actionGap) / (messageMenuMinimumTargetSize + actionGap),
      ),
    ),
  );
  const rowHeight = messageMenuHeight + Math.ceil((fontScale - 1) * 28);
  const gridHeightLimit = position.anchorSpace ?? viewportHeight - 16;
  const expandedHeight =
    Math.ceil(menuActions.length / gridColumns) * rowHeight + 8;
  const useGrid =
    expanded &&
    actionsWidth >= messageMenuMinimumTargetSize &&
    expandedHeight <= gridHeightLimit;
  const scrollsHorizontally = expanded && !useGrid;
  const panelHeight = useGrid ? expandedHeight : menuHeight;
  // Grow toward the selected side when possible, then fit within the viewport.
  const expandedTop =
    position.arrowPlacement === 'bottom'
      ? position.y + menuHeight - panelHeight
      : position.y;
  const panelTop = useGrid
    ? Math.max(8, Math.min(expandedTop, viewportHeight - panelHeight - 8))
    : position.y;
  const gridActionWidth = Math.floor(
    (actionsWidth - actionGap * (gridColumns - 1)) / gridColumns,
  );
  const usableActionWidth = Math.max(
    messageMenuMinimumTargetSize,
    actionsWidth,
  );
  const actionStyle = {
    minWidth: Math.min(usableActionWidth, minimumActionWidth),
    maxWidth: Math.min(usableActionWidth, Math.ceil(104 * fontScale)),
    width: expanded ? undefined : minimumActionWidth,
  };
  const gridActionStyle = {
    width: gridActionWidth,
    maxWidth: gridActionWidth,
    minWidth: 0,
    minHeight: rowHeight,
    flexGrow: 0,
  };
  const actionPalette = {
    ...palette,
    rose: isLightPalette(palette) ? '#ad2333' : '#ffa1ab',
  };
  return (
    <Popover testID="chat-message-popover" onRequestClose={onClose}>
      <View
        testID="chat-message-action-menu"
        style={[
          styles.messageInlineMenu,
          menuStyles.panel,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            left: position.x,
            shadowColor: palette.shadow,
            width: menuWidth,
            height: panelHeight,
            top: panelTop,
          },
        ]}
      >
        {position.anchored !== false &&
        (!useGrid || panelTop === expandedTop) ? (
          <View
            pointerEvents="none"
            style={[
              styles.messageInlineMenuArrow,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                left: arrowLeft,
              },
              position.arrowPlacement === 'top'
                ? styles.messageInlineMenuArrowTop
                : styles.messageInlineMenuArrowBottom,
            ]}
          />
        ) : null}
        <ScrollView
          key={expanded ? 'secondary' : 'primary'}
          ref={toolbarRef}
          testID="chat-message-toolbar"
          horizontal={!useGrid}
          showsHorizontalScrollIndicator={scrollsHorizontally}
          persistentScrollbar={scrollsHorizontally}
          onLayout={
            scrollsHorizontally
              ? () => toolbarRef.current?.flashScrollIndicators()
              : undefined
          }
          style={menuStyles.actionViewport}
          contentContainerStyle={[
            menuStyles.actions,
            useGrid && menuStyles.grid,
            { paddingVertical: verticalPadding },
          ]}
          keyboardShouldPersistTaps="always"
        >
          {menuActions.map(({ icon, ...action }) => (
            <MessageInlineAction
              key={action.title}
              palette={actionPalette}
              style={useGrid ? gridActionStyle : actionStyle}
              icon={useGrid || !compactRow ? icon : undefined}
              labelLines={useGrid ? 2 : rowLabelLines}
              {...action}
            />
          ))}
        </ScrollView>
        {hasSecondaryActions ? (
          <View
            style={[
              menuStyles.overflow,
              {
                borderColor: palette.border,
                marginVertical: overflowMargin,
              },
            ]}
          >
            <MessageInlineAction
              icon={
                useGrid || !compactRow
                  ? expanded
                    ? ChevronLeft
                    : Ellipsis
                  : undefined
              }
              labelLines={useGrid ? 2 : rowLabelLines}
              title={expanded ? t('返回', 'Back') : t('其他', 'Other')}
              accessibilityLabel={
                expanded
                  ? t('返回常用消息操作', 'Back to common message actions')
                  : t('其他消息操作', 'Other message actions')
              }
              palette={actionPalette}
              style={{ minWidth: overflowWidth, width: overflowWidth }}
              onPress={() =>
                setExpandedScope(expanded ? undefined : actionScope)
              }
            />
          </View>
        ) : null}
      </View>
    </Popover>
  );
}

const menuStyles = StyleSheet.create({
  panel: {
    elevation: 6,
  },
  actionViewport: {
    flex: 1,
    minWidth: 0,
  },
  actions: {
    alignItems: 'stretch',
    flexGrow: 1,
    gap: actionGap,
    paddingHorizontal: actionPadding,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'flex-start',
  },
  overflow: {
    flexShrink: 0,
    borderLeftWidth: StyleSheet.hairlineWidth,
    paddingRight: overflowPadding,
  },
});
