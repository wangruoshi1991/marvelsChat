import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  groupAnnouncementApi,
  type GroupAnnouncementState,
} from '../../services/api/groupAnnouncementApi';
import { MiaoxunApiError } from '../../services/api/http';
import { textFor } from '../../shared/i18n';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import type { ThemeColors } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { messageTimeText } from './messageUtils';
import { ChatPageSurface } from './ChatPageSurface';

type Props = {
  scope: string;
  groupId: string;
  token: string;
  palette: ThemeColors;
  language: Language;
  minimumVersion?: number;
  syncVersion?: number;
  onClose: () => void;
  onChanged?: (state: GroupAnnouncementState) => void;
};

type Problem = 'load' | 'unavailable' | 'confirmation' | 'changed';
type Operation = { owner: object; kind: 'read' | 'acknowledge' };
type ViewState = {
  owner: object;
  announcement?: GroupAnnouncementState;
  pending?: Operation['kind'];
  problem?: Problem;
};

const changed = (error: unknown) =>
  error instanceof MiaoxunApiError &&
  error.code === 'GROUP_ANNOUNCEMENT_CHANGED';

const accessDenied = (error: unknown) =>
  error instanceof MiaoxunApiError &&
  (error.status === 401 || error.status === 403 || error.status === 404);

function announcementTime(
  value: string | null | undefined,
  language: Language,
) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const time = messageTimeText(value);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return language === 'zh'
    ? `${year}年${month}月${day}日 ${time}`
    : `${month}/${day}/${year} ${time}`;
}

export type GroupAnnouncementScreenProps = Omit<Props, 'onClose'> & {
  voiceCallOverlay?: React.ReactNode;
  callOwnsBack: boolean;
  reduceMotion: boolean;
  allowRemoval: () => boolean;
};

export function GroupAnnouncementScreen({
  voiceCallOverlay,
  callOwnsBack,
  reduceMotion,
  allowRemoval,
  ...props
}: GroupAnnouncementScreenProps) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const closing = useRef(false);
  const dismissPanel = useRef<(() => void) | undefined>(undefined);
  const registerDismiss = useCallback((dismiss?: () => void) => {
    dismissPanel.current = dismiss;
  }, []);
  const canDismiss = focused && !callOwnsBack;
  const closeRoute = useCallback(() => {
    if (!navigation.isFocused()) return;
    closing.current = true;
    try {
      navigation.goBack();
    } finally {
      closing.current = false;
    }
  }, [navigation]);
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      navigation.dispatch(data.action);
    } else if (canDismiss && navigation.isFocused()) {
      dismissPanel.current?.();
    }
  });
  useAndroidEscape(canDismiss, () => dismissPanel.current?.());
  return (
    <SafeAreaProvider>
      <ChatGroupAnnouncementPanel
        {...props}
        onClose={closeRoute}
        onBackActionChange={registerDismiss}
        fullscreen={{ canDismiss, reduceMotion }}
      />
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}

export function ChatGroupAnnouncementPanel({
  scope,
  groupId,
  token,
  palette,
  language,
  minimumVersion = 0,
  syncVersion,
  onClose,
  onChanged,
  fullscreen,
  onBackActionChange,
}: Props & {
  fullscreen?: { canDismiss: boolean; reduceMotion: boolean };
  onBackActionChange?: (close?: () => void) => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const owner = useMemo(
    () => ({ scope, groupId, token }),
    [scope, groupId, token],
  );
  const isCurrent = useCurrentScope(owner);
  const closed = useRef<object | null>(null);
  const isOpen = useCallback(
    () => closed.current !== owner && isCurrent(),
    [isCurrent, owner],
  );
  const canDismiss = fullscreen?.canDismiss ?? true;
  const dismiss = useCallback(() => {
    if (!canDismiss || !isOpen()) return;
    closed.current = owner;
    onClose();
  }, [canDismiss, isOpen, onClose, owner]);
  useLayoutEffect(() => {
    onBackActionChange?.(dismiss);
    return () => onBackActionChange?.();
  }, [dismiss, onBackActionChange]);
  const operation = useRef<Operation | null>(null);
  const queuedRefresh = useRef<object | null>(null);
  const expectedVersion = useRef(minimumVersion);
  const changedCallback = useRef(onChanged);
  changedCallback.current = onChanged;
  expectedVersion.current = minimumVersion;
  const publishState = useCallback((state: GroupAnnouncementState) => {
    // Projection reconciliation cannot invalidate the server's result.
    try {
      Promise.resolve(changedCallback.current?.(state)).catch(() => {});
    } catch {}
  }, []);
  const [view, setView] = useState<ViewState>();
  const current = view?.owner === owner ? view : undefined;
  const announcement =
    current?.announcement && current.announcement.version >= minimumVersion
      ? current.announcement
      : undefined;
  const writeInFlight = current?.pending === 'acknowledge';
  const loading = !current || current.pending === 'read';

  const load = useCallback(
    async (preserveProblem = false) => {
      if (!isOpen()) return;
      if (
        operation.current?.owner === owner &&
        operation.current.kind === 'acknowledge'
      ) {
        queuedRefresh.current = owner;
        return;
      }
      const request: Operation = { owner, kind: 'read' };
      operation.current = request;
      const active = () => isOpen() && operation.current === request;
      setView(previous => ({
        owner,
        announcement:
          previous?.owner === owner ? previous.announcement : undefined,
        pending: 'read',
        problem:
          preserveProblem && previous?.owner === owner
            ? previous.problem
            : undefined,
      }));
      try {
        const result = await groupAnnouncementApi.get(groupId, token);
        if (!active()) return;
        if (result.version < expectedVersion.current) {
          setView({ owner, problem: 'load' });
          return;
        }
        setView(previous => ({
          owner,
          announcement: result,
          problem:
            preserveProblem &&
            result.version === previous?.announcement?.version &&
            !result.confirmed
              ? previous.problem
              : undefined,
        }));
        publishState(result);
      } catch (error) {
        if (active())
          setView({
            owner,
            problem: accessDenied(error) ? 'unavailable' : 'load',
          });
      } finally {
        if (operation.current === request) operation.current = null;
      }
    },
    [groupId, isOpen, owner, publishState, token],
  );

  useEffect(() => {
    load(true);
  }, [load, minimumVersion, syncVersion]);

  const confirmRead = async () => {
    if (
      !isOpen() ||
      operation.current?.owner === owner ||
      !announcement?.needsConfirmation ||
      announcement.version < expectedVersion.current ||
      announcement.confirmed
    )
      return;
    const target = announcement;
    const request: Operation = { owner, kind: 'acknowledge' };
    operation.current = request;
    const active = () => isOpen() && operation.current === request;
    setView({ owner, announcement: target, pending: 'acknowledge' });

    const apply = (result: GroupAnnouncementState) => {
      if (!active()) return;
      if (result.version < expectedVersion.current) {
        setView({ owner, problem: 'load' });
        return;
      }
      if (result.version !== target.version) {
        setView({ owner, announcement: result, problem: 'changed' });
      } else if (!result.confirmed) {
        setView({ owner, announcement: result, problem: 'confirmation' });
      } else {
        setView({ owner, announcement: result });
      }
      publishState(result);
    };

    try {
      let result: GroupAnnouncementState;
      try {
        result = await groupAnnouncementApi.confirmRead(
          groupId,
          { version: target.version },
          token,
        );
      } catch (error) {
        if (!active()) return;
        if (accessDenied(error)) {
          setView({ owner, problem: 'unavailable' });
          return;
        }
        try {
          result = await groupAnnouncementApi.get(groupId, token);
        } catch (readError) {
          if (active())
            setView({
              owner,
              problem: accessDenied(readError)
                ? 'unavailable'
                : changed(error)
                ? 'changed'
                : 'load',
            });
          return;
        }
      }
      apply(result);
    } finally {
      if (operation.current === request) operation.current = null;
      if (isOpen() && queuedRefresh.current === owner) {
        queuedRefresh.current = null;
        load(true);
      }
    }
  };

  const problems: Record<Problem, string> = {
    load: t(
      '群公告加载失败，请重试。',
      'Could not load the group announcement. Try again.',
    ),
    unavailable: t(
      '群公告不可查看。',
      'This group announcement is unavailable.',
    ),
    confirmation: t(
      '已读未获确认，请重试。',
      'Your read confirmation was not received. Try again.',
    ),
    changed: t(
      '群公告已更新，请重新查看。',
      'The announcement changed. Read the latest version.',
    ),
  };
  const content = announcement?.content;
  const status = announcement?.confirmation;
  const updatedAt = announcementTime(announcement?.updatedAt, language);
  const canConfirm = Boolean(
    content && announcement.needsConfirmation && !announcement.confirmed,
  );
  const panel = (
    <View
      style={s.screen}
      onAccessibilityEscape={dismiss}
      testID="group-announcement-detail"
    >
      <ChatHeader
        palette={palette}
        language={language}
        title={t('群公告', 'Group announcement')}
        onBack={dismiss}
      />
      <ScrollView contentContainerStyle={s.content}>
        {current?.problem ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="group-announcement-error"
            style={[s.detail, { color: palette.rose }]}
          >
            {problems[current.problem]}
          </Text>
        ) : null}
        {announcement ? (
          <>
            {updatedAt && content ? (
              <Text
                testID="group-announcement-updated-at"
                style={[s.detail, { color: palette.secondaryText }]}
              >
                {updatedAt}
              </Text>
            ) : null}
            <View
              style={[
                s.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <Text
                selectable={Boolean(content)}
                testID="group-announcement-content"
                style={[
                  s.body,
                  { color: content ? palette.text : palette.secondaryText },
                ]}
              >
                {content || t('暂无公告', 'No announcement')}
              </Text>
            </View>
            {status ? (
              <Text
                testID="group-announcement-confirmation-count"
                style={[s.detail, { color: palette.secondaryText }]}
              >
                {t(
                  `${status.confirmedCount}/${status.memberCount} 位成员已确认`,
                  `${status.confirmedCount} of ${status.memberCount} members confirmed`,
                )}
              </Text>
            ) : null}
            {content && announcement.version > 0 && announcement.confirmed ? (
              <Text
                accessibilityLiveRegion="polite"
                testID="group-announcement-confirmed"
                style={[s.detail, { color: palette.secondaryText }]}
              >
                {t('你已确认阅读', 'You confirmed that you read this')}
              </Text>
            ) : null}
          </>
        ) : null}
        {loading && !announcement ? (
          <ActivityIndicator
            accessibilityLabel={t(
              '正在读取群公告',
              'Loading group announcement',
            )}
            color={palette.text}
          />
        ) : null}
        {!announcement && !loading && !writeInFlight ? (
          <DetailButton
            palette={palette}
            id="group-announcement-retry"
            label={t('重新读取', 'Reload')}
            onPress={() => load()}
          />
        ) : null}
      </ScrollView>
      {canConfirm ? (
        <View style={[s.footer, { borderColor: palette.border }]}>
          <DetailButton
            palette={palette}
            id="group-announcement-confirm"
            label={
              writeInFlight
                ? t('正在确认…', 'Confirming…')
                : t('确认已读', 'Confirm read')
            }
            disabled={loading || writeInFlight}
            busy={writeInFlight}
            onPress={confirmRead}
          />
        </View>
      ) : null}
    </View>
  );
  return fullscreen ? (
    <ChatPageSurface
      backgroundColor={palette.background}
      onBack={dismiss}
      backGestureEnabled={canDismiss}
      reduceMotion={fullscreen.reduceMotion}
    >
      {panel}
    </ChatPageSurface>
  ) : (
    panel
  );
}

function DetailButton({
  palette,
  id,
  label,
  onPress,
  disabled,
  busy,
}: {
  palette: ThemeColors;
  id: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={id}
      style={[
        s.button,
        { backgroundColor: palette.soft, borderColor: palette.border },
        disabled && s.disabled,
      ]}
    >
      <Text style={[s.buttonLabel, { color: palette.text }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 12 },
  detail: { fontSize: 14, lineHeight: 20 },
  body: { fontSize: 16, lineHeight: 24 },
  card: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  footer: { padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  button: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: { fontWeight: '700', textAlign: 'center' },
  disabled: { opacity: 0.55 },
});
