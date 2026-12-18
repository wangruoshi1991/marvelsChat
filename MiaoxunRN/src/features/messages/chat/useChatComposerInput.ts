import React from 'react';
import { AccessibilityInfo, Keyboard, TextInput, View } from 'react-native';
import type { GroupMentionInput } from '../../../models/api';
import type { MentionMember } from '../GroupMentionSuggestions';
import {
  maxGroupMentions,
  rebaseGroupMentions,
  type TextRange,
} from '../groupMentions';
import type { ChatComposerProps } from './chatComposerTypes';

export function useChatComposerInput({
  ref,
  voiceControls,
  isRecognizingSpeech,
  inputFocusRequest = 0,
  draft,
  groupMentions = [],
  attachments = [],
  isSending,
  contextAccessWarning,
  attachmentBlockReason = '',
  mentionContext,
  onChangeDraft,
  onVoiceInputUnavailable,
  onTypingStop,
  onStartLongSpeech,
  onFinishLongSpeech,
  onCancelLongSpeech,
  speechCapture,
  onReviewAttachments,
  onSend,
}: ChatComposerProps) {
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

  return {
    attachments,
    groupMentions,
    composerPanel,
    setComposerPanel,
    toolsTrigger,
    voiceInputMode,
    setVoiceInputMode,
    accessibilityRecording,
    composerToolsOpen,
    emojiPickerOpen,
    voiceBusy,
    speechInput,
    inputRef,
    cancelInputFocus,
    requestInputFocus,
    previousVoiceInputMode,
    inputSelection,
    setMentionQuery,
    latestDraft,
    query,
    voiceReview,
    showVoiceInput,
    hasDraft,
    canSend,
    updateDraft,
    insertEmoji,
    selectMention,
    toggleVoiceInputMode,
    startSpeech,
    finishSpeech,
    activateSpeech,
    cancelSpeech,
    submitDraft,
  };
}

export type ComposerInput = ReturnType<typeof useChatComposerInput>;
