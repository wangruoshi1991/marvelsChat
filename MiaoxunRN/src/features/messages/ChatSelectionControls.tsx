import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, Forward, Trash2 } from 'lucide-react-native';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

export function SelectableChatMessage({
  children,
  checked,
  disabled,
  id,
  label,
  onPress,
  palette,
}: {
  children: React.ReactNode;
  checked: boolean;
  disabled: boolean;
  id: string;
  label: string;
  onPress: () => void;
  palette: ThemeColors;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      testID={`chat-select-message-${id}`}
      disabled={disabled}
      onPress={onPress}
      style={s.message}
    >
      <View
        style={[
          s.checkbox,
          checked
            ? { borderColor: palette.text, backgroundColor: palette.text }
            : { borderColor: palette.secondaryText },
          disabled && s.unavailableCheckbox,
        ]}
      >
        {checked ? <Check size={14} color={palette.background} /> : null}
      </View>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={s.messageContent}
      >
        {children}
      </View>
    </Pressable>
  );
}

export function ChatSelectionBar({
  palette,
  language,
  count,
  onForward,
  forwardBlocked,
  onDelete,
  deleteButtonRef,
}: {
  palette: ThemeColors;
  language: Language;
  count: number;
  onForward?: () => void;
  forwardBlocked: boolean;
  onDelete?: () => void;
  deleteButtonRef?: React.Ref<View>;
}) {
  const forwardLabel = textFor(language, '转发', 'Forward');
  const deleteLabel = textFor(language, '删除', 'Delete');
  return (
    <View
      testID="chat-selection-bar"
      style={[
        s.bar,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={s.actions}>
        {onForward ? (
          <Pressable
            testID="chat-selection-forward"
            accessibilityRole="button"
            accessibilityLabel={forwardLabel}
            accessibilityState={{ disabled: forwardBlocked }}
            disabled={forwardBlocked}
            onPress={onForward}
            style={[s.action, forwardBlocked && s.disabled]}
          >
            <Forward size={20} color={palette.text} />
            <Text style={[s.label, { color: palette.text }]}>
              {forwardLabel}
            </Text>
          </Pressable>
        ) : null}
        {onDelete ? (
          <Pressable
            ref={deleteButtonRef}
            testID="chat-selection-delete"
            accessibilityRole="button"
            accessibilityLabel={deleteLabel}
            accessibilityState={{ disabled: !count }}
            disabled={!count}
            onPress={onDelete}
            style={[s.action, !count && s.disabled]}
          >
            <Trash2 size={20} color={palette.rose} />
            <Text style={[s.label, { color: palette.rose }]}>
              {deleteLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {forwardBlocked && !!count && onForward ? (
        <Text style={[s.hint, { color: palette.secondaryText }]}>
          {textFor(
            language,
            '所选消息中有无法转发的内容',
            'Some selected messages cannot be forwarded',
          )}
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  message: { flexDirection: 'row', alignItems: 'center' },
  messageContent: { flex: 1, minWidth: 0 },
  checkbox: {
    height: 22,
    width: 22,
    marginLeft: 12,
    borderWidth: 1,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unavailableCheckbox: { opacity: 0.35 },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  actions: { flexDirection: 'row' },
  action: {
    flex: 1,
    minHeight: 52,
    paddingVertical: 7,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 3,
  },
  label: { fontSize: 12, fontWeight: '600' },
  hint: { fontSize: 12, textAlign: 'center', paddingBottom: 6 },
  disabled: { opacity: 0.45 },
});
