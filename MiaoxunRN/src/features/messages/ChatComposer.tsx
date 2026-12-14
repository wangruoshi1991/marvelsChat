import { isXunScheme } from '../../shared/theme/schemes';
import type { AIContextReference } from '../../models/aiTask';
import type { AssistMessageSource } from '../assist/assistMessageSource';
import {
  ContextReference,
  type OpenContextReference,
} from '../ai/AIInteraction';
import React from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  GestureResponderEvent,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Keyboard as KeyboardIcon,
  Mic,
  Plus,
  Smile,
  X,
} from 'lucide-react-native';

import { displayText, textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { isLightPalette, ThemeColors, productColors } from '../../shared/theme';
import { ChatMessage, Language } from '../session/useMiaoxunSession';
import type { CustomStickerDTO, GroupMentionInput } from '../../models/api';
import { chatLayoutStyles } from './chatLayoutStyles';
import type { ChatAttachmentDraft } from './useChatAttachments';
import { ChatComposerPanels, type ComposerTool } from './ChatComposerPanels';
import {
  ChatVoiceDraft,
  ChatVoiceInput,
  type VoiceComposerControls,
  voiceHoldDelayMs,
} from './ChatVoiceInput';
import type { ChatSpeechCapture } from './useChatSpeech';
import {
  GroupMentionSuggestions,
  type MentionMember,
} from './GroupMentionSuggestions';
import {
  groupMentionQuery,
  maxGroupMentions,
  rebaseGroupMentions,
  type TextRange,
} from './groupMentions';
export type { ComposerTool } from './ChatComposerPanels';

const quickCommandLongPressMs = 450;

export type ChatComposerHandle = {
  dismissPanel: () => boolean;
  focusToolsTrigger: () => void;
};

function ChatQuickCommandRow({
  quickCommands,
  language,
  palette,
  inputBorder,
  xunTheme,
  onQuickCommand,
}: {
  quickCommands: string[];
  language: Language;
  palette: ThemeColors;
  inputBorder: string;
  xunTheme: boolean;
  onQuickCommand?: (command: string) => void;
}) {
  const [offset, setOffset] = React.useState(0);
  const [viewportWidth, setViewportWidth] = React.useState(0);
  const [contentWidth, setContentWidth] = React.useState(0);
  const dragged = React.useRef(false);
  const touchStart = React.useRef({ x: 0, y: 0 });
  const dragStartOffset = React.useRef(0);
  const responderActive = React.useRef(false);
  const pressStart = React.useRef({ x: 0, y: 0 });
  const pressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    [],
  );

  return (
    <View
      testID="chat-quick-commands"
      onStartShouldSetResponderCapture={(event: GestureResponderEvent) => {
        dragged.current = false;
        responderActive.current = false;
        touchStart.current = {
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
        };
        return false;
      }}
      onMoveShouldSetResponderCapture={(event: GestureResponderEvent) => {
        const dx = event.nativeEvent.pageX - touchStart.current.x;
        const dy = event.nativeEvent.pageY - touchStart.current.y;
        const horizontal =
          Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy) * 1.25;
        if (horizontal) {
          dragged.current = true;
          responderActive.current = true;
        }
        return horizontal;
      }}
      onResponderGrant={() => {
        responderActive.current = true;
        dragStartOffset.current = offset;
      }}
      onResponderMove={(event: GestureResponderEvent) => {
        if (!responderActive.current) return;
        const dx = event.nativeEvent.pageX - touchStart.current.x;
        const maxOffset = Math.max(0, contentWidth - viewportWidth);
        setOffset(
          Math.min(maxOffset, Math.max(0, dragStartOffset.current - dx)),
        );
      }}
      onResponderRelease={() => {
        responderActive.current = false;
      }}
      onResponderTerminate={() => {
        responderActive.current = false;
      }}
      onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
      style={[
        accessStyles.quickCommandScroll,
        xunTheme && accessStyles.xunQuickCommandScroll,
      ]}
    >
      <View
        onLayout={event => setContentWidth(event.nativeEvent.layout.width)}
        style={[
          accessStyles.quickCommands,
          { transform: [{ translateX: -offset }] },
        ]}
      >
        {[...new Set(quickCommands)].map(command => (
          <Pressable
            key={command}
            accessibilityRole="button"
            accessibilityLabel={textFor(
              language,
              `使用快捷指令：${command}`,
              `Use quick command: ${command}`,
            )}
            onPress={() => {
              if (!dragged.current) onQuickCommand?.(command);
            }}
            onPressIn={event => {
              dragged.current = false;
              pressStart.current = {
                x: event.nativeEvent.pageX,
                y: event.nativeEvent.pageY,
              };
              if (pressTimer.current) clearTimeout(pressTimer.current);
              pressTimer.current = setTimeout(() => {
                dragged.current = true;
              }, quickCommandLongPressMs);
            }}
            onPressMove={event => {
              const dx = event.nativeEvent.pageX - pressStart.current.x;
              const dy = event.nativeEvent.pageY - pressStart.current.y;
              if (Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                dragged.current = true;
                if (pressTimer.current) {
                  clearTimeout(pressTimer.current);
                  pressTimer.current = null;
                }
              }
            }}
            onPressOut={() => {
              if (pressTimer.current) {
                clearTimeout(pressTimer.current);
                pressTimer.current = null;
              }
            }}
            style={({ pressed }) => [
              accessStyles.quickCommand,
              {
                backgroundColor: palette.surface,
                borderColor: inputBorder,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Text style={{ color: palette.text }}>{command}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ChatComposer({
  ref,
  palette,
  language,
  threadTitle,
  draft,
  inputFocusRequest = 0,
  isSending,
  isRecognizingSpeech,
  speechCapture,
  voiceControls,
  chatVideoEnabled,
  agentLocationEnabled,
  chatLocationEnabled,
  replyTarget,
  contextRefs = [],
  contextHint,
  attachments = [],
  attachmentBlockReason = '',
  onReviewAttachments,
  ordinaryChat = false,
  workspaceActions,
  quickCommands,
  contextAccessWarning,
  onOpenAgentAccess,
  onRemoveContextReference,
  onOpenContextReference,
  onChangeDraft,
  mentionContext,
  groupMentions = [],
  onTypingEdit,
  onTypingStop,
  onClearReplyTarget,
  onFocusInput,
  onOpenAssistant,
  onComposerTool,
  onOpenCallOptions,
  onSelectStationSources,
  onSelectStationAlbum,
  onSelectStationPhoto,
  onVoiceInputUnavailable,
  onStartLongSpeech,
  onFinishLongSpeech,
  onCancelLongSpeech,
  onSend,
  onQuickCommand,
  customStickers = [],
  token = '',
  customStickerState = 'idle',
  onRetryCustomStickers,
  onUploadCustomSticker,
  onDeleteCustomSticker,
  customStickerDeletingIds = [],
}: {
  ref?: React.Ref<ChatComposerHandle>;
  palette: ThemeColors;
  language: Language;
  threadTitle: string;
  draft: string;
  inputFocusRequest?: number;
  isSending: boolean;
  isRecognizingSpeech: boolean;
  speechCapture?: ChatSpeechCapture;
  voiceControls?: VoiceComposerControls;
  chatVideoEnabled?: boolean;
  agentLocationEnabled?: boolean;
  chatLocationEnabled?: boolean;
  replyTarget: ChatMessage | null;
  assistSource?: AssistMessageSource;
  contextRefs?: AIContextReference[];
  contextHint?: string;
  attachments?: ChatAttachmentDraft[];
  attachmentBlockReason?: string;
  onReviewAttachments?: (submittedText?: string) => void;
  ordinaryChat?: boolean;
  workspaceActions?: React.ReactNode;
  quickCommands?: string[];
  contextAccessWarning?: string;
  onOpenAgentAccess?: () => void;
  onRemoveContextReference?: (index: number) => void;
  onOpenContextReference?: OpenContextReference;
  onChangeDraft: (value: string, mentions?: GroupMentionInput[]) => void;
  mentionContext?: {
    groupId: string;
    currentUserId: string;
    revision?: number;
    allEnabled?: boolean;
  };
  groupMentions?: GroupMentionInput[];
  onTypingEdit?: (hasText: boolean) => void;
  onTypingStop?: () => void;
  onClearReplyTarget: () => void;
  onFocusInput: () => void;
  onOpenAssistant?: () => void;
  onComposerTool?: (tool: ComposerTool) => void;
  onOpenCallOptions?: () => void;
  onSelectStationSources?: () => void;
  onSelectStationAlbum?: () => void;
  onSelectStationPhoto?: () => void;
  onVoiceInputUnavailable?: () => void;
  onStartLongSpeech?: () => void;
  onFinishLongSpeech?: () => void;
  onCancelLongSpeech?: () => void;
  onSend: (stickerId?: string, submittedText?: string) => void;
  onQuickCommand?: (command: string) => void;
  customStickers?: CustomStickerDTO[];
  token?: string;
  customStickerState?: 'idle' | 'loading' | 'uploading' | 'error';
  onRetryCustomStickers?: () => void;
  onUploadCustomSticker?: () => void;
  onDeleteCustomSticker?: (stickerId: string) => void;
  customStickerDeletingIds?: string[];
}) {
  const [composerPanel, setComposerPanel] = React.useState<
    'tools' | 'emoji' | null
  >(null);
  const toolsTrigger = React.useRef<View>(null);
  React.useImperativeHandle(
    ref,
    () => ({
      dismissPanel: () => {
        if (!composerPanel) return false;
        setComposerPanel(null);
        return true;
      },
      focusToolsTrigger: () => {
        if (toolsTrigger.current)
          AccessibilityInfo.sendAccessibilityEvent(
            toolsTrigger.current,
            'focus',
          );
      },
    }),
    [composerPanel],
  );
  const [voiceInputMode, setVoiceInputMode] = React.useState(false);
  const [accessibilityRecording, setAccessibilityRecording] =
    React.useState(false);
  const composerToolsOpen = composerPanel === 'tools';
  const emojiPickerOpen = composerPanel === 'emoji';
  const voiceBusy =
    voiceControls?.status === 'preparing' ||
    voiceControls?.status === 'recording' ||
    voiceControls?.status === 'finishing' ||
    voiceControls?.status === 'uploading';
  const speechInput = React.useRef<'hold' | 'accessibility' | null>(null);
  React.useEffect(() => {
    if (isRecognizingSpeech) return;
    speechInput.current = null;
    if (accessibilityRecording) setAccessibilityRecording(false);
  }, [accessibilityRecording, isRecognizingSpeech]);
  const inputRef = React.useRef<TextInput>(null);
  const focusRequest = React.useRef<number | null>(null);
  const cancelInputFocus = React.useCallback(() => {
    if (focusRequest.current !== null) {
      cancelAnimationFrame(focusRequest.current);
      focusRequest.current = null;
    }
  }, []);
  const requestInputFocus = React.useCallback(() => {
    cancelInputFocus();
    focusRequest.current = requestAnimationFrame(() => {
      focusRequest.current = null;
      inputRef.current?.focus();
    });
  }, [cancelInputFocus]);
  React.useEffect(() => cancelInputFocus, [cancelInputFocus]);
  const lastFocusRequest = React.useRef(0);
  React.useEffect(() => {
    if (!inputFocusRequest || inputFocusRequest === lastFocusRequest.current)
      return;
    if (voiceBusy || isRecognizingSpeech) return;
    if (voiceInputMode || composerPanel) {
      setVoiceInputMode(false);
      setComposerPanel(null);
      return;
    }
    lastFocusRequest.current = inputFocusRequest;
    requestInputFocus();
  }, [
    composerPanel,
    inputFocusRequest,
    isRecognizingSpeech,
    requestInputFocus,
    voiceBusy,
    voiceInputMode,
  ]);
  const previousVoiceInputMode = React.useRef(voiceInputMode);
  const inputSelection = React.useRef<{ start: number; end: number } | null>(
    null,
  );
  const [mentionQuery, setMentionQuery] = React.useState<TextRange>();
  const latestDraft = React.useRef(draft);
  const latestMentions = React.useRef(groupMentions);
  if (latestDraft.current !== draft) {
    latestDraft.current = draft;
    inputSelection.current = null;
    latestMentions.current = groupMentions;
  }
  const query =
    mentionQuery &&
    draft[mentionQuery.start] === '@' &&
    mentionQuery.end <= draft.length
      ? mentionQuery
      : undefined;
  React.useEffect(() => {
    if (!draft.trim()) {
      setComposerPanel(null);
    }
  }, [draft]);
  React.useEffect(() => {
    if (previousVoiceInputMode.current === voiceInputMode) return;
    previousVoiceInputMode.current = voiceInputMode;
    if (voiceInputMode) {
      Keyboard.dismiss();
      return;
    }
    if (composerPanel) return;
    requestInputFocus();
  }, [composerPanel, requestInputFocus, voiceInputMode]);
  const voiceReview =
    voiceControls &&
    (voiceControls.status === 'ready' ||
      voiceControls.status === 'failed' ||
      voiceControls.status === 'uploading')
      ? voiceControls
      : undefined;
  const showVoiceInput = voiceInputMode && !voiceReview;
  const hasDraft = Boolean(draft.trim());
  const canSubmitDraft = (text: string) =>
    (Boolean(text.trim()) ||
      attachments.some(item => item.status === 'ready')) &&
    !isSending &&
    !voiceBusy &&
    !contextAccessWarning &&
    !attachmentBlockReason;
  const canSend = canSubmitDraft(draft);
  const xunTheme = isXunScheme(palette.scheme);
  const isLight = isLightPalette(palette);
  const accent = xunTheme || !isLight ? palette.mint : productColors.accent;
  const inputBorder = xunTheme
    ? palette.border
    : isLight
    ? productColors.chipBorder
    : palette.border;
  const toolCommands: React.ComponentProps<typeof ChatComposerPanels>['tools'] =
    [
      ...(onOpenAssistant ? ['妙猜猜' as const] : []),
      ...(onComposerTool ? (['相册', '拍摄', '文件'] as const) : []),
      ...(onComposerTool && chatVideoEnabled ? ['视频' as const] : []),
      ...(onOpenCallOptions ? ['视频通话' as const] : []),
      ...(onComposerTool && (agentLocationEnabled || chatLocationEnabled)
        ? ['位置' as const]
        : []),
      ...(onSelectStationSources ? ['小站素材' as const] : []),
      ...(onSelectStationAlbum ? ['选择小站相册' as const] : []),
      ...(onSelectStationPhoto ? ['选择小站照片' as const] : []),
    ];
  const updateDraft = (value: string, mentions?: GroupMentionInput[]) => {
    const next =
      mentions ??
      rebaseGroupMentions(
        latestDraft.current,
        value,
        latestMentions.current,
        inputSelection.current,
      );
    latestDraft.current = value;
    latestMentions.current = next;
    if (mentionContext) onChangeDraft(value, next);
    else onChangeDraft(value);
  };

  const placeCursor = (text: string, cursor: number) => {
    const nextSelection = { start: cursor, end: cursor };
    inputSelection.current = nextSelection;
    requestAnimationFrame(() => {
      if (
        latestDraft.current === text &&
        inputSelection.current === nextSelection
      )
        inputRef.current?.setSelection(cursor, cursor);
    });
  };

  const insertEmoji = (emoji: string) => {
    if (isSending) return;
    const current = latestDraft.current;
    const selection = inputSelection.current;
    const start = Math.max(
      0,
      Math.min(selection?.start ?? current.length, current.length),
    );
    const end = Math.max(
      start,
      Math.min(selection?.end ?? start, current.length),
    );
    const nextDraft = current.slice(0, start) + emoji + current.slice(end);
    updateDraft(nextDraft);
    placeCursor(nextDraft, start + emoji.length);
  };

  const selectMention = (member: Pick<MentionMember, 'id' | 'name'>) => {
    if (!query || draft !== latestDraft.current || isSending) return;
    const label = '@' + member.name;
    const text =
      draft.slice(0, query.start) + label + ' ' + draft.slice(query.end);
    const remaining = rebaseGroupMentions(
      draft,
      text,
      latestMentions.current,
      query,
    );
    if (remaining.length >= maxGroupMentions) return;
    const next = [
      ...remaining,
      {
        userId: member.id,
        start: query.start,
        end: query.start + label.length,
      },
    ].sort((a, b) => a.start - b.start);
    setMentionQuery(undefined);
    updateDraft(text, next);
    placeCursor(text, query.start + label.length + 1);
  };
  React.useEffect(() => {
    if (!onVoiceInputUnavailable) return;
    setVoiceInputMode(false);
    speechInput.current = null;
    setAccessibilityRecording(false);
  }, [onVoiceInputUnavailable]);

  const toggleVoiceInputMode = () => {
    if (onVoiceInputUnavailable && !voiceInputMode) {
      onVoiceInputUnavailable();
      return;
    }
    if (
      isSending ||
      isRecognizingSpeech ||
      voiceBusy ||
      voiceReview ||
      speechInput.current === 'accessibility'
    )
      return;
    onTypingStop?.();
    cancelInputFocus();
    setComposerPanel(null);
    setMentionQuery(undefined);
    setVoiceInputMode(current => !current);
  };
  const startSpeech = (input: 'hold' | 'accessibility') => {
    if (onVoiceInputUnavailable) {
      onVoiceInputUnavailable();
      return;
    }
    if (
      !onStartLongSpeech ||
      speechInput.current ||
      isRecognizingSpeech ||
      isSending
    )
      return;
    speechInput.current = input;
    if (input === 'accessibility') setAccessibilityRecording(true);
    onStartLongSpeech();
  };
  const finishSpeech = () => {
    speechInput.current = null;
    setAccessibilityRecording(false);
    onFinishLongSpeech?.();
  };
  const activateSpeech = () => {
    if (!onFinishLongSpeech) return;
    if (speechInput.current === 'accessibility') finishSpeech();
    else startSpeech('accessibility');
  };
  const cancelSpeech = () => {
    speechInput.current = null;
    setAccessibilityRecording(false);
    onCancelLongSpeech?.();
  };
  const submitDraft = (text: string) => {
    if (!canSubmitDraft(text)) return;
    if (speechCapture?.phase === 'completed') onCancelLongSpeech?.();
    onTypingStop?.();
    cancelInputFocus();
    setComposerPanel(null);
    setMentionQuery(undefined);
    if (onReviewAttachments && attachments.length) {
      onReviewAttachments(text);
      return;
    }
    onSend(undefined, text);
  };
  const showSpeechReview =
    showVoiceInput &&
    !voiceControls &&
    speechCapture?.phase === 'completed' &&
    hasDraft;
  const speechListening = speechCapture?.phase === 'listening';
  const speechFinishing = speechCapture?.phase === 'finishing';
  const speechStatus = speechListening
    ? textFor(language, '正在听', 'Listening')
    : speechFinishing
    ? textFor(language, '正在完成转写', 'Finishing transcription')
    : textFor(language, '正在准备语音转写', 'Preparing transcription');
  const accessoryDisabled = isSending || voiceBusy || isRecognizingSpeech;
  const emojiButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={textFor(
        language,
        emojiPickerOpen ? '切换键盘输入' : '添加表情',
        emojiPickerOpen ? 'Switch to keyboard input' : 'Add emoji',
      )}
      accessibilityState={{
        expanded: emojiPickerOpen,
        disabled: accessoryDisabled,
      }}
      disabled={accessoryDisabled}
      onPress={() => {
        cancelInputFocus();
        if (emojiPickerOpen) {
          setComposerPanel(null);
          requestInputFocus();
        } else {
          onTypingStop?.();
          if (speechInput.current === 'accessibility') finishSpeech();
          setVoiceInputMode(false);
          Keyboard.dismiss();
          setComposerPanel('emoji');
        }
      }}
      style={[
        chatLayoutStyles.composerButton,
        accessoryDisabled && styles.disabledButton,
      ]}
    >
      {emojiPickerOpen ? (
        <KeyboardIcon color={palette.text} size={21} strokeWidth={1.8} />
      ) : (
        <Smile color={palette.secondaryText} size={21} strokeWidth={1.8} />
      )}
    </Pressable>
  );
  const sendButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={textFor(language, '发送消息', 'Send message')}
      accessibilityState={{ disabled: !canSend, busy: isSending }}
      disabled={!canSend}
      onPress={() => submitDraft(draft)}
      style={[
        chatLayoutStyles.send,
        { backgroundColor: accent },
        !canSend && styles.disabledButton,
      ]}
    >
      <Text
        style={[chatLayoutStyles.sendText, xunTheme && { color: palette.text }]}
      >
        {textFor(
          language,
          isSending ? '发送中' : '发送',
          isSending ? 'Sending' : 'Send',
        )}
      </Text>
    </Pressable>
  );

  return (
    <View
      style={[
        chatLayoutStyles.composer,
        xunTheme && accessStyles.xunComposer,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
      ]}
    >
      {workspaceActions}
      {contextAccessWarning ? (
        <Pressable
          testID="chat-context-access"
          accessibilityRole="button"
          accessibilityLabel={contextAccessWarning}
          onPress={onOpenAgentAccess}
          style={accessStyles.warning}
        >
          <Text style={{ color: palette.text }}>{contextAccessWarning}</Text>
          <Text style={{ color: palette.secondaryText }}>
            {textFor(
              language,
              '查看并确认授权，或移除引用',
              'Review access, or remove the reference',
            )}
          </Text>
        </Pressable>
      ) : null}
      <ContextReference
        references={contextRefs}
        onRemove={onRemoveContextReference}
        palette={palette}
        language={language}
        token={token}
        onPressReference={onOpenContextReference}
      />
      {onReviewAttachments && attachments.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onReviewAttachments()}
          style={accessStyles.reviewAttachments}
        >
          <Text style={{ color: palette.mint }}>
            {textFor(
              language,
              `查看待发附件（${attachments.length}）`,
              `Review pending attachments (${attachments.length})`,
            )}
          </Text>
        </Pressable>
      ) : null}
      {replyTarget ? (
        <View
          style={[
            styles.replyComposer,
            {
              backgroundColor: palette.soft,
              borderLeftColor: palette.mint,
            },
          ]}
        >
          <View style={styles.replyComposerText}>
            <Text
              style={[
                styles.replyPreviewName,
                { color: palette.secondaryText },
              ]}
            >
              {textFor(language, '回复', 'Reply')}{' '}
              {displayText(language, replyTarget.senderName)}
            </Text>
            <Text
              style={[
                styles.replyPreviewContent,
                { color: palette.secondaryText },
              ]}
              numberOfLines={1}
            >
              {displayText(language, replyTarget.content)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={textFor(language, '取消回复', 'Cancel reply')}
            onPress={onClearReplyTarget}
            style={chatLayoutStyles.composerButton}
          >
            <Text
              style={[
                styles.messageActionText,
                { color: palette.secondaryText },
              ]}
            >
              ×
            </Text>
          </Pressable>
        </View>
      ) : null}
      {contextHint ? (
        <Text
          style={[accessStyles.contextHint, { color: palette.secondaryText }]}
        >
          {contextHint}
        </Text>
      ) : null}
      {quickCommands?.length ? (
        <ChatQuickCommandRow
          quickCommands={quickCommands}
          language={language}
          palette={palette}
          inputBorder={inputBorder}
          xunTheme={xunTheme}
          onQuickCommand={onQuickCommand}
        />
      ) : null}
      {query &&
      mentionContext &&
      !voiceInputMode &&
      !composerPanel &&
      !isSending ? (
        <GroupMentionSuggestions
          key={mentionContext.groupId}
          token={token}
          groupId={mentionContext.groupId}
          revision={mentionContext.revision}
          self={mentionContext.currentUserId}
          allowAll={mentionContext.allEnabled}
          allAlreadySelected={groupMentions.some(
            mention => mention.userId === 'all',
          )}
          query={draft.slice(query.start + 1, query.end)}
          language={language}
          palette={palette}
          onSelect={selectMention}
          onClose={() => setMentionQuery(undefined)}
          limitReached={groupMentions.length >= maxGroupMentions}
        />
      ) : null}
      {voiceReview ? (
        <View style={accessStyles.voiceReview}>
          <ChatVoiceDraft
            controls={voiceReview}
            palette={palette}
            language={language}
            borderColor={inputBorder}
            disabled={isSending}
          />
        </View>
      ) : null}
      {showSpeechReview ? (
        <View testID="chat-speech-review" style={accessStyles.speechReview}>
          <Text
            numberOfLines={3}
            style={[accessStyles.speechPreview, { color: palette.text }]}
          >
            {draft}
          </Text>
          {sendButton}
        </View>
      ) : null}
      <View
        testID="chat-composer-actions"
        style={[
          chatLayoutStyles.composerRow,
          xunTheme && accessStyles.xunComposerRow,
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={textFor(
            language,
            showVoiceInput ? '切换键盘输入' : '切换语音输入',
            showVoiceInput
              ? 'Switch to keyboard input'
              : 'Switch to voice input',
          )}
          accessibilityState={{
            disabled:
              isRecognizingSpeech ||
              voiceBusy ||
              isSending ||
              Boolean(voiceReview),
          }}
          disabled={
            isRecognizingSpeech ||
            voiceBusy ||
            isSending ||
            Boolean(voiceReview)
          }
          onPress={toggleVoiceInputMode}
          style={[
            chatLayoutStyles.composerButton,
            (accessoryDisabled || voiceReview) && styles.disabledButton,
          ]}
        >
          {showVoiceInput ? (
            <KeyboardIcon color={palette.text} size={21} strokeWidth={1.8} />
          ) : (
            <Mic color={palette.text} size={21} strokeWidth={1.8} />
          )}
        </Pressable>
        {showVoiceInput && voiceControls ? (
          <ChatVoiceInput
            controls={voiceControls}
            palette={palette}
            language={language}
            borderColor={inputBorder}
            disabled={isSending}
          />
        ) : showVoiceInput ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              accessibilityRecording
                ? textFor(language, '结束转写', 'Stop dictation')
                : textFor(language, '按住转文字', 'Hold to dictate')
            }
            accessibilityHint={
              !accessibilityRecording
                ? textFor(
                    language,
                    '双击开始转写，再双击结束。',
                    'Double-tap to start dictation, then double-tap again to stop.',
                  )
                : undefined
            }
            accessibilityState={{
              disabled: isSending && !accessibilityRecording,
              busy: isRecognizingSpeech,
            }}
            disabled={isSending && !accessibilityRecording}
            onAccessibilityTap={
              Platform.OS === 'ios' ? activateSpeech : undefined
            }
            accessibilityActions={
              Platform.OS === 'android' ? [{ name: 'activate' }] : undefined
            }
            onAccessibilityAction={event => {
              if (event.nativeEvent.actionName === 'activate') activateSpeech();
            }}
            delayLongPress={voiceHoldDelayMs}
            onLongPress={() => startSpeech('hold')}
            onPressOut={() => {
              if (speechInput.current === 'hold') finishSpeech();
            }}
            style={[
              accessStyles.voiceInput,
              {
                backgroundColor: palette.soft,
                borderColor: inputBorder,
              },
            ]}
          >
            {isRecognizingSpeech && !speechListening ? (
              <ActivityIndicator color={palette.mint} size="small" />
            ) : null}
            <View style={accessStyles.speechCopy}>
              <Text style={{ color: palette.text }}>
                {isRecognizingSpeech
                  ? speechStatus
                  : accessibilityRecording
                  ? textFor(language, '转写中', 'Transcribing')
                  : textFor(language, '按住转文字', 'Hold to dictate')}
              </Text>
              {speechListening && !accessibilityRecording ? (
                <Text style={{ color: palette.secondaryText }}>
                  {textFor(language, '松开结束', 'Release to finish')}
                </Text>
              ) : null}
            </View>
          </Pressable>
        ) : (
          <View
            testID="chat-composer-editor"
            style={[accessStyles.editor, { backgroundColor: palette.soft }]}
          >
            <View style={accessStyles.textViewport}>
              <TextInput
                ref={inputRef}
                accessibilityLabel={textFor(
                  language,
                  '消息输入框',
                  'Message input',
                )}
                value={draft}
                placeholder={
                  ordinaryChat
                    ? textFor(language, '输入消息', 'Message')
                    : textFor(
                        language,
                        `发给${threadTitle}`,
                        `Message ${displayText(language, threadTitle)}`,
                      )
                }
                placeholderTextColor={palette.secondaryText}
                multiline
                returnKeyType="send"
                submitBehavior="submit"
                onSubmitEditing={event => submitDraft(event.nativeEvent.text)}
                // Keep decoration and spacing outside the native scrolling text
                // viewport so its last line and caret have an unobstructed edge.
                scrollEnabled
                onChangeText={value => {
                  if (speechCapture?.phase === 'completed')
                    onCancelLongSpeech?.();
                  if (value !== latestDraft.current && !isSending)
                    onTypingEdit?.(Boolean(value.trim()));
                  if (mentionContext)
                    setMentionQuery(
                      groupMentionQuery(
                        latestDraft.current,
                        value,
                        query,
                        inputSelection.current,
                      ),
                    );
                  updateDraft(value);
                  inputSelection.current = null;
                }}
                onSelectionChange={event => {
                  inputSelection.current = event.nativeEvent.selection;
                }}
                onFocus={() => {
                  setComposerPanel(null);
                  if (voiceReview) {
                    previousVoiceInputMode.current = false;
                    setVoiceInputMode(false);
                  }
                  onFocusInput();
                }}
                onBlur={() => {
                  setMentionQuery(undefined);
                  onTypingStop?.();
                }}
                style={[
                  chatLayoutStyles.input,
                  {
                    color: palette.text,
                  },
                ]}
              />
            </View>
            {emojiButton}
          </View>
        )}
        {showVoiceInput ? emojiButton : null}
        <Pressable
          ref={toolsTrigger}
          accessibilityRole="button"
          accessibilityLabel={textFor(language, '更多功能', 'More features')}
          accessibilityState={{
            expanded: composerToolsOpen,
            disabled: accessoryDisabled,
          }}
          disabled={accessoryDisabled}
          onPress={() => {
            if (isSending) return;
            cancelInputFocus();
            if (!composerToolsOpen) {
              onTypingStop?.();
              if (speechInput.current === 'accessibility') finishSpeech();
              setVoiceInputMode(false);
              Keyboard.dismiss();
            }
            setComposerPanel(composerToolsOpen ? null : 'tools');
          }}
          style={[
            chatLayoutStyles.composerButton,
            composerToolsOpen && { backgroundColor: palette.soft },
            accessoryDisabled && styles.disabledButton,
          ]}
        >
          {composerToolsOpen ? (
            <X color={palette.text} size={23} strokeWidth={1.8} />
          ) : (
            <Plus color={palette.text} size={23} strokeWidth={1.8} />
          )}
        </Pressable>
      </View>
      {showVoiceInput && !voiceControls && isRecognizingSpeech ? (
        <View testID="chat-speech-status" style={accessStyles.speechReview}>
          {speechCapture?.transcript ? (
            <Text
              numberOfLines={3}
              style={[accessStyles.speechPreview, { color: palette.text }]}
            >
              {speechCapture.transcript}
            </Text>
          ) : null}
          {onCancelLongSpeech ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={textFor(
                language,
                '取消转写',
                'Cancel dictation',
              )}
              onPress={cancelSpeech}
              style={accessStyles.reviewAttachments}
            >
              <Text style={{ color: palette.text }}>
                {textFor(language, '取消转写', 'Cancel dictation')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {composerPanel ? (
        <ChatComposerPanels
          panel={composerPanel}
          palette={palette}
          language={language}
          isSending={isSending}
          token={token}
          tools={toolCommands}
          customStickers={customStickers}
          customStickerState={customStickerState}
          customStickerDeletingIds={customStickerDeletingIds}
          footer={
            hasDraft || attachments.length > 0 || isSending ? sendButton : null
          }
          onClose={() => setComposerPanel(null)}
          onSelectEmoji={insertEmoji}
          onSelectTool={command => {
            if (isSending) return;
            setComposerPanel(null);
            if (command === '妙猜猜') onOpenAssistant?.();
            else if (command === '视频通话') onOpenCallOptions?.();
            else if (command === '小站素材') onSelectStationSources?.();
            else if (command === '选择小站相册') onSelectStationAlbum?.();
            else if (command === '选择小站照片') onSelectStationPhoto?.();
            else onComposerTool?.(command);
          }}
          onSendSticker={id => onSend(id)}
          onRetryCustomStickers={onRetryCustomStickers}
          onUploadCustomSticker={onUploadCustomSticker}
          onDeleteCustomSticker={onDeleteCustomSticker}
        />
      ) : null}
    </View>
  );
}

const accessStyles = StyleSheet.create({
  contextHint: { marginHorizontal: 14, marginBottom: 4 },
  editor: {
    alignItems: 'flex-end',
    flex: 1,
    flexDirection: 'row',
    minWidth: 0,
    borderRadius: 16,
  },
  textViewport: {
    flex: 1,
    minWidth: 0,
    paddingLeft: 11,
    paddingVertical: 10,
  },
  xunComposer: {
    borderTopWidth: 0,
    gap: 0,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 6,
  },
  xunComposerRow: {
    paddingHorizontal: 6,
    paddingTop: 6,
  },
  voiceInput: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 0,
    paddingHorizontal: 12,
  },
  voiceReview: { paddingHorizontal: 8, paddingTop: 6 },
  speechReview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 6,
  },
  speechPreview: { flex: 1, minWidth: 0 },
  speechCopy: { flexShrink: 1, alignItems: 'center', paddingVertical: 4 },
  warning: { paddingVertical: 8 },
  reviewAttachments: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
  },
  quickCommands: {
    gap: 8,
    flexDirection: 'row',
    alignSelf: 'flex-start',
    paddingLeft: 2,
    paddingRight: 96,
    flexGrow: 0,
  },
  quickCommand: {
    borderRadius: 18,
    borderWidth: 1,
    flexShrink: 0,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  quickCommandScroll: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 1,
    overflow: 'hidden',
  },
  xunQuickCommandScroll: {
    borderBottomWidth: 1,
    borderBottomColor: '#CAD5E0',
    paddingHorizontal: 15,
    paddingVertical: 6,
  },
});
