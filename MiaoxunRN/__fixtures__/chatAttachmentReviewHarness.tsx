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
  useIsFocused,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ChatAttachmentReviewScreen } from '../src/features/messages/ChatAttachmentReview';
import {
  ChatAttachmentReviewContext,
  type ChatAttachmentReviewSource,
} from '../src/features/messages/ChatAttachmentReviewRegistration';
import { ChatPhotoAlbumScreen } from '../src/features/messages/ChatPhotoAlbum';
import {
  ChatPhotoAlbumContext,
  type ChatPhotoAlbumSource,
} from '../src/features/messages/ChatPhotoAlbumRegistration';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { useReduceMotion } from '../src/shared/useReduceMotion';

export type ChatAttachmentReviewTestRoutes = {
  Chat: undefined;
  ChatAttachmentReview: undefined;
  ChatPhotoAlbum: undefined;
};

type RegisteredRoute =
  | { name: 'ChatAttachmentReview'; source: ChatAttachmentReviewSource }
  | { name: 'ChatPhotoAlbum'; source: ChatPhotoAlbumSource };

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

function RegisteredPhotoAlbum({
  source,
  reduceMotion,
  allowRemoval,
}: {
  source: ChatPhotoAlbumSource;
  reduceMotion: boolean;
  allowRemoval: () => boolean;
}) {
  const props = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return (
    <ChatPhotoAlbumScreen
      {...props}
      reduceMotion={reduceMotion}
      callOwnsBack={false}
      allowRemoval={allowRemoval}
    />
  );
}

function ChatReviewOrigin(props: React.ComponentProps<typeof ChatScreen>) {
  const focused = useIsFocused();
  return <ChatScreen {...props} routeFocused={focused} />;
}

export function ChatScreenWithAttachmentReview(
  props: React.ComponentProps<typeof ChatScreen>,
) {
  const [navigation] = useState(() =>
    createNavigationContainerRef<ChatAttachmentReviewTestRoutes>(),
  );
  const [route, setRoute] = useState<RegisteredRoute>();
  const activeRoute = useRef<RegisteredRoute>(undefined);
  const reduceMotion = useReduceMotion();
  const open = useCallback(
    (entry: RegisteredRoute) => {
      if (
        !navigation.isReady() ||
        navigation.getCurrentRoute()?.name !== 'Chat'
      )
        return;
      activeRoute.current = entry;
      setRoute(entry);
      navigation.navigate(entry.name);
      return () => {
        if (activeRoute.current !== entry) return;
        activeRoute.current = undefined;
        setRoute(undefined);
        if (
          navigation.isReady() &&
          navigation.getCurrentRoute()?.name === entry.name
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
          activeRoute.current &&
          state?.routes.every(entry => entry.name === 'Chat')
        ) {
          activeRoute.current = undefined;
          setRoute(undefined);
        }
      }}
    >
      <ChatAttachmentReviewContext.Provider
        value={source => open({ name: 'ChatAttachmentReview', source })}
      >
        <ChatPhotoAlbumContext.Provider
          value={source => open({ name: 'ChatPhotoAlbum', source })}
        >
          <ChatAttachmentReviewTestStack.Navigator>
            <ChatAttachmentReviewTestStack.Screen name="Chat">
              {() => <ChatReviewOrigin {...props} />}
            </ChatAttachmentReviewTestStack.Screen>
            <ChatAttachmentReviewTestStack.Screen
              name="ChatAttachmentReview"
              options={chatAttachmentReviewTestOptions(reduceMotion)}
            >
              {() =>
                route?.name === 'ChatAttachmentReview' ? (
                  <RegisteredAttachmentReview
                    source={route.source}
                    reduceMotion={reduceMotion}
                    allowRemoval={() => activeRoute.current !== route}
                  />
                ) : null
              }
            </ChatAttachmentReviewTestStack.Screen>
            <ChatAttachmentReviewTestStack.Screen
              name="ChatPhotoAlbum"
              options={chatAttachmentReviewTestOptions(reduceMotion)}
            >
              {() =>
                route?.name === 'ChatPhotoAlbum' ? (
                  <RegisteredPhotoAlbum
                    source={route.source}
                    reduceMotion={reduceMotion}
                    allowRemoval={() => activeRoute.current !== route}
                  />
                ) : null
              }
            </ChatAttachmentReviewTestStack.Screen>
          </ChatAttachmentReviewTestStack.Navigator>
        </ChatPhotoAlbumContext.Provider>
      </ChatAttachmentReviewContext.Provider>
    </NavigationContainer>
  );
}
