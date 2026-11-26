import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Easing,
  Linking,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Mic, X } from 'lucide-react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { Palette } from '../../shared/theme';
import { appErrorText, textFor } from '../../shared/i18n';
import { Language } from '../session/sessionTypes';
import {
  SpeechRecognitionSession,
  SpeechPermissionPreparation,
  prepareSpeechRecognition,
  startSpeechRecognition,
} from '../../services/speechToText';
import { workspacePalette } from '../../shared/workspacePalette';
import { isV6Palette } from '../../shared/v6Palette';
import { isXunPalette } from '../../shared/xunPalette';
import {
  easeOutCss,
  entranceCurve,
  radialCurve,
  useReduceMotion,
} from '../../shared/useReduceMotion';
import { triggerAIAssistHaptic } from '../assist/assistHaptics';
import { singleTouch } from '../../shared/gestures/singleTouch';
import {
  MiaoShortcutCard,
  miaoShortcutCardColors,
} from '../miao/MiaoShortcutCard';

type Action = 'keyboard' | 'butler' | 'feed';
type Phase =
  | 'idle'
  | 'authorizing'
  | 'permissionReady'
  | 'preparing'
  | 'listening'
  | 'finishing'
  | 'ready'
  | 'submitting'
  | 'error';
type Tone = 'miao' | 'xun';
type HeldVoiceCapture = {
  releasedToButler: boolean;
  onRelease?: () => void;
};
type ShortcutTouch = {
  identifier: string;
  pageX: number;
  pageY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
};
const miaoTriggerSize = 55;
const miaoTriggerTouchSize = 75;
const miaoHoldDelay = 400;
const miaoHoldDrift = 24;
const miaoTargetRadius = 32;
const miaoTargetExitPadding = 6;
const xunHoldDelay = 480;
const xunHoldDrift = 14;
// Both tabs use the same three-way long-press gesture and option centers.
//
// V15 places the radial options about 80pt from the trigger center. Miao's
// option circles are 54pt wide. Xun uses the more compact 49pt circles
// shown in its shell. The radial spacing leaves a distinct neutral area.
const shortcutOptions: { action: Action; x: number; y: number }[] = [
  { action: 'keyboard', x: 0, y: -80 },
  { action: 'butler', x: -80, y: 0 },
  { action: 'feed', x: 0, y: 80 },
];

function AssistantMark({ color }: { color: string }) {
  return (
    <Svg height={30} viewBox="0 0 24 24" width={30}>
      <Path
        d="M8 3h13l-4 17H3L6 6a4 4 0 0 1 2-3Z"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
      />
      <Path
        d="m13 6-2 7m-1 3h.1"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
      />
    </Svg>
  );
}

/** The prototype uses one outlined glyph per shortcut, with the label below it. */
function ShortcutIcon({
  action,
  tone,
  color,
}: {
  action: Action;
  tone: Tone;
  color: string;
}) {
  if (tone === 'xun') {
    const common = {
      fill: 'none' as const,
      stroke: color,
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
      strokeWidth: 1.9,
    };
    if (action === 'keyboard') {
      return (
        <Svg height={20} viewBox="0 0 24 24" width={20}>
          <Rect {...common} height={13} rx={3} width={6} x={9} y={2} />
          <Path {...common} d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" />
        </Svg>
      );
    }
    if (action === 'butler') {
      return (
        <Svg height={20} viewBox="0 0 24 24" width={20}>
          <Path
            {...common}
            d="M20 11a8 8 0 0 1-8 8H5l-3 2v-9a9 9 0 0 1 18-1Z"
          />
          <Path {...common} d="M8 10v3m5-3v3" />
        </Svg>
      );
    }
    return (
      <Svg height={20} viewBox="0 0 24 24" width={20}>
        <Rect {...common} height={18} rx={2} width={14} x={3} y={2} />
        <Path {...common} d="M6 6h8M6 10h5m3 6 2 2 5-6" />
      </Svg>
    );
  }
  const common = {
    fill: 'none' as const,
    stroke: color,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.8,
  };
  if (action === 'keyboard') {
    return (
      <Svg height={22} viewBox="0 0 24 24" width={22}>
        <Rect {...common} height={14} rx={1} width={20} x={2} y={5} />
        <Path
          {...common}
          d="M5 8h1m3 0h1m3 0h1m3 0h1M5 11h1m3 0h1m3 0h1m3 0h1M6 15h12"
        />
      </Svg>
    );
  }
  if (action === 'butler') {
    return (
      <Svg height={22} viewBox="0 0 24 24" width={22}>
        <Path {...common} d="m7 3-4 17h13l5-17ZM12 6l-2 7m-1 3h.1" />
      </Svg>
    );
  }
  return (
    <Svg height={22} viewBox="0 0 24 24" width={22}>
      <Path {...common} d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
      <Circle {...common} cx={12} cy={12} r={3} />
    </Svg>
  );
}

export function voiceShortcutActionAt(
  dx: number,
  dy: number,
  hitRadius = 27,
): Action | null {
  return (
    shortcutOptions.find(
      option => Math.hypot(dx - option.x, dy - option.y) <= hitRadius,
    )?.action ?? null
  );
}

function miaoShortcutActionAt(dx: number, dy: number, current: Action | null) {
  const option = shortcutOptions.find(item => item.action === current);
  if (
    option &&
    Math.hypot(dx - option.x, dy - option.y) <=
      miaoTargetRadius + miaoTargetExitPadding
  )
    return option.action;
  return voiceShortcutActionAt(dx, dy, miaoTargetRadius);
}
type Props = {
  palette: Palette;
  language: Language;
  bottomOffset?: number;
  active?: boolean;
  tone?: Tone;
  onCompose: (draft?: string) => void;
  onOpenButler?: (draft?: string) => void;
  butlerVoiceRequest?: object;
  onSubmitButlerVoice?: (
    transcript: string,
    request: object | undefined,
    signal: AbortSignal,
  ) => void | Promise<void>;
  onCancelButlerVoiceRequest?: (request: object) => void;
  onToggleFeed: () => void;
  onExpandedChange: (expanded: boolean) => void;
};

/** A physical hold on Miao captures speech. Only releasing on Butler sends it. */
export function VoiceShortcutDock({
  palette,
  language,
  bottomOffset = 88,
  active = true,
  tone = 'miao',
  butlerVoiceRequest,
  ...callbacks
}: Props) {
  const colors = workspacePalette(palette);
  const statusColors =
    tone === 'miao'
      ? miaoShortcutCardColors(palette)
      : isV6Palette(palette) || isXunPalette(palette)
      ? {
          surface: '#FFFFFF',
          text: '#10121E',
          secondaryText: '#777777',
        }
      : colors;
  const triggerSize = tone === 'xun' ? 54 : miaoTriggerSize;
  const triggerTouchSize = tone === 'xun' ? triggerSize : miaoTriggerTouchSize;
  const triggerTouchInset = (triggerTouchSize - triggerSize) / 2;
  const toneRef = useRef(tone);
  toneRef.current = tone;
  const triggerTouchSizeRef = useRef(triggerTouchSize);
  triggerTouchSizeRef.current = triggerTouchSize;
  const optionSize = tone === 'xun' ? 49 : 54;
  const optionRadius = optionSize / 2;
  const optionRadiusRef = useRef(optionRadius);
  optionRadiusRef.current = optionRadius;
  // Opacity and position ease on different curves in the prototype, and the
  // third option alone lags .035s, so each option owns its own pair of values.
  const optionFade = useRef(
    shortcutOptions.map(() => new Animated.Value(0)),
  ).current;
  const optionSlide = useRef(
    shortcutOptions.map(() => new Animated.Value(0)),
  ).current;
  // Prototype `.voice-input-panel` enters from `translateY(-12px) scale(.98)`
  // over `opacity .22s ease` + `transform .28s cubic-bezier(.2,.8,.2,1)`.
  const statusFade = useRef(new Animated.Value(0)).current;
  const statusSlide = useRef(new Animated.Value(0)).current;
  const cancelMotion = useRef(new Animated.Value(0)).current;
  const [expanded, setExpanded] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const reduceMotion = useReduceMotion();
  const triggerGradientId = `voiceTrigger-${useId().replace(/:/g, '')}`;
  const optionGradientId = `voiceOption-${useId().replace(/:/g, '')}`;
  const [phase, setPhase] = useState<Phase>('idle');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [permissionAction, setPermissionAction] = useState<
    'prepare' | 'settings' | null
  >(null);
  const [selected, setSelected] = useState<Action | null>(null);
  const [hoveredButler, setHoveredButler] = useState(false);
  const cancelPreview =
    tone === 'miao' && expanded && hoveredButler && selected === null;
  const statusShown =
    tone === 'miao' && expanded
      ? selected === 'butler' || cancelPreview
      : phase !== 'idle';
  const triggerActive = expanded || (tone === 'miao' && statusShown);
  const triggerGradient = triggerActive
    ? ['#00C7CB', '#00C7CB']
    : tone === 'xun'
    ? ['#FBFCFE', '#EDF0F6']
    : ['#F7F9FF', '#E1E7F1'];
  useEffect(() => {
    statusFade.stopAnimation();
    statusSlide.stopAnimation();
    if (!statusShown) {
      statusFade.setValue(0);
      statusSlide.setValue(0);
      return;
    }
    if (reduceMotion) {
      statusFade.setValue(1);
      statusSlide.setValue(1);
      return;
    }
    const animation = Animated.parallel([
      Animated.timing(statusFade, {
        toValue: 1,
        duration: 220,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: true,
      }),
      Animated.timing(statusSlide, {
        toValue: 1,
        duration: 280,
        easing: Easing.bezier(...entranceCurve),
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [statusShown, statusFade, statusSlide, reduceMotion]);
  useEffect(() => {
    cancelMotion.stopAnimation();
    if (!statusShown || reduceMotion) {
      cancelMotion.setValue(cancelPreview ? 1 : 0);
      return;
    }
    const animation = Animated.timing(cancelMotion, {
      toValue: cancelPreview ? 1 : 0,
      duration: 150,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [cancelMotion, cancelPreview, reduceMotion, statusShown]);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const expandedRef = useRef(false);
  const phaseRef = useRef<Phase>('idle');
  const selectedRef = useRef<Action | null>(null);
  const session = useRef<SpeechRecognitionSession | null>(null);
  const permissionSession = useRef<SpeechPermissionPreparation | null>(null);
  const generation = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const touchRef = useRef<ShortcutTouch | null>(null);
  const observedButlerRequest = useRef<object | undefined>(undefined);
  const activeButlerRequest = useRef<object | undefined>(undefined);
  const heldVoice = useRef<HeldVoiceCapture | null>(null);
  const submission = useRef<AbortController | null>(null);
  const pulse = useRef(new Animated.Value(0)).current;
  const pulseLate = useRef(new Animated.Value(0)).current;
  const changePhase = (value: Phase) => {
    if (phaseRef.current === value) return;
    phaseRef.current = value;
    setPhase(value);
  };
  const changeExpanded = (value: boolean) => {
    if (value) setMenuVisible(true);
    if (expandedRef.current === value) return;
    expandedRef.current = value;
    setExpanded(value);
    callbacksRef.current.onExpandedChange(value);
  };
  const clearHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  const close = ({ immediate = false, notifyCancellation = true } = {}) => {
    const request = activeButlerRequest.current;
    activeButlerRequest.current = undefined;
    clearHold();
    touchRef.current = null;
    generation.current += 1;
    session.current?.cancel();
    permissionSession.current?.cancel();
    permissionSession.current = null;
    session.current = null;
    heldVoice.current = null;
    submission.current?.abort();
    submission.current = null;
    held.current = false;
    selectedRef.current = null;
    setSelected(null);
    setHoveredButler(false);
    setDraft('');
    setError('');
    setPermissionAction(null);
    changePhase('idle');
    changeExpanded(false);
    if (immediate) {
      // A route transition removes the dock from interaction immediately.
      // Do not leave the exit animation's disabled option labels mounted for
      // the next route to reveal when the dock is retained and shown again.
      optionFade.forEach(value => value.setValue(0));
      optionSlide.forEach(value => value.setValue(0));
      setMenuVisible(false);
    }
    if (request && notifyCancellation)
      callbacksRef.current.onCancelButlerVoiceRequest?.(request);
  };
  const showVoiceError = (cause: unknown) => {
    changePhase('error');
    const code = (cause as { code?: string })?.code;
    setPermissionAction(
      code === 'speech_permission_required'
        ? 'prepare'
        : code === 'speech_denied'
        ? 'settings'
        : null,
    );
    setError(
      code === 'speech_permission_required' && tone === 'miao'
        ? textFor(
            language,
            '请先开启麦克风和语音识别权限。',
            'Enable microphone and speech permissions first.',
          )
        : appErrorText(
            language,
            cause,
            '语音识别失败，请重试或使用键盘。',
            'Speech recognition failed. Retry or use the keyboard.',
          ),
    );
  };
  const submitVoice = (transcript: string, currentGeneration: number) => {
    const currentSubmission = new AbortController();
    submission.current = currentSubmission;
    changePhase('submitting');
    const submit = callbacksRef.current.onSubmitButlerVoice;
    const fail = (cause: unknown) => {
      if (generation.current !== currentGeneration) return;
      submission.current = null;
      changePhase('error');
      setError(
        appErrorText(
          language,
          cause,
          '无法将语音需求交给妙讯管家。',
          'Could not send the voice request to Butler.',
        ),
      );
    };
    try {
      if (!submit)
        throw new Error(
          textFor(
            language,
            '当前页面无法提交管家语音需求。',
            'Butler voice requests are unavailable on this page.',
          ),
        );
      Promise.resolve(
        submit(
          transcript,
          activeButlerRequest.current,
          currentSubmission.signal,
        ),
      ).then(() => {
        if (generation.current !== currentGeneration) return;
        submission.current = null;
        close({ notifyCancellation: false });
      }, fail);
    } catch (cause) {
      fail(cause);
    }
  };
  const start = ({ duringHold = false, feedback = true } = {}) => {
    if (
      !active ||
      session.current ||
      permissionSession.current ||
      submission.current
    )
      return;
    const capture: HeldVoiceCapture | null = duringHold
      ? { releasedToButler: false }
      : null;
    heldVoice.current = capture;
    const completeAfterRelease = (complete: () => void, waiting: Phase) => {
      if (capture && !capture.releasedToButler) {
        capture.onRelease = complete;
        changePhase(waiting);
      } else complete();
    };
    setDraft('');
    setError('');
    setPermissionAction(null);
    if (feedback) triggerAIAssistHaptic('activation');
    changePhase('preparing');
    const currentGeneration = ++generation.current;
    let settled = false;
    const failed = (cause: unknown) => {
      if (generation.current !== currentGeneration || settled) return;
      settled = true;
      session.current = null;
      setDraft('');
      completeAfterRelease(() => showVoiceError(cause), 'idle');
    };
    try {
      const nextSession = startSpeechRecognition(language, update => {
        if (generation.current !== currentGeneration || settled) return;
        setDraft(update.text);
        if (phaseRef.current !== 'finishing') changePhase(update.state);
      });
      session.current = nextSession;
      nextSession.result.then(text => {
        if (generation.current !== currentGeneration || settled) return;
        const transcript = text.trim();
        if (!transcript) {
          failed(
            new Error(
              textFor(
                language,
                '没有识别到有效文字，请重试或使用键盘。',
                'No speech was recognized. Retry or use the keyboard.',
              ),
            ),
          );
          return;
        }
        settled = true;
        session.current = null;
        setDraft(transcript);
        if (tone === 'xun') changePhase('ready');
        else
          completeAfterRelease(
            () => submitVoice(transcript, currentGeneration),
            'ready',
          );
      }, failed);
    } catch (cause) {
      failed(cause);
    }
  };
  const perform = (action: Action) => {
    if (!expandedRef.current || held.current) return;
    triggerAIAssistHaptic('confirmation');
    const capture = heldVoice.current;
    if (action === 'butler' && capture) {
      capture.releasedToButler = true;
      const complete = capture.onRelease;
      capture.onRelease = undefined;
      changeExpanded(false);
      if (complete) complete();
      else if (session.current && phaseRef.current !== 'finishing') {
        changePhase('finishing');
        session.current.finish();
      }
      return;
    }
    close();
    if (
      (tone === 'xun' && action === 'keyboard') ||
      (tone === 'miao' && action === 'butler')
    ) {
      start({ feedback: false });
    } else if (action === 'feed') callbacksRef.current.onToggleFeed();
    else if (action === 'keyboard') callbacksRef.current.onCompose(undefined);
    else callbacksRef.current.onOpenButler?.(undefined);
  };
  const openShortcuts = (physicalHold = false) => {
    const touch = touchRef.current;
    if (
      !active ||
      (physicalHold ? !touch || touch.moved : expandedRef.current) ||
      held.current ||
      session.current ||
      permissionSession.current ||
      submission.current
    )
      return;
    clearHold();
    if (phaseRef.current !== 'idle') close();
    touchRef.current = physicalHold ? touch : null;
    held.current = physicalHold;
    triggerAIAssistHaptic('activation');
    changeExpanded(true);
    if (physicalHold && tone === 'miao')
      start({ duringHold: true, feedback: false });
  };
  const authorize = () => {
    if (permissionSession.current) return;
    clearHold();
    held.current = false;
    touchRef.current = null;
    setPermissionAction(null);
    setError('');
    changePhase('authorizing');
    const currentGeneration = ++generation.current;
    const fail = (cause: unknown) => {
      if (generation.current !== currentGeneration) return;
      permissionSession.current = null;
      changePhase('error');
      setPermissionAction(
        (cause as { code?: string })?.code === 'speech_denied'
          ? 'settings'
          : 'prepare',
      );
      setError(
        appErrorText(
          language,
          cause,
          '语音授权未完成，请重试',
          'Voice permission was not completed. Try again.',
        ),
      );
    };
    try {
      const preparation = prepareSpeechRecognition();
      permissionSession.current = preparation;
      preparation.result.then(() => {
        if (generation.current !== currentGeneration) return;
        permissionSession.current = null;
        // Permission preparation alone must never open the microphone.
        changePhase('permissionReady');
      }, fail);
    } catch (cause) {
      fail(cause);
    }
  };
  const actionsRef = useRef({ start, close, perform, openShortcuts });
  actionsRef.current = { start, close, perform, openShortcuts };
  const shortcutAt = (origin: ShortcutTouch, dx: number, dy: number) => {
    const x = origin.offsetX + dx;
    const y = origin.offsetY + dy;
    return toneRef.current === 'miao'
      ? miaoShortcutActionAt(x, y, selectedRef.current)
      : voiceShortcutActionAt(x, y, optionRadiusRef.current);
  };
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: event => {
        const point = singleTouch(event);
        touchRef.current = null;
        if (
          !point ||
          session.current ||
          permissionSession.current ||
          submission.current
        )
          return;
        held.current = false;
        const center = triggerTouchSizeRef.current / 2;
        touchRef.current = {
          identifier: point.identifier,
          pageX: point.pageX,
          pageY: point.pageY,
          offsetX: point.locationX - center,
          offsetY: point.locationY - center,
          moved: false,
        };
        selectedRef.current = null;
        setSelected(null);
        clearHold();
        holdTimer.current = setTimeout(
          () => actionsRef.current.openShortcuts(true),
          toneRef.current === 'miao' ? miaoHoldDelay : xunHoldDelay,
        );
      },
      onPanResponderStart: event => {
        if (touchRef.current && event.nativeEvent.touches.length !== 1)
          actionsRef.current.close();
      },
      onPanResponderMove: event => {
        const origin = touchRef.current;
        if (!origin) return;
        const point = singleTouch(event);
        if (!point || point.identifier !== origin.identifier) {
          actionsRef.current.close();
          return;
        }
        const dx = point.pageX - origin.pageX;
        const dy = point.pageY - origin.pageY;
        if (!held.current) {
          const drift =
            toneRef.current === 'miao' ? miaoHoldDrift : xunHoldDrift;
          if (Math.hypot(dx, dy) > drift) {
            origin.moved = true;
            clearHold();
          }
          return;
        }
        const action = shortcutAt(origin, dx, dy);
        if (action === selectedRef.current) return;
        if (action) triggerAIAssistHaptic('hover');
        selectedRef.current = action;
        setSelected(action);
        if (toneRef.current === 'miao' && action === 'butler')
          setHoveredButler(true);
      },
      onPanResponderRelease: event => {
        clearHold();
        const origin = touchRef.current;
        touchRef.current = null;
        if (!origin) return;
        const point = singleTouch(event, true);
        if (!point || point.identifier !== origin.identifier) {
          actionsRef.current.close();
          return;
        }
        const dx = point.pageX - origin.pageX;
        const dy = point.pageY - origin.pageY;
        if (held.current) {
          held.current = false;
          const action = shortcutAt(origin, dx, dy);
          if (action) actionsRef.current.perform(action);
          else actionsRef.current.close();
        } else if (
          !origin.moved &&
          Math.hypot(dx, dy) <= 10 &&
          expandedRef.current
        ) {
          // A tap can dismiss an already-open menu, but it can never open one.
          // Opening remains an intentional long press, matching the V15 FAB.
          actionsRef.current.close();
        }
      },
      onPanResponderTerminate: () => actionsRef.current.close(),
      onPanResponderTerminationRequest: () => true,
    }),
  );
  useEffect(() => {
    if (!menuVisible) return;
    optionFade.forEach(value => value.stopAnimation());
    optionSlide.forEach(value => value.stopAnimation());
    if (reduceMotion) {
      optionFade.forEach(value => value.setValue(expanded ? 1 : 0));
      optionSlide.forEach(value => value.setValue(expanded ? 1 : 0));
      if (!expanded) setMenuVisible(false);
      return;
    }
    // Prototype `.radial-option` is `opacity .18s ease` + `transform .38s
    // cubic-bezier(.18,.88,.28,1.18)`, and collapse starts from `scale(.42)`.
    // Only the third option declares `transition-delay: .035s`; the `.07s` rule
    // targets `:nth-of-type(4)`, which is the trigger, so it matches nothing.
    const target = expanded ? 1 : 0;
    const fade = (value: Animated.Value, delay: number) =>
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(value, {
          toValue: target,
          duration: tone === 'miao' ? 130 : 180,
          easing: Easing.bezier(0.25, 0.1, 0.25, 1),
          useNativeDriver: true,
        }),
      ]);
    const slide = (value: Animated.Value, delay: number) =>
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(value, {
          toValue: target,
          duration: tone === 'miao' ? 220 : 380,
          easing: Easing.bezier(...radialCurve),
          useNativeDriver: true,
        }),
      ]);
    const animation = Animated.parallel(
      shortcutOptions.flatMap((_option, index) => {
        const delay = tone === 'xun' && index === 2 ? 35 : 0;
        return [
          fade(optionFade[index], delay),
          slide(optionSlide[index], delay),
        ];
      }),
    );
    animation.start(({ finished }) => {
      if (finished && !expandedRef.current) setMenuVisible(false);
    });
    return () => animation.stop();
  }, [expanded, menuVisible, optionFade, optionSlide, reduceMotion, tone]);
  useEffect(() => {
    if (!active) actionsRef.current.close({ immediate: true });
  }, [active]);
  useEffect(() => {
    if (tone !== 'miao' || butlerVoiceRequest === observedButlerRequest.current)
      return;
    observedButlerRequest.current = butlerVoiceRequest;
    if (activeButlerRequest.current || (butlerVoiceRequest && active))
      actionsRef.current.close({ immediate: true, notifyCancellation: false });
    if (!active || !butlerVoiceRequest) return;
    activeButlerRequest.current = butlerVoiceRequest;
    actionsRef.current.start();
  }, [active, butlerVoiceRequest, tone]);
  useEffect(() => {
    if (!active || tone !== 'miao' || (!expanded && !statusShown)) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        actionsRef.current.close();
        return true;
      },
    );
    return () => subscription.remove();
  }, [active, expanded, statusShown, tone]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'inactive' && phaseRef.current === 'authorizing') {
        // System permission UI may interrupt touch, but preparation cannot record audio.
        clearHold();
        held.current = false;
        touchRef.current = null;
        return;
      }
      if (state !== 'active') actionsRef.current.close({ immediate: true });
    });
    return () => {
      subscription.remove();
      clearHold();
      generation.current += 1;
      session.current?.cancel();
      permissionSession.current?.cancel();
      submission.current?.abort();
      const request = activeButlerRequest.current;
      if (request) callbacksRef.current.onCancelButlerVoiceRequest?.(request);
      activeButlerRequest.current = undefined;
      callbacksRef.current.onExpandedChange(false);
    };
  }, []);
  useEffect(() => {
    // The Xun prototype keeps the trigger quiet once the Voice card opens.
    // The pulse belongs to Miao's listening state only; leaving it on Xun
    // creates a second halo behind the confirmation card after the menu closes.
    if (phase !== 'listening' || reduceMotion || tone !== 'miao') {
      pulse.setValue(0);
      pulseLate.setValue(0);
      return;
    }
    // Prototype draws two rings on the same `voice-pulse 1.45s ease-out infinite`
    // (`::before` and `::after`), and only the `::after` carries
    // `animation-delay: .55s`. A CSS delay applies to the first iteration only,
    // so the second ring is a delay followed by its own loop.
    const ring = (value: Animated.Value) =>
      Animated.loop(
        Animated.timing(value, {
          toValue: 1,
          duration: 1450,
          easing: Easing.bezier(...easeOutCss),
          useNativeDriver: true,
        }),
      );
    const first = ring(pulse);
    const second = Animated.sequence([Animated.delay(550), ring(pulseLate)]);
    first.start();
    second.start();
    return () => {
      first.stop();
      second.stop();
    };
  }, [phase, pulse, pulseLate, reduceMotion, tone]);
  if (!active) return null;
  // Prototype `#miaoVoiceCluster` reads 键盘 / 妙管家 / 瀑布, while
  // `x3AiMenu()` reads 语音 / 未读 / 规划 — the same three
  // directions carry different meanings on each tab.
  const optionText = (action: Action) => {
    if (tone === 'xun') {
      return textFor(
        language,
        action === 'keyboard' ? '语音' : action === 'butler' ? '未读' : '规划',
        action === 'keyboard'
          ? 'Voice'
          : action === 'butler'
          ? 'Unread'
          : 'Plan',
      );
    }
    return textFor(
      language,
      action === 'keyboard' ? '键盘' : action === 'butler' ? '妙管家' : '瀑布',
      action === 'keyboard' ? 'Type' : action === 'butler' ? 'Butler' : 'Feed',
    );
  };
  const optionAccessibilityLabel = (action: Action) => {
    if (tone === 'xun') {
      return textFor(
        language,
        action === 'keyboard'
          ? '直接说'
          : action === 'butler'
          ? '总结未读'
          : '替我规划',
        action === 'keyboard'
          ? 'Speak'
          : action === 'butler'
          ? 'Summarize unread'
          : 'Plan for me',
      );
    }
    return textFor(
      language,
      action === 'keyboard'
        ? '切换到键盘'
        : action === 'butler'
        ? '妙讯管家语音输入'
        : '切换到瀑布',
      action === 'keyboard'
        ? 'Switch to keyboard'
        : action === 'butler'
        ? 'Speak to Miaoxun Butler'
        : 'Switch task feed layout',
    );
  };
  const retryWithHold = heldVoice.current !== null;
  const status = textFor(
    language,
    phase === 'authorizing'
      ? '请完成系统语音授权…'
      : phase === 'permissionReady'
      ? retryWithHold
        ? '权限已开启，请重新长按说话'
        : '权限已开启，点按开始说话'
      : phase === 'preparing'
      ? '正在准备麦克风…'
      : phase === 'finishing'
      ? '正在完成识别…'
      : phase === 'submitting'
      ? '正在打开妙讯管家…'
      : phase === 'ready'
      ? '识别完成，松手交给妙讯管家'
      : phase === 'idle'
      ? '松手查看识别状态'
      : '正在听…',
    phase === 'authorizing'
      ? 'Complete system voice permissions…'
      : phase === 'permissionReady'
      ? retryWithHold
        ? 'Permissions ready. Hold again to speak.'
        : 'Permissions ready. Tap to speak.'
      : phase === 'preparing'
      ? 'Preparing microphone…'
      : phase === 'finishing'
      ? 'Finishing transcription…'
      : phase === 'submitting'
      ? 'Opening Miaoxun Butler…'
      : phase === 'ready'
      ? 'Transcription ready. Release to send to Butler.'
      : phase === 'idle'
      ? 'Release to view speech status.'
      : 'Listening…',
  );
  const speakLabel =
    phase === 'permissionReady'
      ? textFor(language, '开始说话', 'Start speaking')
      : textFor(language, '重新说', 'Speak again');
  const statusEntrance = {
    opacity: statusFade,
    transform: [
      {
        translateY: statusSlide.interpolate({
          inputRange: [0, 1],
          outputRange: [-12, 0],
        }),
      },
      {
        scale: statusSlide.interpolate({
          inputRange: [0, 1],
          outputRange: [0.98, 1],
        }),
      },
    ],
  };
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {expanded ? (
        <Pressable
          testID="voice-menu-backdrop"
          accessibilityLabel={textFor(
            language,
            '关闭语音菜单',
            'Close voice menu',
          )}
          accessibilityRole="button"
          style={[
            StyleSheet.absoluteFill,
            tone === 'xun' ? s.xunMenuBackdrop : s.miaoMenuBackdrop,
          ]}
          onPress={() => close()}
        />
      ) : null}
      {tone === 'xun' && statusShown ? (
        <Pressable
          testID="xun-status-backdrop"
          accessibilityRole="button"
          accessibilityLabel={textFor(
            language,
            '关闭语音识别卡',
            'Close voice recognition card',
          )}
          onPress={() => close()}
          style={[StyleSheet.absoluteFill, s.xunStatusBackdrop]}
        />
      ) : null}
      {tone === 'xun' && statusShown ? (
        <Animated.View
          accessibilityLiveRegion="polite"
          onAccessibilityEscape={() => close()}
          style={[
            s.xunStatus,
            { backgroundColor: statusColors.surface },
            statusEntrance,
          ]}
        >
          <>
            <View style={s.xunStatusHeading}>
              <View style={s.xunStatusIcon}>
                <Mic size={23} color="#171722" />
              </View>
              <View style={s.xunStatusHeadingCopy}>
                <Text style={s.xunStatusTitle}>
                  {textFor(language, '语音', 'Voice')}
                </Text>
                <Text style={s.xunStatusSubtitle}>
                  {textFor(
                    language,
                    phase === 'ready'
                      ? '意图已识别，等待确认中…'
                      : '正在识别你的意图…',
                    phase === 'ready'
                      ? 'Intent recognized. Waiting for confirmation…'
                      : 'Recognizing your intent…',
                  )}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={textFor(
                  language,
                  '关闭语音',
                  'Close voice input',
                )}
                onPress={() => close()}
                style={s.xunStatusClose}
              >
                <X size={16} color="#171722" />
              </Pressable>
            </View>
            <View style={s.xunStatusContent}>
              <TextInput
                accessibilityLabel={textFor(
                  language,
                  '语音识别内容',
                  'Voice transcription',
                )}
                editable={phase === 'ready'}
                multiline
                numberOfLines={3}
                onChangeText={value => {
                  setDraft(value);
                }}
                placeholder={textFor(language, '正在听…', 'Listening…')}
                placeholderTextColor="#777777"
                style={s.xunTranscript}
                value={draft}
              />
              <Text style={s.xunStatusNote}>
                {textFor(
                  language,
                  'AI会识别对象、内容和发送范围，执行前由你确认',
                  'AI identifies the target, content, and audience. You confirm before execution.',
                )}
              </Text>
              {permissionAction ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    permissionAction === 'prepare'
                      ? '开启语音权限'
                      : '打开系统设置',
                    permissionAction === 'prepare'
                      ? 'Enable voice permissions'
                      : 'Open system settings',
                  )}
                  onPress={() => {
                    if (permissionAction === 'prepare') authorize();
                    else
                      Linking.openSettings().catch(cause =>
                        setError(
                          appErrorText(
                            language,
                            cause,
                            '无法打开系统设置',
                            'Unable to open system settings',
                          ),
                        ),
                      );
                  }}
                  style={s.xunPermissionAction}
                >
                  <Text style={s.xunPermissionLabel}>
                    {textFor(
                      language,
                      permissionAction === 'prepare'
                        ? '开启语音权限'
                        : '打开系统设置',
                      permissionAction === 'prepare'
                        ? 'Enable voice permissions'
                        : 'Open system settings',
                    )}
                  </Text>
                </Pressable>
              ) : null}
              <View style={s.xunStatusAction}>
                <Text style={s.xunStatusActionTitle}>
                  {textFor(
                    language,
                    phase === 'ready' ? '等待确认' : '等待语音',
                    phase === 'ready'
                      ? 'Awaiting confirmation'
                      : 'Waiting for voice',
                  )}
                </Text>
                <Text
                  accessibilityRole={error ? 'alert' : undefined}
                  style={s.xunStatusActionText}
                >
                  {error ||
                    textFor(
                      language,
                      phase === 'ready'
                        ? '识别完成后，这里会显示 AI 准备执行的动作。'
                        : '识别完成后，这里会显示 AI 准备执行的动作。',
                      'The action prepared by AI will appear here after recognition.',
                    )}
                </Text>
              </View>
              <View style={s.xunStatusButtons}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    '重新说',
                    'Speak again',
                  )}
                  onPress={() => start()}
                  style={s.xunSecondaryButton}
                >
                  <Text style={s.xunSecondaryButtonLabel}>
                    {textFor(language, '重新说', 'Speak again')}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    '确认执行',
                    'Confirm execution',
                  )}
                  disabled={phase !== 'ready'}
                  onPress={() => {
                    close();
                    callbacksRef.current.onCompose(draft || undefined);
                  }}
                  style={[
                    s.xunPrimaryButton,
                    phase !== 'ready' && s.xunPrimaryButtonDisabled,
                  ]}
                >
                  <Text style={s.xunPrimaryButtonLabel}>
                    {textFor(language, '确认执行', 'Confirm')}
                  </Text>
                </Pressable>
              </View>
            </View>
          </>
        </Animated.View>
      ) : null}
      {tone === 'miao' && statusShown ? (
        <MiaoShortcutCard
          palette={palette}
          testID="miao-voice-card"
          pointerEvents={expanded ? 'none' : 'auto'}
          accessibilityLiveRegion="polite"
          onAccessibilityEscape={() => close()}
          style={[s.miaoStatus, statusEntrance]}
        >
          <>
            <View style={s.statusIdentity} testID="butler-voice-identity">
              <Animated.View
                style={[
                  s.statusIcon,
                  {
                    opacity: cancelMotion.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 0.62],
                    }),
                    transform: [
                      {
                        scale: cancelMotion.interpolate({
                          inputRange: [0, 1],
                          outputRange: [1, 0.9],
                        }),
                      },
                    ],
                  },
                ]}
                testID="butler-voice-mark"
              >
                {cancelPreview ? (
                  <X size={24} color="#073B3D" />
                ) : (
                  <AssistantMark color="#073B3D" />
                )}
              </Animated.View>
              <Text style={[s.statusTitle, { color: statusColors.text }]}>
                {textFor(language, '妙讯管家', 'Miaoxun Butler')}
              </Text>
            </View>
            <View style={s.statusCopy}>
              <Text
                accessibilityRole={error ? 'alert' : undefined}
                style={[
                  s.statusText,
                  {
                    color:
                      error || cancelPreview ? palette.rose : statusColors.text,
                  },
                ]}
              >
                {cancelPreview
                  ? textFor(language, '松手取消', 'Release to cancel')
                  : error || status}
              </Text>
              {cancelPreview ? (
                <Text style={[s.transcript, { color: statusColors.text }]}>
                  {textFor(
                    language,
                    '滑回妙管家继续',
                    'Slide back to Butler to continue',
                  )}
                </Text>
              ) : null}
              {draft ? (
                <Text
                  numberOfLines={3}
                  style={[s.transcript, { color: statusColors.secondaryText }]}
                >
                  {draft}
                </Text>
              ) : null}
              {permissionAction ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    permissionAction === 'prepare'
                      ? '开启语音权限'
                      : '打开系统设置',
                    permissionAction === 'prepare'
                      ? 'Enable voice permissions'
                      : 'Open system settings',
                  )}
                  onPress={() => {
                    if (permissionAction === 'prepare') authorize();
                    else
                      Linking.openSettings().catch(cause =>
                        setError(
                          appErrorText(
                            language,
                            cause,
                            '无法打开系统设置',
                            'Unable to open system settings',
                          ),
                        ),
                      );
                  }}
                  style={s.permissionAction}
                >
                  <Text
                    style={[s.permissionLabel, { color: statusColors.text }]}
                  >
                    {textFor(
                      language,
                      permissionAction === 'prepare'
                        ? '开启语音权限'
                        : '打开系统设置',
                      permissionAction === 'prepare'
                        ? 'Enable voice permissions'
                        : 'Open system settings',
                    )}
                  </Text>
                </Pressable>
              ) : null}
              {!retryWithHold &&
              (phase === 'permissionReady' ||
                (phase === 'error' && !permissionAction)) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={speakLabel}
                  onPress={() => start()}
                  style={s.permissionAction}
                >
                  <Text
                    style={[s.permissionLabel, { color: statusColors.text }]}
                  >
                    {speakLabel}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            {!expanded ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={textFor(
                  language,
                  '取消语音输入',
                  'Cancel voice input',
                )}
                onPress={() => close()}
                style={s.close}
              >
                <X size={18} color={statusColors.secondaryText} />
              </Pressable>
            ) : null}
          </>
        </MiaoShortcutCard>
      ) : null}
      <View pointerEvents="box-none" style={s.cluster}>
        {menuVisible
          ? shortcutOptions.map((option, index) => (
              <Animated.View
                key={option.action}
                pointerEvents={expanded ? 'auto' : 'none'}
                accessibilityElementsHidden={!expanded}
                importantForAccessibility={
                  expanded ? 'auto' : 'no-hide-descendants'
                }
                style={[
                  s.optionPosition,
                  tone === 'xun' && s.optionPositionXun,
                  {
                    bottom: bottomOffset + (triggerSize - optionSize) / 2,
                    opacity: optionFade[index],
                    transform: [
                      {
                        translateX: Animated.multiply(
                          optionSlide[index],
                          option.x,
                        ),
                      },
                      {
                        translateY: Animated.multiply(
                          optionSlide[index],
                          option.y,
                        ),
                      },
                      {
                        scale: optionSlide[index].interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.42, 1],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <Pressable
                  key={option.action}
                  accessibilityRole="button"
                  accessibilityLabel={optionAccessibilityLabel(option.action)}
                  accessibilityState={{
                    selected: selected === option.action,
                    disabled: !expanded,
                  }}
                  disabled={!expanded}
                  onPress={expanded ? () => perform(option.action) : undefined}
                  style={[
                    s.option,
                    tone === 'xun' && s.optionXun,
                    tone !== 'xun' && selected === option.action
                      ? s.optionSelected
                      : s.optionDefault,
                  ]}
                >
                  <Svg
                    height="100%"
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                    width="100%"
                  >
                    <Defs>
                      <LinearGradient
                        id={`${optionGradientId}-${option.action}`}
                        x1="0"
                        x2="1"
                        y1="0"
                        y2="1"
                      >
                        <Stop
                          offset="0"
                          stopColor={
                            tone === 'xun'
                              ? '#FBFCFF'
                              : selected === option.action
                              ? '#B9F6EF'
                              : '#F6F8FF'
                          }
                        />
                        <Stop
                          offset="1"
                          stopColor={
                            tone === 'xun'
                              ? '#E3E8F2'
                              : selected === option.action
                              ? '#77DED8'
                              : '#E1E7F1'
                          }
                        />
                      </LinearGradient>
                    </Defs>
                    <Rect
                      fill={`url(#${optionGradientId}-${option.action})`}
                      height="100%"
                      rx={optionRadius}
                      width="100%"
                    />
                  </Svg>
                  <ShortcutIcon
                    action={option.action}
                    tone={tone}
                    color={tone === 'xun' ? '#171722' : '#060B10'}
                  />
                  <Text
                    style={[s.optionLabel, tone === 'xun' && s.optionLabelXun]}
                  >
                    {optionText(option.action)}
                  </Text>
                </Pressable>
              </Animated.View>
            ))
          : null}
        {tone === 'miao' && phase === 'listening'
          ? [pulse, pulseLate].map((value, index) => (
              // Prototype `voice-pulse`: `from { opacity: .8; scale(.82) }` →
              // `to { opacity: 0; scale(1.38) }`, drawn twice with the second
              // ring delayed .55s.
              <Animated.View
                key={index === 0 ? 'pulse-first' : 'pulse-late'}
                testID="voice-pulse"
                pointerEvents="none"
                style={[
                  s.pulse,
                  {
                    bottom: bottomOffset + (triggerSize - 48) / 2,
                    right: 20 + (triggerSize - 48) / 2,
                    borderColor: colors.text,
                    opacity: value.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.8, 0],
                    }),
                    transform: [
                      { rotate: '45deg' },
                      {
                        scale: value.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.82, 1.38],
                        }),
                      },
                    ],
                  },
                ]}
              />
            ))
          : null}
        <View
          key={`voice-trigger-${tone}`}
          {...responder.panHandlers}
          accessible
          accessibilityRole="button"
          accessibilityLabel={textFor(
            language,
            tone === 'xun' ? '打开语音快捷菜单' : '长按打开妙页快捷菜单',
            tone === 'xun' ? 'Open voice shortcuts' : 'Hold for Miao shortcuts',
          )}
          accessibilityHint={textFor(
            language,
            tone === 'xun'
              ? '长按后滑向语音、未读或规划；原地松开取消。轻点仅关闭已展开的快捷入口。'
              : '按住说话，滑到妙管家松手发送。也可滑到键盘或瀑布。移到选项外松手取消。轻点仅关闭已展开的快捷入口。',
            tone === 'xun'
              ? 'Hold and slide to Voice, Unread or Plan. Release in place to cancel. A tap only closes an open menu.'
              : 'Hold to speak, then slide to Butler and release to send. Slide to Type or Feed. Release outside an option to cancel. A tap only closes an open menu.',
          )}
          accessibilityState={{
            expanded,
            busy: ['preparing', 'finishing', 'submitting'].includes(phase),
          }}
          accessibilityActions={[
            {
              name: 'longpress',
              label: textFor(
                language,
                tone === 'xun' ? '打开语音菜单' : '打开妙页快捷菜单',
                tone === 'xun' ? 'Open voice menu' : 'Open Miao shortcuts',
              ),
            },
            ...(tone === 'miao'
              ? [
                  {
                    name: 'open-shortcuts',
                    label: textFor(
                      language,
                      '打开快捷菜单',
                      'Open shortcut menu',
                    ),
                  },
                  {
                    name: 'toggle-task-layout',
                    label: textFor(
                      language,
                      '切换任务布局',
                      'Switch task layout',
                    ),
                  },
                ]
              : []),
          ]}
          onAccessibilityAction={event => {
            if (!active) return;
            const { actionName } = event.nativeEvent;
            if (actionName === 'longpress' || actionName === 'open-shortcuts')
              openShortcuts();
            else if (tone === 'miao' && actionName === 'toggle-task-layout') {
              close();
              callbacksRef.current.onToggleFeed();
            }
          }}
          onAccessibilityTap={() => {
            if (expandedRef.current) close();
          }}
          style={[
            s.triggerTouch,
            {
              bottom: bottomOffset - triggerTouchInset,
              right: (tone === 'xun' ? 22 : 20) - triggerTouchInset,
              width: triggerTouchSize,
              height: triggerTouchSize,
            },
          ]}
        >
          {triggerActive ? (
            <>
              <View
                pointerEvents="none"
                testID="voice-trigger-halo"
                style={[
                  s.triggerHalo,
                  tone === 'xun' && s.triggerHaloXun,
                  {
                    width: triggerSize + 14,
                    height: triggerSize + 14,
                    transform: [{ rotate: tone === 'miao' ? '45deg' : '0deg' }],
                  },
                ]}
              />
              <View
                pointerEvents="none"
                style={[
                  s.triggerOutline,
                  tone === 'xun' && s.triggerOutlineXun,
                  {
                    width: triggerSize + 10,
                    height: triggerSize + 10,
                    transform: [{ rotate: tone === 'miao' ? '45deg' : '0deg' }],
                  },
                ]}
              />
            </>
          ) : null}
          <View
            pointerEvents="none"
            style={[
              s.trigger,
              tone === 'xun' && s.triggerXun,
              triggerActive && s.triggerExpanded,
              expanded && tone === 'xun' && s.triggerExpandedXun,
              {
                width: triggerSize,
                height: triggerSize,
                transform: [{ rotate: tone === 'miao' ? '45deg' : '0deg' }],
              },
            ]}
          >
            <Svg height="100%" style={StyleSheet.absoluteFill} width="100%">
              <Defs>
                <LinearGradient
                  id={triggerGradientId}
                  x1="0"
                  x2="1"
                  y1="0"
                  y2="1"
                >
                  <Stop offset="0" stopColor={triggerGradient[0]} />
                  <Stop offset="1" stopColor={triggerGradient[1]} />
                </LinearGradient>
              </Defs>
              <Rect
                fill={`url(#${triggerGradientId})`}
                height="100%"
                rx={tone === 'xun' ? 19 : 21}
                width="100%"
              />
            </Svg>
            <View
              style={{
                transform: [{ rotate: tone === 'miao' ? '-45deg' : '0deg' }],
              }}
            >
              {tone === 'miao' && statusShown ? (
                <AssistantMark color="#FFFFFF" />
              ) : phase === 'preparing' || phase === 'finishing' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : tone === 'xun' ? (
                <AssistantMark color={expanded ? '#FFFFFF' : '#070B11'} />
              ) : (
                <Mic size={32} color={expanded ? '#FFFFFF' : '#070B11'} />
              )}
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  cluster: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  triggerTouch: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trigger: {
    width: miaoTriggerSize,
    height: miaoTriggerSize,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    // Prototype `.fab`: a rounded square with a soft active halo.
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
    overflow: 'hidden',
  },
  triggerXun: {
    width: 54,
    height: 54,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#CDD7E2',
    shadowColor: '#243E5D',
    shadowOpacity: 0.13,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 5 },
  },
  triggerExpanded: {
    borderWidth: 0,
  },
  triggerExpandedXun: {
    shadowOpacity: 0,
  },
  triggerHalo: {
    position: 'absolute',
    borderRadius: 26,
    backgroundColor: '#72E6DF45',
  },
  triggerHaloXun: { backgroundColor: '#B9EDE244' },
  triggerOutline: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 24,
    borderColor: '#B7EEE8',
  },
  triggerOutlineXun: { borderColor: '#94E4DB' },
  optionPosition: {
    position: 'absolute',
    right: 20,
  },
  optionPositionXun: { right: 23 },
  option: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  optionXun: {
    width: 49,
    height: 49,
    borderRadius: 24.5,
    borderWidth: 0,
    gap: 3,
    // V20 gives each light shortcut a very soft white halo; the cyan active
    // halo belongs only to the main trigger.
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.3,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  optionDefault: { borderColor: 'transparent' },
  optionSelected: { borderColor: 'transparent', borderWidth: 0 },
  miaoMenuBackdrop: {
    bottom: 89,
    backgroundColor: '#00000047',
  },
  xunMenuBackdrop: {
    bottom: 89,
    backgroundColor: '#00000033',
  },
  optionLabel: {
    color: '#060B10',
    fontSize: 12,
    fontWeight: '500',
    marginTop: -1,
  },
  optionLabelXun: {
    color: '#171722',
    fontSize: 11,
    fontWeight: '400',
    marginTop: 0,
  },
  pulse: {
    position: 'absolute',
    width: 48,
    height: 48,
    right: 16,
    borderWidth: 1,
    borderRadius: 22,
  },
  miaoStatus: {
    minHeight: 79,
    padding: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  xunStatus: {
    position: 'absolute',
    top: 3,
    left: 13,
    right: 13,
    padding: 0,
    borderWidth: 0,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.035,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  xunStatusBackdrop: {
    bottom: 86,
    backgroundColor: '#00000033',
  },
  xunStatusHeading: {
    minHeight: 74,
    padding: 16,
    backgroundColor: '#F4F6F9',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    position: 'relative',
  },
  xunStatusIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#CBD5DD',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  xunStatusHeadingCopy: { flex: 1, minWidth: 0 },
  xunStatusTitle: {
    color: '#171722',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 5,
  },
  xunStatusSubtitle: { color: '#777777', fontSize: 12 },
  xunStatusClose: {
    position: 'absolute',
    top: 17,
    right: 17,
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: '#CCD6DF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  xunStatusContent: {
    paddingTop: 13,
    paddingHorizontal: 17,
    paddingBottom: 17,
  },
  xunTranscript: {
    minHeight: 67,
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#F4F6F9',
    color: '#737373',
    fontSize: 12,
    lineHeight: 19,
    textAlignVertical: 'top',
  },
  xunStatusNote: {
    marginVertical: 13,
    marginHorizontal: 16,
    color: '#777777',
    fontSize: 12,
    lineHeight: 18,
  },
  xunPermissionAction: {
    alignSelf: 'flex-start',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CED8E3',
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 13,
  },
  xunPermissionLabel: { color: '#171722', fontSize: 12, fontWeight: '600' },
  xunStatusAction: {
    paddingVertical: 17,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CED8E3',
    marginBottom: 13,
  },
  xunStatusActionTitle: {
    color: '#171722',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  xunStatusActionText: {
    color: '#777777',
    fontSize: 12,
    lineHeight: 19,
  },
  xunStatusButtons: { flexDirection: 'row', gap: 12 },
  xunSecondaryButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#667087',
    alignItems: 'center',
    justifyContent: 'center',
  },
  xunSecondaryButtonLabel: { color: '#171722', fontSize: 14 },
  xunPrimaryButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: 24,
    backgroundColor: '#00C7CB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  xunPrimaryButtonDisabled: { opacity: 0.7 },
  xunPrimaryButtonLabel: {
    color: '#073B3D',
    fontSize: 14,
    fontWeight: '600',
  },
  statusIdentity: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4,
    maxWidth: '36%',
  },
  statusIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#00C7CB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCopy: { flex: 1, gap: 4 },
  statusTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  transcript: { fontSize: 13, lineHeight: 18 },
  permissionAction: { minHeight: 44, justifyContent: 'center' },
  permissionLabel: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  statusText: { fontSize: 15, lineHeight: 21, fontWeight: '500' },
  close: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
