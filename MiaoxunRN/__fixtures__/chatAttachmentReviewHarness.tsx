import React, {
  useCallback,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Platform } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ChatAttachmentReviewScreen } from '../src/features/messages/ChatAttachmentReview';
import {
  ChatAttachmentReviewContext,
  type ChatAttachmentReviewSource,
} from '../src/features/messages/ChatAttachmentReviewRegistration';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { useReduceMotion } from '../src/shared/useReduceMotion';

export type ChatAttachmentReviewTestRoutes = {
  Chat: undefined;
  ChatAttachmentReview: undefined;
};

export const ChatAttachmentReviewTestStack =
  createNativeStackNavigator<ChatAttachmentReviewTestRoutes>();

export const chatAttachmentReviewTestOptions = (reduceMotion: boolean) => ({
  presentation:
    Platform.OS === 'ios' ? ('fullScreenModal' as const) : ('card' as const),
  animation: reduceMotion ? ('none' as const) : ('fade' as const),
  gestureEnabled: false,
});

function RegisteredAttachmentReview({
  source,
  reduceMotion,
  allowRemoval,
}: {
  source: ChatAttachmentReviewSource;
  reduceMotion: boolean;
  allowRemoval: () => boolean;
}) {
  const props = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return (
    <ChatAttachmentReviewScreen
      {...props}
      reduceMotion={reduceMotion}
      callOwnsBack={false}
      allowRemoval={allowRemoval}
    />
  );
}

export function ChatScreenWithAttachmentReview(
  props: React.ComponentProps<typeof ChatScreen>,
) {
  const [navigation] = useState(() =>
    createNavigationContainerRef<ChatAttachmentReviewTestRoutes>(),
  );
  const [source, setSource] = useState<ChatAttachmentReviewSource>();
  const activeSource = useRef<ChatAttachmentReviewSource>(undefined);
  const reduceMotion = useReduceMotion();
  const open = useCallback(
    (entry: ChatAttachmentReviewSource) => {
      if (
        !navigation.isReady() ||
        navigation.getCurrentRoute()?.name !== 'Chat'
      )
        return;
      activeSource.current = entry;
      setSource(entry);
      navigation.navigate('ChatAttachmentReview');
      return () => {
        if (activeSource.current !== entry) return;
        activeSource.current = undefined;
        setSource(undefined);
        if (
          navigation.isReady() &&
          navigation.getCurrentRoute()?.name === 'ChatAttachmentReview'
        )
          navigation.goBack();
      };
    },
    [navigation],
  );
  return (
    <NavigationContainer
      ref={navigation}
      onStateChange={state => {
        if (
          activeSource.current &&
          state?.routes.every(route => route.name === 'Chat')
        ) {
          activeSource.current = undefined;
          setSource(undefined);
        }
      }}
    >
      <ChatAttachmentReviewContext.Provider value={open}>
        <ChatAttachmentReviewTestStack.Navigator>
          <ChatAttachmentReviewTestStack.Screen name="Chat">
            {() => <ChatScreen {...props} />}
          </ChatAttachmentReviewTestStack.Screen>
          <ChatAttachmentReviewTestStack.Screen
            name="ChatAttachmentReview"
            options={chatAttachmentReviewTestOptions(reduceMotion)}
          >
            {() =>
              source ? (
                <RegisteredAttachmentReview
                  source={source}
                  reduceMotion={reduceMotion}
                  allowRemoval={() => activeSource.current !== source}
                />
              ) : null
            }
          </ChatAttachmentReviewTestStack.Screen>
        </ChatAttachmentReviewTestStack.Navigator>
      </ChatAttachmentReviewContext.Provider>
    </NavigationContainer>
  );
}
