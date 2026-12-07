import React, { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ChatFilePreviewScreen } from '../src/features/messages/ChatFilePreview';
import { ChatImagePreviewScreen } from '../src/features/messages/ChatImagePreview';
import {
  ChatAttachmentPreviewContext,
  type ChatAttachmentPreviewRequest,
} from '../src/features/messages/chatAttachmentPreviewContext';

type PreviewRoutes = {
  Source: undefined;
  ChatFilePreview: undefined;
  ChatImagePreview: undefined;
};

const Stack = createNativeStackNavigator<PreviewRoutes>();

export function ChatAttachmentPreviewHarness({
  children,
}: React.PropsWithChildren) {
  const [navigation] = useState(() =>
    createNavigationContainerRef<PreviewRoutes>(),
  );
  const [preview, setPreview] = useState<ChatAttachmentPreviewRequest>();
  const currentPreview = useRef<typeof preview>(undefined);

  const openPreview = useCallback(
    (request: ChatAttachmentPreviewRequest) => {
      if (
        !navigation.isReady() ||
        navigation.getCurrentRoute()?.name !== 'Source'
      )
        return;
      const destination = request.imagePreview
        ? 'ChatImagePreview'
        : 'ChatFilePreview';
      currentPreview.current = request;
      setPreview(request);
      navigation.navigate(destination);
      return () => {
        if (currentPreview.current !== request) return;
        currentPreview.current = undefined;
        setPreview(undefined);
        if (
          navigation.isReady() &&
          navigation.getCurrentRoute()?.name === destination
        )
          navigation.goBack();
      };
    },
    [navigation],
  );

  const animation = preview?.reduceMotion ? 'none' : 'fade';
  const allowRemoval = () => currentPreview.current !== preview;
  return (
    <NavigationContainer
      ref={navigation}
      onStateChange={state => {
        const request = currentPreview.current;
        if (request && state?.routes.every(route => route.name === 'Source')) {
          currentPreview.current = undefined;
          setPreview(undefined);
          request.imagePreview?.onRemoved();
        }
      }}
    >
      <ChatAttachmentPreviewContext.Provider value={openPreview}>
        <Stack.Navigator>
          <Stack.Screen name="Source">{() => children}</Stack.Screen>
          <Stack.Screen
            name="ChatFilePreview"
            options={{
              presentation: Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
              animation,
              gestureEnabled: false,
            }}
          >
            {() =>
              preview ? (
                <ChatFilePreviewScreen
                  {...preview}
                  callOwnsBack={false}
                  allowRemoval={allowRemoval}
                />
              ) : null
            }
          </Stack.Screen>
          <Stack.Screen
            name="ChatImagePreview"
            options={{
              presentation: Platform.OS === 'ios' ? 'fullScreenModal' : 'card',
              animation,
              gestureEnabled: false,
              statusBarStyle: 'light',
            }}
          >
            {() =>
              preview?.imagePreview ? (
                <ChatImagePreviewScreen
                  imagePreview={preview.imagePreview}
                  callOwnsBack={false}
                  allowRemoval={allowRemoval}
                />
              ) : null
            }
          </Stack.Screen>
        </Stack.Navigator>
      </ChatAttachmentPreviewContext.Provider>
    </NavigationContainer>
  );
}
