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
  AppState,
  type AppStateStatus,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type EasingFunction,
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
import type { ThemeColors } from '../theme';
import { ThemeProvider, useOptionalTheme } from '../theme/ThemeProvider';
import { useAndroidEscape } from './useAndroidEscape';

type SheetProps = {
  children: React.ReactNode;
  /** Override what stays visible while the sheet is closing. */
  exitContent?: React.ReactNode;
  /** A private view can allow exit animation only after an explicit close. */
  animateExit?: () => boolean;
  /** Drop private content if the app leaves the foreground during its exit. */
  discardExitOnBackground?: boolean;
  id?: string;
  needsViewController?: boolean;
  transition?: 'slide';
  easing?: EasingFunction;
  enterDuration: number;
  exitDuration: number;
  onRequestClose: () => void;
  onShow?: () => void;
  onDismiss?: () => void;
};

type PopoverProps = {
  children: React.ReactNode;
  onRequestClose: () => void;
  testID?: string;
};

type OverlayRegistration =
  | (SheetProps & { kind: 'sheet' })
  | (Pick<PopoverProps, 'onRequestClose'> & { kind: 'popover' });

type OverlayEntry = OverlayRegistration & {
  id: string;
  owner: object;
  exiting: boolean;
};
type SheetEntry = Extract<OverlayEntry, { kind: 'sheet' }>;

/** Fits the measured 500ms UIKit modal transitions. */
export function iosModalEasing(progress: number) {
  'worklet';
  const time = 9 * progress;
  return (1 - (1 + time) * Math.exp(-time)) / (1 - 10 * Math.exp(-9));
}

function topOverlay(entries: readonly OverlayEntry[]) {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index].kind === 'sheet') return entries[index];
  }
  return entries.at(-1);
}

function createOverlayStore() {
  let entries: readonly OverlayEntry[] = [];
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
    hidesContent: () => !suspended && topOverlay(entries)?.kind === 'sheet',
    setActive(value: boolean) {
      active = value;
      if (!value) cancelFocus();
    },
    upsert(entry: OverlayEntry, register = false) {
      const current = entries.find(item => item.id === entry.id);
      if (!register && (!current || current.owner !== entry.owner)) return;
      cancelFocus();
      entries = current
        ? entries.map(item => (item === current ? entry : item))
        : [...entries, entry];
      notify();
    },
    remove(id: string, owner: object, animate: boolean) {
      const current = belongsTo(id, owner);
      if (!current || current.exiting) return;
      entries =
        suspended || !animate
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
      const current = active && !suspended ? topOverlay(entries) : undefined;
      if (!current) return false;
      if (!current.exiting) current.onRequestClose();
      // A busy sheet can reject its close action and still owns this Back.
      return true;
    },
    didShow(id: string, owner: object) {
      const current = belongsTo(id, owner);
      if (
        current?.kind === 'sheet' &&
        !current.exiting &&
        topOverlay(entries) === current
      )
        current.onShow?.();
    },
    finishExit(id: string, owner: object, restoreFocus = true) {
      const current = belongsTo(id, owner);
      if (current?.kind !== 'sheet' || !current.exiting) return;
      const shouldRestoreFocus =
        restoreFocus && !suspended && topOverlay(entries) === current;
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

export function OverlayContent({
  children,
  accessibilityHidden = false,
}: {
  children: React.ReactNode;
  accessibilityHidden?: boolean;
}) {
  const { store, suspendSheets } = useOverlayContext();
  const hasSheet = useSyncExternalStore(store.subscribe, store.hidesContent);
  const blocking = accessibilityHidden || (hasSheet && !suspendSheets);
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
  const theme = useOptionalTheme();
  // The window host renders this content outside its original route tree.
  const themed = (content: React.ReactNode) =>
    theme && content !== undefined ? (
      <ThemeProvider scheme={theme.scheme} appearance={theme.appearance}>
        {content}
      </ThemeProvider>
    ) : (
      content
    );
  useOverlayRegistration(
    store,
    {
      ...props,
      kind: 'sheet',
      children: themed(props.children),
      exitContent: themed(props.exitContent),
    },
    id,
  );
  return null;
}

function useOverlayRegistration(
  store: OverlayStore | undefined,
  props: OverlayRegistration,
  id?: string,
) {
  const generatedId = useId();
  const key = id ?? generatedId;
  const origin = useRef(store);
  const owner = useRef({}).current;
  const latest = useRef(props);
  latest.current = props;
  useLayoutEffect(() => {
    if (!store || origin.current !== store) return;
    store.upsert({ ...latest.current, id: key, owner, exiting: false }, true);
    return () => {
      const entry = latest.current;
      store.remove(
        key,
        owner,
        entry.kind === 'sheet' && (entry.animateExit?.() ?? true),
      );
    };
  }, [store, key, owner]);
  useLayoutEffect(() => {
    if (store && origin.current === store)
      store.upsert({ ...props, id: key, owner, exiting: false });
  });
  return owner;
}

const subscribeToNothing = () => () => undefined;

/** Shares overlay ordering while drawing and hit-testing in its anchor viewport. */
export function Popover({ children, onRequestClose, testID }: PopoverProps) {
  const context = useContext(Context);
  const store = context?.store;
  const owner = useOverlayRegistration(store, {
    kind: 'popover',
    onRequestClose,
  });
  const isTop = useSyncExternalStore(
    store?.subscribe ?? subscribeToNothing,
    () => !store || topOverlay(store.snapshot())?.owner === owner,
  );
  const visible = isTop && !context?.suspendSheets;
  return (
    <View
      testID={testID}
      accessibilityViewIsModal={visible}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      onAccessibilityEscape={visible ? onRequestClose : undefined}
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        StyleSheet.absoluteFill,
        overlayStyles.popover,
        !visible && overlayStyles.hidden,
      ]}
    >
      <Pressable
        testID="popover-backdrop"
        accessible={false}
        importantForAccessibility="no"
        style={StyleSheet.absoluteFill}
        onPress={onRequestClose}
      />
      {children}
    </View>
  );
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
  const {
    id,
    owner,
    exiting,
    enterDuration,
    exitDuration,
    transition,
    easing,
  } = entry;
  const progress = useSharedValue(enterDuration > 0 ? 0 : 1);
  const shown = useRef<object | null>(null);
  const animated = useAnimatedStyle(() =>
    transition === 'slide'
      ? { transform: [{ translateY: `${(1 - progress.value) * 100}%` }] }
      : { opacity: progress.value },
  );
  useLayoutEffect(() => {
    if (!exiting || !entry.discardExitOnBackground) return;
    const discard = (state: AppStateStatus) => {
      if (state === 'background' || state === 'inactive')
        store.finishExit(id, owner, false);
    };
    const subscription = AppState.addEventListener('change', discard);
    discard(AppState.currentState);
    return () => subscription.remove();
  }, [entry.discardExitOnBackground, exiting, id, owner, store]);
  useLayoutEffect(() => {
    if (suspended) {
      progress.value = 1;
      return;
    }
    if (!exiting && !top) {
      progress.value = 1;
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
      progress.value = target;
      reportCompletion();
      return;
    }
    progress.value = withTiming(
      target,
      {
        duration,
        easing:
          easing ??
          (transition === 'slide'
            ? Platform.OS === 'android'
              ? Easing.inOut(Easing.sin)
              : exiting
              ? Easing.bezier(0.26, 0.63, 0.1, 1)
              : Easing.bezier(0.31, 0.7, 0.13, 1)
            : Platform.OS === 'android'
            ? Easing.in(Easing.quad)
            : Easing.out(Easing.cubic)),
        reduceMotion: ReduceMotion.Never,
      },
      finished => {
        if (finished) scheduleOnRN(reportCompletion);
      },
    );
    return () => {
      current = false;
      cancelAnimation(progress);
    };
  }, [
    enterDuration,
    exitDuration,
    easing,
    exiting,
    id,
    progress,
    owner,
    store,
    suspended,
    top,
    transition,
  ]);

  const interactive = top && !suspended && !exiting;
  const layer = (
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
        {exiting && entry.exitContent !== undefined
          ? entry.exitContent
          : entry.children}
      </View>
    </Animated.View>
  );
  return transition === 'slide' ? (
    <View
      collapsable={false}
      pointerEvents={top && !suspended ? 'auto' : 'none'}
      style={StyleSheet.absoluteFill}
    >
      {layer}
    </View>
  ) : (
    layer
  );
}

/** A window-level sibling of the navigator for overlays that survive routes. */
export function OverlayHost({
  children,
  withinScreen = false,
  testID = 'app-overlay-host',
  handleAndroidBack = true,
  onBlockingChange,
}: {
  children?: React.ReactNode;
  withinScreen?: boolean;
  testID?: string;
  handleAndroidBack?: boolean;
  onBlockingChange?: (blocking: boolean) => void;
}) {
  const { store, suspendSheets } = useOverlayContext();
  const entries = useSyncExternalStore(store.subscribe, store.snapshot);
  const blocking = !suspendSheets && entries.length > 0;
  const ownsAndroidKeys = blocking && !withinScreen && handleAndroidBack;
  useAndroidEscape(ownsAndroidKeys, store.requestClose);
  useLayoutEffect(
    () => onBlockingChange?.(blocking),
    [blocking, onBlockingChange],
  );
  useLayoutEffect(() => {
    if (Platform.OS !== 'android' || !ownsAndroidKeys) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      store.requestClose,
    );
    return () => subscription.remove();
  }, [ownsAndroidKeys, store]);
  const sheets = entries.filter(entry => entry.kind === 'sheet');
  if (!sheets.length && !children) return null;
  const useWindowOverlay = Platform.OS === 'ios' && !withinScreen;
  const top = topOverlay(entries);
  const controllerEntries = useWindowOverlay
    ? sheets.filter(entry => entry.needsViewController)
    : [];
  const windowEntries = useWindowOverlay
    ? sheets.filter(entry => !entry.needsViewController)
    : sheets;
  const lastController = controllerEntries.at(-1);
  const controllerIndex = lastController ? entries.indexOf(lastController) : -1;
  const renderSheets = (
    layerEntries: readonly SheetEntry[],
    inController: boolean,
  ) => {
    const layers = layerEntries.map(entry => (
      <SheetLayer
        key={entry.id}
        entry={entry}
        store={store}
        top={entry === top}
        suspended={suspendSheets}
        covered={!inController && entries.indexOf(entry) < controllerIndex}
      />
    ));
    return (
      <View
        collapsable={false}
        pointerEvents={suspendSheets ? 'none' : 'box-none'}
        style={[StyleSheet.absoluteFill, suspendSheets && overlayStyles.hidden]}
      >
        {withinScreen ? (
          layers
        ) : (
          <SafeAreaProvider
            initialMetrics={initialWindowMetrics}
            pointerEvents="box-none"
            style={StyleSheet.absoluteFill}
          >
            {layers}
          </SafeAreaProvider>
        )}
      </View>
    );
  };
  const topInController =
    useWindowOverlay && top?.kind === 'sheet' && top.needsViewController;
  const windowLayer = (
    <View
      testID={topInController ? undefined : testID}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {windowEntries.length ? renderSheets(windowEntries, false) : null}
      {children}
    </View>
  );
  if (!useWindowOverlay) return windowLayer;
  return (
    <>
      {/* A UIKit modal needs its presenting view controller in the responder chain. */}
      {controllerEntries.length ? (
        <View
          testID={topInController ? testID : undefined}
          pointerEvents="box-none"
          style={StyleSheet.absoluteFill}
        >
          {renderSheets(controllerEntries, true)}
        </View>
      ) : null}
      {windowEntries.length || children ? (
        <FullWindowOverlay
          unstable_accessibilityContainerViewIsModal={
            blocking && top?.kind === 'sheet' && !topInController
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
  palette: ThemeColors;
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
  popover: { zIndex: 40 },
  content: { flex: 1, minHeight: 0 },
  hidden: { display: 'none' },
});
