import { ChatPageVisibility } from '../ChatPageSurface';
import React from 'react';
import { Platform, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated from 'react-native-reanimated';
import { styles } from '../../../shared/styles';
import { iosBackEdge } from '../../../shared/gestures/useIOSBackGesture';
import type { ChatScreenProps } from './chatScreenTypes';
import { useChatSession } from './useChatSession';
import { useChatMentionConfirmation } from './useChatMentionConfirmation';
import { useChatDismiss } from './useChatDismiss';
import { useChatViewport } from './useChatViewport';
import { useChatControls } from './useChatControls';
import { useChatSend } from './useChatSend';
import { ChatTimelineView } from './ChatTimelineView';
import { ChatInputArea } from './ChatInputArea';
import { ChatSheets } from './ChatSheets';

export type { MessageTab, UserAvatarRenderer } from '../messageTypes';
export type {
  ComposerPreparationResult,
  ComposerToolTarget,
  ChatDraftSnapshot,
} from './chatScreenTypes';

export function ChatScreen(screen: ChatScreenProps) {
  const session = useChatSession(screen);
  const confirmMentionEveryone = useChatMentionConfirmation({
    screen,
    session,
  });
  const dismiss = useChatDismiss({ screen, session });
  const viewport = useChatViewport({ screen, session, dismiss });
  const controls = useChatControls({ screen, session, dismiss, viewport });
  const sending = useChatSend({
    screen,
    session,
    dismiss,
    viewport,
    confirmMentionEveryone,
  });
  const viewProps = { screen, session, dismiss, viewport, controls, sending };
  const { routeFocused = true, renderBackGuard } = screen;
  const { chatScreenRef, safeAreaInsets } = session;
  const { isChatInteractionBlocked } = dismiss;
  const { messagePalette, receipts } = viewport;
  const { reportChatPageVisibility } = receipts;
  const { backFromChat, chatSwipeStyle, keyboardSurfaceStyle, backGesture } =
    controls;
  return (
    <ChatPageVisibility.Provider value={reportChatPageVisibility}>
      <View
        ref={chatScreenRef}
        collapsable={false}
        style={styles.chatScreen}
        onAccessibilityEscape={backFromChat}
      >
        <Reanimated.View
          testID="chat-swipe-surface"
          style={[
            styles.chatSwipeSurface,
            {
              backgroundColor: messagePalette.background,
              paddingTop: safeAreaInsets.top,
            },
            chatSwipeStyle,
          ]}
        >
          <Reanimated.View
            testID="chat-keyboard-surface"
            style={[styles.chatSwipeSurface, keyboardSurfaceStyle]}
          >
            <ChatTimelineView {...viewProps} />
            <ChatInputArea {...viewProps} />
            <View
              pointerEvents="none"
              testID="chat-bottom-safe-area"
              style={{
                height: safeAreaInsets.bottom,
                backgroundColor: messagePalette.surface,
              }}
            />
            {renderBackGuard?.(backFromChat)}
            {Platform.OS === 'ios' &&
            routeFocused &&
            !isChatInteractionBlocked ? (
              <GestureDetector gesture={backGesture}>
                <View
                  testID="chat-back-edge"
                  accessible={false}
                  importantForAccessibility="no"
                  style={[iosBackEdge, { bottom: safeAreaInsets.bottom }]}
                />
              </GestureDetector>
            ) : null}
          </Reanimated.View>
        </Reanimated.View>
        <ChatSheets {...viewProps} />
      </View>
    </ChatPageVisibility.Provider>
  );
}
