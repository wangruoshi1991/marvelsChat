import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  GestureResponderEvent,
  Pressable,
  StyleProp,
  View,
  ViewStyle,
} from 'react-native';
import { ThemeColors } from '../../shared/theme';
import { useAIAssist } from './AIAssistProvider';
import {
  AIAssistAction,
  AIAssistObjectReference,
  AIAssistPoint,
} from './aiAssistTypes';

export {
  resolveAIAssistLabelFrame,
  resolveAIAssistTargetLayout,
  resolveAIAssistTargetAtPoint,
} from './assistLayout';
export type { AIAssistTargetLayout } from './assistLayout';
export const aiAssistLongPressDelayMs = 420;
export const aiAssistMenuActionName = 'show-menu';

export type AIAssistGestureHandle = {
  measureInWindow: (callback: (frame: SurfaceFrame | null) => void) => void;
  activateAt: (point?: AIAssistPoint, target?: AIAssistGestureTarget) => void;
  openAt: (point: AIAssistPoint, target?: AIAssistGestureTarget) => void;
  moveTo: (point: AIAssistPoint) => void;
  releaseAt: (point: AIAssistPoint) => void;
  cancel: () => void;
};
type SurfaceFrame = AIAssistPoint & { width: number; height: number };
export type AIAssistGestureTarget = {
  actions?: AIAssistAction[];
  object?: AIAssistObjectReference;
  measureInWindow?: AIAssistGestureHandle['measureInWindow'];
};
type PendingBridgeGesture = {
  revision: number;
  origin?: AIAssistPoint;
  move?: AIAssistPoint;
  release?: AIAssistPoint;
};

export const AIAssistGestureSurface = forwardRef<
  AIAssistGestureHandle,
  {
    object: AIAssistObjectReference;
    actions: AIAssistAction[];
    palette: ThemeColors;
    children: React.ReactNode;
    onActiveChange?: (active: boolean) => void;
    onPress?: (event: GestureResponderEvent) => void;
    keepOpenOnStationaryRelease?: boolean;
    contextMenuLabel?: string;
    onTouchStart?: (event: GestureResponderEvent) => void;
    onTouchMove?: (event: GestureResponderEvent) => void;
    onTouchEnd?: (event: GestureResponderEvent) => void;
    onTouchCancel?: () => void;
    style?: StyleProp<ViewStyle>;
    testID?: string;
    passive?: boolean;
    accessible?: boolean;
    accessibilityLabel?: string;
    accessibilityHint?: string;
    extraAccessibilityActions?: { name: string; label: string }[];
    onExtraAccessibilityAction?: (name: string) => void;
  }
>(function AIAssistGestureSurfaceComponent(
  {
    object,
    actions,
    children,
    onActiveChange,
    onPress,
    keepOpenOnStationaryRelease,
    contextMenuLabel,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
    style,
    testID = 'ai-assist-surface',
    passive,
    accessible = true,
    accessibilityLabel,
    accessibilityHint,
    extraAccessibilityActions,
    onExtraAccessibilityAction,
  },
  ref,
) {
  const assist = useAIAssist();
  const sourceId = useId();
  const viewRef = useRef<View>(null);
  const revisionRef = useRef(0);
  const bridgeGestureRef = useRef<PendingBridgeGesture | null>(null);
  const active = assist.activeSourceId === sourceId;
  const { open, dismiss, move, release, getGeneration } = assist;
  const measureInWindow = useCallback(
    (callback: (frame: SurfaceFrame | null) => void) => {
      const view = viewRef.current;
      if (!view) {
        callback(null);
        return;
      }
      view.measureInWindow((x, y, width, height) => {
        callback(
          viewRef.current === view && width > 0 && height > 0
            ? { x, y, width, height }
            : null,
        );
      });
    },
    [],
  );
  const openAt = useCallback(
    (point: AIAssistPoint, target?: AIAssistGestureTarget) =>
      open({
        object: target?.object ?? object,
        actions: target?.actions ?? actions,
        point,
        sourceId,
        hapticOnOpen: true,
        keepOpenOnStationaryRelease,
      }),
    [actions, keepOpenOnStationaryRelease, object, open, sourceId],
  );
  const activateAt = useCallback(
    (point?: AIAssistPoint, target?: AIAssistGestureTarget) => {
      const revision = ++revisionRef.current;
      const generation = getGeneration();
      bridgeGestureRef.current = { revision };
      const measure = target?.measureInWindow ?? measureInWindow;
      measure(frame => {
        const gesture = bridgeGestureRef.current;
        if (
          revision !== revisionRef.current ||
          gesture?.revision !== revision ||
          generation !== getGeneration() ||
          !frame
        ) {
          if (gesture?.revision === revision) bridgeGestureRef.current = null;
          return;
        }
        const { x, y, width, height } = frame;
        gesture.origin = { x, y };
        openAt(
          {
            x: x + (point?.x ?? width / 2),
            y: y + (point?.y ?? height / 2),
          },
          target,
        );
        if (gesture.move) {
          move({ x: x + gesture.move.x, y: y + gesture.move.y }, sourceId);
        }
        if (gesture.release) {
          release(
            { x: x + gesture.release.x, y: y + gesture.release.y },
            sourceId,
          );
        }
      });
    },
    [getGeneration, measureInWindow, move, openAt, release, sourceId],
  );
  useImperativeHandle(
    ref,
    () => ({
      measureInWindow,
      activateAt,
      openAt,
      moveTo: point => {
        const gesture = bridgeGestureRef.current;
        if (!gesture) return;
        gesture.move = point;
        if (gesture.origin) {
          move(
            {
              x: gesture.origin.x + point.x,
              y: gesture.origin.y + point.y,
            },
            sourceId,
          );
        }
      },
      releaseAt: point => {
        const gesture = bridgeGestureRef.current;
        if (!gesture) return;
        gesture.release = point;
        if (gesture.origin) {
          release(
            {
              x: gesture.origin.x + point.x,
              y: gesture.origin.y + point.y,
            },
            sourceId,
          );
        }
      },
      cancel: () => {
        revisionRef.current += 1;
        bridgeGestureRef.current = null;
        dismiss(sourceId);
      },
    }),
    [activateAt, dismiss, measureInWindow, move, openAt, release, sourceId],
  );
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  useEffect(() => {
    revisionRef.current += 1;
    bridgeGestureRef.current = null;
    return () => {
      revisionRef.current += 1;
      bridgeGestureRef.current = null;
      dismiss(sourceId);
    };
  }, [dismiss, sourceId, assist.routeKey]);
  const handleTouchMove = (event: GestureResponderEvent) => {
    move({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }, sourceId);
    onTouchMove?.(event);
  };
  const handleTouchEnd = (event: GestureResponderEvent) => {
    release(
      { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY },
      sourceId,
    );
    onTouchEnd?.(event);
  };
  const handleTouchCancel = () => {
    revisionRef.current += 1;
    bridgeGestureRef.current = null;
    dismiss(sourceId);
    onTouchCancel?.();
  };
  if (passive)
    return (
      <View
        ref={viewRef}
        collapsable={false}
        style={style}
        testID={testID}
        onTouchStart={onTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        {children}
      </View>
    );
  return (
    <Pressable
      ref={viewRef}
      collapsable={false}
      style={style}
      testID={testID}
      accessible={accessible}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ||
        (typeof object.metadata?.content === 'string' && object.metadata.content
          ? object.metadata.content
          : object.title)
      }
      accessibilityHint={accessibilityHint || '长按查看内容操作'}
      accessibilityActions={[
        { name: aiAssistMenuActionName, label: contextMenuLabel || '内容操作' },
        ...(extraAccessibilityActions ?? []),
      ]}
      onAccessibilityAction={event => {
        const { actionName } = event.nativeEvent;
        if (actionName === aiAssistMenuActionName) activateAt();
        else onExtraAccessibilityAction?.(actionName);
      }}
      delayLongPress={aiAssistLongPressDelayMs}
      onPress={onPress}
      onLongPress={event => {
        openAt({
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
        });
      }}
      onTouchStart={onTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
    >
      {children}
    </Pressable>
  );
});
