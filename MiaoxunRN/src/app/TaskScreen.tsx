import React, { useLayoutEffect, useRef } from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
  useRequestCloseSheet,
} from '../shared/overlay/OverlayHost';
import { useAndroidEscape } from '../shared/overlay/useAndroidEscape';

type TaskScreenProps = React.PropsWithChildren<{
  backgroundColor: string;
  onRequestClose: () => void;
  callExpanded?: boolean;
  open: boolean;
  owner: string;
  allowRemoval: () => boolean;
  callOverlay?: React.ReactNode;
  callOwnsBack?: boolean;
}>;

export function androidFullScreenSlideOptions(
  reduceMotion: boolean,
): NativeStackNavigationOptions {
  return {
    presentation: 'transparentModal',
    // Android uses the same short slide as the React Native Dialog.
    animation: reduceMotion ? 'none' : 'fade_from_bottom',
    gestureEnabled: false,
  };
}

export function TaskScreen(props: TaskScreenProps) {
  return (
    <OverlayProvider scope={props.owner} suspendSheets={props.callExpanded}>
      <TaskScreenContent {...props} />
    </OverlayProvider>
  );
}

function TaskScreenContent({
  backgroundColor,
  open,
  owner,
  allowRemoval,
  onRequestClose,
  callOverlay,
  callExpanded,
  callOwnsBack = callExpanded,
  children,
}: TaskScreenProps) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const requestCloseSheet = useRequestCloseSheet();
  const close = React.useCallback(() => {
    if (callOwnsBack) return false;
    if (open && !requestCloseSheet?.()) onRequestClose();
    return true;
  }, [callOwnsBack, open, requestCloseSheet, onRequestClose]);
  useAndroidEscape(focused && !callOwnsBack, close);
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  }, [close]);
  useLayoutEffect(() => {
    if (Platform.OS !== 'android' || !focused || callOwnsBack) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () =>
      closeRef.current(),
    );
    return () => back.remove();
  }, [callOwnsBack, focused]);
  usePreventRemove(open, ({ data }) => {
    if (allowRemoval()) navigation.dispatch(data.action);
    else if (navigation.isFocused()) close();
  });
  // Keep the same account's last content visible through the native pop.
  const previous = useRef<{ owner: string; children: React.ReactNode } | null>(
    null,
  );
  useLayoutEffect(() => {
    if (open) previous.current = { owner, children };
  }, [open, owner, children]);
  return (
    <TaskSurface
      backgroundColor={backgroundColor}
      interactive={open && focused}
      callExpanded={callExpanded}
    >
      {open
        ? children
        : previous.current?.owner === owner
        ? previous.current.children
        : null}
      {open && focused ? callOverlay : null}
    </TaskSurface>
  );
}

function TaskSurface({
  children,
  backgroundColor,
  interactive = true,
  callExpanded,
}: React.PropsWithChildren<{
  backgroundColor: string;
  interactive?: boolean;
  callExpanded?: boolean;
}>) {
  return (
    <SafeAreaProvider>
      <OverlayContent accessibilityHidden={callExpanded}>
        <SafeAreaView
          pointerEvents={interactive ? 'auto' : 'none'}
          accessibilityElementsHidden={!interactive}
          importantForAccessibility={
            interactive ? 'auto' : 'no-hide-descendants'
          }
          style={[styles.content, { backgroundColor }]}
        >
          {children}
        </SafeAreaView>
      </OverlayContent>
      <OverlayHost withinScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ content: { flex: 1 } });
