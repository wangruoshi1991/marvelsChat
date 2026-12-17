import React from 'react';
import {
  Keyboard,
  Pressable,
  Text,
  TextInput,
  View,
  type TextStyle,
} from 'react-native';
import { Check } from 'lucide-react-native';
import { textFor } from '../../../shared/i18n';
import { reviewStyles as s } from './chatAttachmentReviewStyles';
import type { ChatAttachmentReviewProps } from './chatAttachmentReviewTypes';

export function AttachmentReviewFooter({
  review,
  locked,
  blocked,
  hasLocation,
  addressUnavailable,
  checkColor,
  sendTextStyle,
}: {
  review: ChatAttachmentReviewProps;
  locked: boolean;
  blocked: boolean;
  hasLocation: boolean;
  addressUnavailable: boolean;
  checkColor: string;
  sendTextStyle: TextStyle;
}) {
  const {
    items,
    language,
    palette,
    busy,
    photoSelection = false,
    onChangePhotoCaption,
    photoCaption = '',
    replyName,
    onTogglePhotoReply,
    photoReplySelected = false,
    sendError,
    sendBlockReason,
    onChooseMore,
    chooseMoreLabel,
    onSend,
  } = review;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  return (
    <View style={[s.footer, { borderTopColor: palette.border }]}>
      {photoSelection && onChangePhotoCaption ? (
        <TextInput
          testID="chat-photo-caption"
          value={photoCaption}
          onChangeText={onChangePhotoCaption}
          editable={!locked}
          multiline
          maxLength={1000}
          accessibilityLabel={t('添加照片说明', 'Add a photo caption')}
          placeholder={t('添加照片说明', 'Add a photo caption')}
          placeholderTextColor={palette.secondaryText}
          style={[
            s.caption,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.text,
            },
          ]}
        />
      ) : null}
      {photoSelection && replyName && onTogglePhotoReply ? (
        <Pressable
          testID="chat-photo-include-reply"
          accessibilityRole="checkbox"
          accessibilityState={{
            checked: photoReplySelected,
            disabled: locked,
          }}
          disabled={locked}
          onPress={onTogglePhotoReply}
          style={s.replyOption}
        >
          <View
            style={[
              s.checkbox,
              {
                borderColor: photoReplySelected
                  ? palette.mint
                  : palette.secondaryText,
                backgroundColor: photoReplySelected
                  ? palette.mint
                  : palette.surface,
              },
            ]}
          >
            {photoReplySelected ? <Check size={14} color={checkColor} /> : null}
          </View>
          <Text style={[s.replyLabel, { color: palette.text }]}>
            {t(`回复 ${replyName}`, `Reply to ${replyName}`)}
          </Text>
        </Pressable>
      ) : null}
      {sendError || sendBlockReason ? (
        <Text
          accessibilityRole={sendError ? 'alert' : undefined}
          accessibilityLiveRegion="polite"
          style={{
            color: sendError ? palette.rose : palette.secondaryText,
          }}
        >
          {sendError || sendBlockReason}
        </Text>
      ) : null}
      <View style={s.footerActions}>
        {!!onChooseMore && !!chooseMoreLabel ? (
          <Pressable
            testID="chat-attachment-review-choose"
            accessibilityRole="button"
            disabled={locked}
            onPress={() => {
              Keyboard.dismiss();
              onChooseMore();
            }}
            style={[
              s.choose,
              { borderColor: palette.border },
              locked && s.disabled,
            ]}
          >
            <Text style={{ color: palette.text }}>{chooseMoreLabel}</Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="chat-attachment-review-send"
          accessibilityRole="button"
          accessibilityState={{ disabled: blocked, busy }}
          disabled={blocked}
          onPress={() => {
            if (blocked) return;
            Keyboard.dismiss();
            onSend();
          }}
          style={[
            s.send,
            { backgroundColor: palette.mint },
            blocked && s.disabled,
          ]}
        >
          <Text style={sendTextStyle}>
            {busy
              ? t('发送中…', 'Sending…')
              : sendError || items.some(item => item.status === 'failed')
              ? t(`重试发送（${items.length}）`, `Retry send (${items.length})`)
              : hasLocation
              ? addressUnavailable
                ? t('仅发送地图位置', 'Send map location only')
                : t('发送位置', 'Send location')
              : t(`发送（${items.length}）`, `Send (${items.length})`)}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
