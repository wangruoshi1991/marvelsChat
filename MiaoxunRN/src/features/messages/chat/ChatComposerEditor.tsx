import React from 'react';
import { TextInput, View } from 'react-native';
import { displayText, textFor } from '../../../shared/i18n';
import { chatLayoutStyles } from '../chatLayoutStyles';
import { groupMentionQuery } from '../groupMentions';
import { composerStyles as accessStyles } from './chatComposerStyles';
import type { ChatComposerProps } from './chatComposerTypes';
import type { ComposerInput } from './useChatComposerInput';

export function ChatComposerEditor({
  composer,
  input,
  emojiButton,
}: {
  composer: ChatComposerProps;
  input: ComposerInput;
  emojiButton: React.ReactNode;
}) {
  const {
    palette,
    language,
    draft,
    ordinaryChat = false,
    threadTitle,
    speechCapture,
    onCancelLongSpeech,
    isSending,
    onTypingEdit,
    mentionContext,
    onFocusInput,
    onTypingStop,
  } = composer;
  const {
    inputRef,
    submitDraft,
    latestDraft,
    setMentionQuery,
    query,
    inputSelection,
    updateDraft,
    setComposerPanel,
    voiceReview,
    previousVoiceInputMode,
    setVoiceInputMode,
  } = input;
  return (
    <View
      testID="chat-composer-editor"
      style={[accessStyles.editor, { backgroundColor: palette.soft }]}
    >
      <View style={accessStyles.textViewport}>
        <TextInput
          ref={inputRef}
          accessibilityLabel={textFor(language, '消息输入框', 'Message input')}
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
            if (speechCapture?.phase === 'completed') onCancelLongSpeech?.();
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
  );
}
