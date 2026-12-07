import React, { useLayoutEffect, useRef } from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
// Keep the existing task window while its nested overlays move to Sheet.
// eslint-disable-next-line no-restricted-imports
import { BackHandler, Modal, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
  useRequestCloseSheet,
} from '../shared/overlay/OverlayHost';
import { useAndroidEscape } from '../shared/overlay/useAndroidEscape';

type Props = React.PropsWithChildren<{
  backgroundColor: string;
  onRequestClose: () => void;
  onShow?: () => void;
}>;

export function TaskModal(props: Props) {
  return (
    <OverlayProvider>
      <TaskModalWindow {...props} />
    </OverlayProvider>
  );
}

type TaskScreenProps = Omit<Props, 'onShow'> & {
  open: boolean;
  owner: string;
  allowRemoval: () => boolean;
  callOverlay?: React.ReactNode;
};

export function androidTaskScreenOptions(
  reduceMotion: boolean,
): NativeStackNavigationOptions {
  return {
    presentation: 'transparentModal',
    // The Android app resources supply the original Dialog's short slide for this option.
    animation: reduceMotion ? 'none' : 'fade_from_bottom',
    gestureEnabled: false,
  };
}

export function AndroidTaskScreen(props: TaskScreenProps) {
  return (
    <OverlayProvider scope={props.owner}>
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
  children,
}: TaskScreenProps) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const requestCloseSheet = useRequestCloseSheet();
  const close = React.useCallback(() => {
    if (open && !requestCloseSheet?.()) onRequestClose();
    return true;
  }, [open, requestCloseSheet, onRequestClose]);
  useAndroidEscape(focused, close);
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  }, [close]);
  useLayoutEffect(() => {
    if (!focused) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () =>
      closeRef.current(),
    );
    return () => back.remove();
  }, [focused]);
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

function TaskModalWindow({
  backgroundColor,
  children,
  onRequestClose,
  onShow,
}: Props) {
  const requestCloseSheet = useRequestCloseSheet();
  return (
    <Modal
      visible
      onShow={onShow}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (!requestCloseSheet?.()) onRequestClose();
      }}
    >
      <TaskSurface backgroundColor={backgroundColor}>{children}</TaskSurface>
    </Modal>
  );
}

function TaskSurface({
  children,
  backgroundColor,
  interactive = true,
}: React.PropsWithChildren<{
  backgroundColor: string;
  interactive?: boolean;
}>) {
  return (
    <SafeAreaProvider>
      <OverlayContent>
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
