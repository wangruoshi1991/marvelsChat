import React from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import {
  Keyboard as KeyboardIcon,
  Mic,
  Plus,
  Smile,
  X,
} from 'lucide-react-native';
import { textFor } from '../../../shared/i18n';
import { styles } from '../../../shared/styles';
import { chatLayoutStyles } from '../chatLayoutStyles';
import {
  ChatVoiceDraft,
  ChatVoiceInput,
  voiceHoldDelayMs,
} from '../ChatVoiceInput';
import { composerStyles as accessStyles } from './chatComposerStyles';
import type { ChatComposerProps } from './chatComposerTypes';
import type { ComposerInput } from './useChatComposerInput';
import { ChatComposerEditor } from './ChatComposerEditor';

export function ChatComposerToolbar({
  composer,
  input,
  sendButton,
  inputBorder,
  xunTheme,
}: {
  composer: ChatComposerProps;
  input: ComposerInput;
  sendButton: React.ReactNode;
  inputBorder: string;
  xunTheme: boolean;
}) {
  const {
    voiceControls,
    speechCapture,
    language,
    isSending,
    isRecognizingSpeech,
    onTypingStop,
    palette,
    draft,
    onCancelLongSpeech,
  } = composer;
  const {
    showVoiceInput,
    hasDraft,
    voiceBusy,
    emojiPickerOpen,
    cancelInputFocus,
    setComposerPanel,
    requestInputFocus,
    speechInput,
    finishSpeech,
    setVoiceInputMode,
    voiceReview,
    toggleVoiceInputMode,
    accessibilityRecording,
    activateSpeech,
    startSpeech,
    toolsTrigger,
    composerToolsOpen,
    cancelSpeech,
  } = input;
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
  return (
    <>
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
          <ChatComposerEditor
            composer={composer}
            input={input}
            emojiButton={emojiButton}
          />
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
    </>
  );
}
