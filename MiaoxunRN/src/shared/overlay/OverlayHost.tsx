import React, {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import {
  BackHandler,
  DeviceEventEmitter,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  initialWindowMetrics,
  SafeAreaProvider,
} from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { scheduleOnRN } from 'react-native-worklets';
import { styles } from '../styles';
import type { Palette } from '../theme';

type SheetProps = {
  children: React.ReactNode;
  id?: string;
  needsViewController?: boolean;
  enterDuration: number;
  exitDuration: number;
  onRequestClose: () => void;
  onShow?: () => void;
  onDismiss?: () => void;
};

type SheetEntry = SheetProps & {
  id: string;
  owner: object;
  exiting: boolean;
};

function createOverlayStore() {
  let entries: readonly SheetEntry[] = [];
  let suspended = false;
  let active = true;
  let focusFrame: number | null = null;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  const belongsTo = (id: string, owner: object) =>
    entries.find(entry => entry.id === id && entry.owner === owner);
  const cancelFocus = () => {
    if (focusFrame !== null) cancelAnimationFrame(focusFrame);
    focusFrame = null;
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => entries,
    isBlocking: () => !suspended && entries.length > 0,
    setActive(value: boolean) {
      active = value;
      if (!value) cancelFocus();
    },
    upsert(entry: SheetEntry, register = false) {
      const current = entries.find(item => item.id === entry.id);
      if (!register && (!current || current.owner !== entry.owner)) return;
      cancelFocus();
      entries = current
        ? entries.map(item => (item === current ? entry : item))
        : [...entries, entry];
      notify();
    },
    remove(id: string, owner: object) {
      const current = belongsTo(id, owner);
      if (!current || current.exiting) return;
      entries = suspended
        ? entries.filter(item => item !== current)
        : entries.map(item =>
            item === current ? { ...current, exiting: true } : item,
          );
      notify();
    },
    muteSheets(value: boolean) {
      if (suspended === value) return;
      suspended = value;
      if (value) {
        cancelFocus();
        entries = entries.filter(entry => !entry.exiting);
      }
      notify();
    },
    requestClose() {
      const current = active && !suspended ? entries.at(-1) : undefined;
      if (!current) return false;
      if (!current.exiting) current.onRequestClose();
      // A busy sheet can reject its close action and still owns this Back.
      return true;
    },
    didShow(id: string, owner: object) {
      const current = belongsTo(id, owner);
      if (current && !current.exiting && entries.at(-1) === current)
        current.onShow?.();
    },
    finishExit(id: string, owner: object) {
      const current = belongsTo(id, owner);
      if (!current?.exiting) return;
      const shouldRestoreFocus = !suspended && entries.at(-1) === current;
      entries = entries.filter(item => item !== current);
      notify();
      if (shouldRestoreFocus && current.onDismiss) {
        cancelFocus();
        focusFrame = requestAnimationFrame(() => {
          focusFrame = null;
          if (active && !suspended) current.onDismiss?.();
        });
      }
    },
  };
}

type OverlayStore = ReturnType<typeof createOverlayStore>;
let nextEscapeOwner = 0;

const Context = createContext<{
  store: OverlayStore;
  suspendSheets: boolean;
} | null>(null);

function useOverlayContext() {
  const value = useContext(Context);
  if (!value)
    throw new Error('OverlayProvider must contain sheets and their host.');
  return value;
}

export function useRequestCloseSheet() {
  return useContext(Context)?.store.requestClose;
}

export function OverlayProvider({
  children,
  scope,
  suspendSheets = false,
}: {
  children: React.ReactNode;
  /** Replacing the route or account drops entries and callbacks from the old scope. */
  scope?: string;
  suspendSheets?: boolean;
}) {
  const store = useMemo(createOverlayStore, [scope]);
  useLayoutEffect(() => {
    store.setActive(true);
    return () => store.setActive(false);
  }, [store]);
  useLayoutEffect(() => {
    store.muteSheets(suspendSheets);
  }, [store, suspendSheets]);
  const value = useMemo(
    () => ({ store, suspendSheets }),
    [store, suspendSheets],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function OverlayContent({ children }: { children: React.ReactNode }) {
  const { store, suspendSheets } = useOverlayContext();
  const hasSheet = useSyncExternalStore(store.subscribe, store.isBlocking);
  const blocking = hasSheet && !suspendSheets;
  return (
    <View
      style={overlayStyles.content}
      accessibilityElementsHidden={blocking}
      importantForAccessibility={blocking ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </View>
  );
}

/** Registers content with its owning scope without adding a native window. */
export function Sheet({ id, ...props }: SheetProps) {
  const { store } = useOverlayContext();
  const generatedId = useId();
  const key = id ?? generatedId;
  const origin = useRef(store);
  const owner = useRef({}).current;
  const latest = useRef(props);
  latest.current = props;
  useLayoutEffect(() => {
    if (origin.current !== store) return;
    store.upsert({ ...latest.current, id: key, owner, exiting: false }, true);
    return () => store.remove(key, owner);
  }, [store, key, owner]);
  useLayoutEffect(() => {
    if (origin.current === store)
      store.upsert({ ...props, id: key, owner, exiting: false });
  });
  return null;
}

function SheetLayer({
  entry,
  store,
  top,
  suspended,
  covered,
}: {
  entry: SheetEntry;
  store: OverlayStore;
  top: boolean;
  suspended: boolean;
  covered: boolean;
}) {
  const { id, owner, exiting, enterDuration, exitDuration } = entry;
  const opacity = useSharedValue(enterDuration > 0 ? 0 : 1);
  const shown = useRef<object | null>(null);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  useLayoutEffect(() => {
    if (suspended) {
      opacity.value = 1;
      return;
    }
    if (!exiting && !top) {
      opacity.value = 1;
      return;
    }

    let current = true;
    const reportCompletion = () => {
      if (!current) return;
      if (exiting) {
        store.finishExit(id, owner);
        return;
      }
      if (shown.current === owner) return;
      shown.current = owner;
      store.didShow(id, owner);
    };
    const duration = exiting ? exitDuration : enterDuration;
    const target = exiting ? 0 : 1;
    if (duration <= 0) {
      opacity.value = target;
      reportCompletion();
      return;
    }
    opacity.value = withTiming(
      target,
      {
        duration,
        easing:
          Platform.OS === 'android'
            ? Easing.in(Easing.quad)
            : Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.Never,
      },
      finished => {
        if (finished) scheduleOnRN(reportCompletion);
      },
    );
    return () => {
      current = false;
      cancelAnimation(opacity);
    };
  }, [
    enterDuration,
    exitDuration,
    exiting,
    id,
    opacity,
    owner,
    store,
    suspended,
    top,
  ]);

  const interactive = top && !suspended && !exiting;
  return (
    <Animated.View
      testID={top ? 'overlay-top-sheet' : undefined}
      pointerEvents={top && !suspended ? 'auto' : 'none'}
      style={[
        StyleSheet.absoluteFill,
        (suspended || covered) && overlayStyles.hidden,
        animated,
      ]}
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}
      accessibilityViewIsModal={interactive}
      onAccessibilityEscape={interactive ? store.requestClose : undefined}
    >
      <View
        pointerEvents={interactive ? 'auto' : 'none'}
        style={overlayStyles.content}
      >
        {entry.children}
      </View>
    </Animated.View>
  );
}

/** A window-level sibling of the navigator for overlays that survive routes. */
export function OverlayHost({ children }: { children?: React.ReactNode }) {
  const { store, suspendSheets } = useOverlayContext();
  const entries = useSyncExternalStore(store.subscribe, store.snapshot);
  const blocking = !suspendSheets && entries.length > 0;
  useLayoutEffect(() => {
    if (Platform.OS !== 'android' || !blocking) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      store.requestClose,
    );
    const keys = NativeModules.MiaoxunOverlayKeys as {
      setEscapeOwner: (value: string | null) => void;
    };
    const owner = String(++nextEscapeOwner);
    const escape = DeviceEventEmitter.addListener(
      'miaoxunOverlayEscape',
      (currentOwner: string) => {
        if (currentOwner === owner) store.requestClose();
      },
    );
    keys.setEscapeOwner(owner);
    return () => {
      subscription.remove();
      escape.remove();
      keys.setEscapeOwner(null);
    };
  }, [blocking, store]);
  if (!entries.length && !children) return null;
  const ios = Platform.OS === 'ios';
  const top = entries.at(-1);
  const controllerEntries = ios
    ? entries.filter(entry => entry.needsViewController)
    : [];
  const windowEntries = ios
    ? entries.filter(entry => !entry.needsViewController)
    : entries;
  const lastController = controllerEntries.at(-1);
  const controllerIndex = lastController ? entries.indexOf(lastController) : -1;
  const renderSheets = (
    layerEntries: readonly SheetEntry[],
    inController: boolean,
  ) => (
    <View
      collapsable={false}
      pointerEvents={suspendSheets ? 'none' : 'box-none'}
      style={[StyleSheet.absoluteFill, suspendSheets && overlayStyles.hidden]}
    >
      <SafeAreaProvider
        initialMetrics={initialWindowMetrics}
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
      >
        {layerEntries.map(entry => (
          <SheetLayer
            key={entry.id}
            entry={entry}
            store={store}
            top={entry === top}
            suspended={suspendSheets}
            covered={!inController && entries.indexOf(entry) < controllerIndex}
          />
        ))}
      </SafeAreaProvider>
    </View>
  );
  const topInController = ios && top?.needsViewController;
  const windowLayer = (
    <View
      testID={topInController ? undefined : 'app-overlay-host'}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {windowEntries.length ? renderSheets(windowEntries, false) : null}
      {children}
    </View>
  );
  if (!ios) return windowLayer;
  return (
    <>
      {/* A UIKit modal needs its presenting view controller in the responder chain. */}
      {controllerEntries.length ? (
        <View
          testID={topInController ? 'app-overlay-host' : undefined}
          pointerEvents="box-none"
          style={StyleSheet.absoluteFill}
        >
          {renderSheets(controllerEntries, true)}
        </View>
      ) : null}
      {windowEntries.length || children ? (
        <FullWindowOverlay
          unstable_accessibilityContainerViewIsModal={
            blocking && !topInController
          }
        >
          {windowLayer}
        </FullWindowOverlay>
      ) : null}
    </>
  );
}

export function Toast({
  message,
  palette,
}: {
  message: string;
  palette: Palette;
}) {
  return (
    <View testID="app-toast" pointerEvents="none" style={styles.toastWrap}>
      <View style={[styles.toast, { backgroundColor: palette.text }]}>
        <Text style={[styles.toastText, { color: palette.background }]}>
          {message}
        </Text>
      </View>
    </View>
  );
}

const overlayStyles = StyleSheet.create({
  content: { flex: 1, minHeight: 0 },
  hidden: { display: 'none' },
});
