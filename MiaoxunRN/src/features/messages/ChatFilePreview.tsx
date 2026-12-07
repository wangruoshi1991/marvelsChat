import React, { createContext, useEffect, useRef, useState } from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ChatAttachmentDTO } from '../../models/api';
import { readChatAttachmentText } from '../../services/api/chatAttachmentApi';
import { textFor } from '../../shared/i18n';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import type { Palette } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import type { Language } from '../session/sessionTypes';
import { ChatPageSurface } from './ChatPageModal';

export type ChatFilePreviewRequest = {
  attachment: ChatAttachmentDTO;
  token: string;
  palette: Palette;
  language: Language;
  reduceMotion: boolean;
};

export const ChatFilePreviewContext = createContext<
  ((request: ChatFilePreviewRequest) => void | (() => void)) | undefined
>(undefined);

type FileState =
  | { status: 'loading' }
  | { status: 'ready'; text: string }
  | { status: 'error'; message: string };

export function ChatFilePreviewScreen({
  attachment,
  token,
  palette,
  language,
  reduceMotion,
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
}: ChatFilePreviewRequest & {
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
}) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const closing = useRef(false);
  const currentLanguage = useRef(language);
  currentLanguage.current = language;
  const [attempt, setAttempt] = useState(0);
  const [fileState, setFileState] = useState<FileState>({ status: 'loading' });
  const closeFile = () => {
    if (callOwnsBack || closing.current || !navigation.isFocused()) return;
    closing.current = true;
    navigation.goBack();
  };
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      closing.current = true;
      navigation.dispatch(data.action);
    } else {
      closeFile();
    }
  });
  useAndroidEscape(focused && !callOwnsBack, closeFile);
  useEffect(() => {
    let current = true;
    readChatAttachmentText({ attachment, token })
      .then(text => {
        if (current && !closing.current)
          setFileState({ status: 'ready', text });
      })
      .catch(error => {
        if (!current || closing.current) return;
        setFileState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : textFor(
                  currentLanguage.current,
                  '文件读取失败，请重试。',
                  'Unable to read this file. Try again.',
                ),
        });
      });
    return () => {
      current = false;
    };
  }, [attachment, attempt, token]);

  return (
    <SafeAreaProvider>
      <ChatPageSurface
        backgroundColor={palette.background}
        onBack={closeFile}
        backGestureEnabled={focused && !callOwnsBack}
        reduceMotion={reduceMotion}
        testID="chat-attachment-file-preview"
      >
        <ChatHeader
          title={attachment.filename}
          palette={palette}
          language={language}
          onBack={closeFile}
          backTestID="chat-attachment-file-back"
        />
        <ScrollView contentContainerStyle={styles.preview}>
          {fileState.status === 'loading' ? (
            <ActivityIndicator
              testID="chat-attachment-file-loading"
              color={palette.mint}
            />
          ) : fileState.status === 'ready' ? (
            <Text
              testID="chat-attachment-file-body"
              selectable
              style={[styles.body, { color: palette.text }]}
            >
              {fileState.text}
            </Text>
          ) : (
            <>
              <Text accessibilityRole="alert" style={{ color: palette.rose }}>
                {fileState.message}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (closing.current || callOwnsBack) return;
                  setFileState({ status: 'loading' });
                  setAttempt(value => value + 1);
                }}
                style={[
                  styles.retry,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={{ color: palette.text }}>
                  {textFor(language, '重试', 'Retry')}
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </ChatPageSurface>
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  preview: { padding: 16 },
  body: { fontFamily: 'monospace', fontSize: 14, lineHeight: 21 },
  retry: {
    alignSelf: 'flex-start',
    minHeight: 44,
    marginTop: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
});
