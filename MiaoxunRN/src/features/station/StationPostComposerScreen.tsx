import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { AlertCircle, X } from 'lucide-react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { contactIconAssets } from '../../assets/icons';
import { textFor } from '../../shared/i18n';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { styles } from '../../shared/styles';
import { isLightPalette, ThemeColors } from '../../shared/theme';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../../models/language';
import type { useMiaoxunSession } from '../session';
import { StationPostComposerContent } from './StationPostComposerContent';
import {
  StationPostInitialDraft,
  useStationPostComposer,
} from './useStationPostComposer';

export type StationPostComposerScreenProps = {
  voiceCallOverlay?: React.ReactNode;
  callOwnsBack?: boolean;
  palette: ThemeColors;
  language: Language;
  session: ReturnType<typeof useMiaoxunSession>;
  initialDraft?: StationPostInitialDraft;
  onPublished: () => void;
  onActionError: (error: unknown) => void;
};

export function StationPostComposerScreen({
  voiceCallOverlay,
  callOwnsBack = false,
  palette,
  language,
  session,
  initialDraft,
  onPublished,
  onActionError,
}: StationPostComposerScreenProps) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const isCurrent = useCurrentScope(session.token);
  const allowRemoval = useRef(false);
  const closeRoute = () => {
    if (!isCurrent() || !navigation.isFocused()) return;
    allowRemoval.current = true;
    try {
      navigation.goBack();
    } finally {
      allowRemoval.current = false;
    }
  };
  const composer = useStationPostComposer({
    language,
    session,
    initialDraft,
    onClose: closeRoute,
    onPublished: () => {
      if (!isCurrent() || !navigation.isFocused()) return;
      onPublished();
      closeRoute();
    },
    onActionError,
  });
  const {
    attachments,
    isPublishing,
    isEditingLocked,
    isRestoring,
    pendingAttempt,
    verifyPublication,
    publish,
    publishError,
    requestClose,
    setPublishError,
    uploadedCount,
  } = composer;
  usePreventRemove(true, ({ data }) => {
    if (allowRemoval.current || data.action.type === 'RESET') {
      navigation.dispatch(data.action);
    } else if (navigation.isFocused() && !callOwnsBack) {
      requestClose();
    }
  });
  useAndroidEscape(focused && !callOwnsBack, () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else requestClose();
  });
  const isDark = !isLightPalette(palette);
  const screenColor = isDark ? palette.background : '#E6F4F0';
  const backgroundColor = isDark ? palette.surface : '#FFFFFF';
  const headerColor = isDark ? palette.surface : '#E6F4F0';
  const borderColor = isDark ? palette.border : '#D6EDE7';
  const softColor = isDark ? palette.soft : '#E9F6F2';
  const textColor = isDark ? palette.text : '#000000';
  const secondaryTextColor = isDark
    ? palette.secondaryText
    : 'rgba(0,0,0,0.60)';
  const accentColor = isDark ? palette.mint : '#0B8271';
  const verificationTextStyle = { color: accentColor };

  return (
    <SafeAreaProvider>
      <SafeAreaView
        edges={['top']}
        style={[styles.postComposerScreen, { backgroundColor: headerColor }]}
      >
        <SafeAreaView
          edges={['bottom']}
          style={[styles.postComposerScreen, { backgroundColor: screenColor }]}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.postComposerKeyboard}
          >
            <View
              style={[
                styles.postComposerHeader,
                {
                  backgroundColor: headerColor,
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={textFor(language, '返回', 'Back')}
                disabled={isPublishing}
                onPress={requestClose}
                style={styles.postComposerBack}
              >
                <Image
                  source={contactIconAssets.back}
                  resizeMode="contain"
                  style={[
                    styles.postComposerBackIcon,
                    isDark && { tintColor: palette.text },
                  ]}
                />
              </Pressable>
              <Text style={[styles.postComposerTitle, { color: textColor }]}>
                {textFor(language, '发布动态', 'New Post')}
              </Text>
              <View style={styles.postComposerPublishSlot}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isPublishing && attachments.length
                      ? textFor(
                          language,
                          `正在上传 ${uploadedCount}/${attachments.length}`,
                          `Uploading ${uploadedCount}/${attachments.length}`,
                        )
                      : textFor(language, '发布', 'Post')
                  }
                  accessibilityState={{
                    disabled: isEditingLocked,
                  }}
                  disabled={isEditingLocked}
                  onPress={publish}
                  testID="post-composer-publish"
                  style={[
                    styles.postComposerPublish,
                    { backgroundColor: accentColor },
                    isEditingLocked && styles.disabledButton,
                  ]}
                >
                  {isPublishing ? (
                    <View style={styles.postComposerPublishProgress}>
                      <ActivityIndicator color="#FFFFFF" size="small" />
                      {attachments.length ? (
                        <Text style={styles.postComposerPublishProgressText}>
                          {uploadedCount}/{attachments.length}
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text
                      style={styles.postComposerPublishText}
                      numberOfLines={1}
                    >
                      {textFor(language, '发布', 'Post')}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>

            {publishError ? (
              <View
                accessibilityRole="alert"
                style={styles.postComposerError}
                testID="post-composer-error"
              >
                <AlertCircle color="#D9364F" size={18} strokeWidth={2} />
                <Text style={styles.postComposerErrorText}>{publishError}</Text>
                <Pressable
                  accessibilityLabel={textFor(
                    language,
                    '关闭错误提示',
                    'Dismiss error',
                  )}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setPublishError('')}
                  style={styles.postComposerErrorDismiss}
                >
                  <X color="#D9364F" size={17} strokeWidth={2} />
                </Pressable>
              </View>
            ) : null}

            {pendingAttempt || isRestoring ? (
              <View style={styles.postComposerError}>
                <Text style={styles.postComposerErrorText}>
                  {textFor(
                    language,
                    '请先核验原发布结果，内容与图片会保留。',
                    'Verify the original publication. Your content and images are retained.',
                  )}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    '核验发布结果',
                    'Verify publication',
                  )}
                  disabled={isPublishing}
                  onPress={verifyPublication}
                  style={styles.postComposerBack}
                >
                  <Text style={verificationTextStyle}>
                    {textFor(language, '核验结果', 'Verify')}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <StationPostComposerContent
              accentColor={accentColor}
              backgroundColor={backgroundColor}
              borderColor={borderColor}
              composer={composer}
              isDark={isDark}
              language={language}
              secondaryTextColor={secondaryTextColor}
              softColor={softColor}
              textColor={textColor}
            />
          </KeyboardAvoidingView>
          {focused ? voiceCallOverlay : null}
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
