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
import { ChatForwardSheet } from '../src/features/messages/ChatForwardSheet';
import {
  ChatForwardContext,
  type ChatForwardSource,
} from '../src/features/messages/ChatForwardRegistration';

export type ChatForwardTestRoutes = {
  Chat: undefined;
  ChatForward: undefined;
};

export const ChatForwardTestStack =
  createNativeStackNavigator<ChatForwardTestRoutes>();

export const chatForwardTestOptions = (reduceMotion: boolean) => ({
  presentation:
    Platform.OS === 'ios' ? ('fullScreenModal' as const) : ('card' as const),
  animation: reduceMotion ? ('none' as const) : ('fade' as const),
  gestureEnabled: false,
});

function RegisteredForwardSheet({
  source,
  allowRemoval,
}: {
  source: ChatForwardSource;
  allowRemoval: () => boolean;
}) {
  const props = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return (
    <ChatForwardSheet
      {...props}
      reduceMotion={true}
      callOwnsBack={false}
      allowRemoval={allowRemoval}
    />
  );
}

export function ChatForwardHarness({ children }: React.PropsWithChildren) {
  const [navigation] = useState(() =>
    createNavigationContainerRef<ChatForwardTestRoutes>(),
  );
  const [source, setSource] = useState<ChatForwardSource>();
  const activeSource = useRef<ChatForwardSource>(undefined);
  const open = useCallback(
    (entry: ChatForwardSource) => {
      if (navigation.getCurrentRoute()?.name !== 'Chat') return;
      activeSource.current = entry;
      setSource(entry);
      navigation.navigate('ChatForward');
      return () => {
        if (activeSource.current !== entry) return;
        activeSource.current = undefined;
        setSource(undefined);
        if (navigation.getCurrentRoute()?.name === 'ChatForward')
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
      <ChatForwardContext.Provider value={open}>
        <ChatForwardTestStack.Navigator>
          <ChatForwardTestStack.Screen name="Chat">
            {() => children}
          </ChatForwardTestStack.Screen>
          <ChatForwardTestStack.Screen
            name="ChatForward"
            options={chatForwardTestOptions(true)}
          >
            {() =>
              source ? (
                <RegisteredForwardSheet
                  source={source}
                  allowRemoval={() => activeSource.current !== source}
                />
              ) : null
            }
          </ChatForwardTestStack.Screen>
        </ChatForwardTestStack.Navigator>
      </ChatForwardContext.Provider>
    </NavigationContainer>
  );
}
