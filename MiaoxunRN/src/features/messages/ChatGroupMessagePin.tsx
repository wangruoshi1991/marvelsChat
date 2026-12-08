import React, { useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronRight, Pin, PinOff, RotateCw } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  GroupMessagePinDuration,
  GroupMessagePinState,
} from '../../services/api/groupMessagePinApi';
import { textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

type Props = { palette: ThemeColors; language: Language };

export function ChatGroupPinBanner({
  palette,
  language,
  pin,
  readFailed,
  busy,
  compact = false,
  onOpen,
  onClear,
  clearButtonRef,
  onRetry,
}: Props & {
  pin?: GroupMessagePinState['pin'];
  readFailed: boolean;
  busy: boolean;
  compact?: boolean;
  onOpen: () => void;
  onClear?: () => void;
  clearButtonRef?: React.Ref<View>;
  onRetry: () => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const clearLabel = t('取消置顶', 'Unpin message');
  const title = readFailed
    ? t('群置顶加载失败', 'Could not load the group pin')
    : pin
    ? t('群置顶', 'Group pin')
    : t('群置顶 · 消息不可查看', 'Group pin · Message unavailable');
  const preview = pin
    ? [pin.senderName, pin.preview || t('消息', 'Message')]
        .filter(Boolean)
        .join(' · ')
    : undefined;
  const bannerTitle = compact && pin ? t('置顶', 'Pin') : title;
  const BannerIcon = compact && readFailed ? RotateCw : Pin;
  return (
    <View
      style={[
        s.banner,
        compact
          ? s.compactBanner
          : { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Pressable
        style={[s.bannerBody, compact && s.compactBannerBody]}
        accessibilityRole={pin || readFailed ? 'button' : undefined}
        accessibilityLabel={
          pin
            ? [title, pin.senderName, pin.preview]
                .filter(Boolean)
                .join(language === 'zh' ? '，' : ', ')
            : title
        }
        accessibilityHint={
          pin ? t('定位到原消息', 'Jump to the original message') : undefined
        }
        onPress={pin ? onOpen : readFailed ? onRetry : undefined}
        testID={pin ? 'chat-group-pin-open' : undefined}
      >
        <BannerIcon accessible={false} size={16} color={palette.text} />
        <View style={s.preview}>
          <Text
            numberOfLines={1}
            style={[s.bannerTitle, { color: palette.text }]}
          >
            {bannerTitle}
            {compact && preview ? (
              <Text
                style={[s.compactPreview, { color: palette.secondaryText }]}
              >
                {' · '}
                {preview}
              </Text>
            ) : null}
          </Text>
          {!compact && preview ? (
            <Text numberOfLines={1} style={{ color: palette.secondaryText }}>
              {preview}
            </Text>
          ) : null}
        </View>
        {!compact && pin ? (
          <ChevronRight
            accessible={false}
            size={16}
            color={palette.secondaryText}
          />
        ) : null}
        {!compact && readFailed ? (
          <RotateCw
            accessible={false}
            size={16}
            color={palette.secondaryText}
          />
        ) : null}
      </Pressable>
      {onClear ? (
        <Pressable
          ref={clearButtonRef}
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={onClear}
          testID="chat-group-pin-clear"
          style={s.clear}
        >
          <PinOff
            size={18}
            color={busy ? palette.secondaryText : palette.text}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ChatGroupPinSheet({
  palette,
  language,
  kind,
  replacing,
  reduceMotion,
  onCancel,
  onConfirm,
  onDismiss,
}: Props & {
  kind: 'set' | 'clear';
  replacing?: boolean;
  reduceMotion: boolean;
  onCancel: () => void;
  onConfirm: (duration: GroupMessagePinDuration) => void;
  onDismiss?: (confirmed: boolean) => void;
}) {
  const [duration, setDuration] = useState<GroupMessagePinDuration>('24h');
  const titleRef = useRef<Text>(null);
  const confirmed = useRef(false);
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const choices: { value: GroupMessagePinDuration; label: string }[] = [
    { value: '24h', label: t('24 小时', '24 hours') },
    { value: '7d', label: t('7 天', '7 days') },
    { value: 'indefinite', label: t('长期', 'Until unpinned') },
  ];
  const clear = kind === 'clear';
  const title = clear
    ? t('取消置顶', 'Unpin message')
    : replacing
    ? t('替换群置顶', 'Replace the group pin')
    : t('置顶消息', 'Pin message');
  const confirm = clear
    ? t('确认取消置顶', 'Confirm unpin')
    : replacing
    ? t('确认替换', 'Replace pin')
    : t('确认置顶', 'Confirm pin');

  return (
    <Sheet
      id="chat-group-pin"
      enterDuration={!reduceMotion && Platform.OS === 'android' ? 200 : 0}
      exitDuration={reduceMotion ? 0 : Platform.OS === 'android' ? 200 : 400}
      onRequestClose={onCancel}
      onShow={() => {
        if (titleRef.current)
          AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
      }}
      onDismiss={onDismiss ? () => onDismiss(confirmed.current) : undefined}
    >
      <SafeAreaView style={s.overlay} edges={['bottom', 'top']}>
        <Pressable
          accessible={false}
          testID="chat-group-pin-backdrop"
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
        />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onCancel}
          testID="chat-group-pin-sheet"
          style={[s.panel, { backgroundColor: palette.surface }]}
        >
          <ScrollView bounces={false} contentContainerStyle={s.sheetContent}>
            <Text
              ref={titleRef}
              accessibilityRole="header"
              style={[s.title, { color: palette.text }]}
            >
              {title}
            </Text>
            <Text style={[s.detail, { color: palette.secondaryText }]}>
              {clear
                ? t(
                    '群成员将不再看到这条置顶横幅。',
                    'The banner will be removed for group members.',
                  )
                : replacing
                ? t(
                    '这条消息将替换当前群置顶。请选择时长。',
                    'This message will replace the current group pin. Choose a duration.',
                  )
                : t(
                    '可查看原消息的群成员将在聊天顶部看到它。',
                    'Group members who can see the original message will see it at the top of chat.',
                  )}
            </Text>
            {!clear ? (
              <View accessibilityRole="radiogroup" style={s.choices}>
                {choices.map(choice => {
                  const checked = choice.value === duration;
                  return (
                    <Pressable
                      key={choice.value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked }}
                      onPress={() => setDuration(choice.value)}
                      testID={`chat-group-pin-duration-${choice.value}`}
                      style={[
                        s.choice,
                        {
                          backgroundColor: checked
                            ? palette.soft
                            : palette.surface,
                          borderColor: checked ? palette.text : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          { color: palette.text },
                          checked && s.selectedChoice,
                        ]}
                      >
                        {choice.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <View style={s.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={onCancel}
                testID="chat-group-pin-cancel"
                style={[s.action, { borderColor: palette.border }]}
              >
                <Text style={[s.buttonText, { color: palette.text }]}>
                  {t('取消', 'Cancel')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  confirmed.current = true;
                  onConfirm(duration);
                }}
                testID="chat-group-pin-confirm"
                style={[
                  s.action,
                  { borderColor: clear ? palette.rose : palette.text },
                ]}
              >
                <Text
                  style={[
                    s.buttonText,
                    { color: clear ? palette.rose : palette.text },
                  ]}
                >
                  {confirm}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Sheet>
  );
}

const s = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compactBanner: { flex: 1, minWidth: 0, borderBottomWidth: 0 },
  bannerBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 9,
  },
  compactBannerBody: { minWidth: 44, paddingHorizontal: 8, gap: 6 },
  compactPreview: { fontWeight: '400' },
  preview: { flex: 1, minWidth: 0 },
  bannerTitle: { fontSize: 12, fontWeight: '700' },
  clear: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  panel: { maxHeight: '100%', borderRadius: 20 },
  sheetContent: { padding: 16, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  detail: { fontSize: 14, lineHeight: 20 },
  choices: { gap: 6 },
  choice: {
    minHeight: 44,
    padding: 10,
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  selectedChoice: { fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    minHeight: 44,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttonText: { fontWeight: '700', textAlign: 'center' },
});
