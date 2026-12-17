import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { FileText, Film, X } from 'lucide-react-native';
import { textFor } from '../../../shared/i18n';
import { reviewStyles as s } from './chatAttachmentReviewStyles';
import type { ChatAttachmentReviewProps } from './chatAttachmentReviewTypes';
import { LocalVideoPreview } from './ChatLocalVideoPreview';

export function AttachmentReviewList({
  review,
  locked,
  videoStyle,
}: {
  review: ChatAttachmentReviewProps;
  locked: boolean;
  videoStyle: ViewStyle;
}) {
  const { items, palette, language, onRemove, draft, replyName } = review;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  return (
    <ScrollView contentContainerStyle={s.list}>
      {items.map(item => (
        <View
          key={item.clientKey}
          style={[s.card, { backgroundColor: palette.surface }]}
        >
          {item.kind === 'image' && item.localUri ? (
            <Image
              source={{ uri: item.localUri }}
              resizeMode="contain"
              accessibilityLabel={item.filename}
              style={[s.image, { backgroundColor: palette.soft }]}
            />
          ) : null}
          {item.kind === 'video' && item.localUri ? (
            <LocalVideoPreview
              videoStyle={videoStyle}
              uri={item.localUri}
              locked={locked}
              palette={palette}
              language={language}
            />
          ) : null}
          <View style={s.row}>
            {item.kind === 'video' ? (
              <Film color={palette.secondaryText} size={20} />
            ) : null}
            {item.kind === 'file' ? (
              <FileText color={palette.secondaryText} size={20} />
            ) : null}
            <View style={s.filename}>
              <Text numberOfLines={1} style={{ color: palette.text }}>
                {item.filename}
              </Text>
              {item.byteSize > 0 ? (
                <Text style={{ color: palette.secondaryText }}>
                  {item.byteSize >= 1024 * 1024
                    ? `${(item.byteSize / (1024 * 1024)).toFixed(1)} MB`
                    : `${Math.max(1, Math.round(item.byteSize / 1024))} KB`}
                </Text>
              ) : null}
            </View>
            {item.status === 'uploading' ? (
              <ActivityIndicator
                color={palette.mint}
                accessibilityLabel={t('上传中', 'Uploading')}
              />
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(
                `移除${item.filename}`,
                `Remove ${item.filename}`,
              )}
              disabled={locked}
              onPress={() => onRemove(item.clientKey)}
              style={s.hit}
            >
              <X color={palette.secondaryText} size={18} />
            </Pressable>
          </View>
          {item.status === 'failed' ? (
            <View style={s.row}>
              <Text style={[s.filename, { color: palette.rose }]}>
                {item.error || t('上传失败', 'Upload failed')}
              </Text>
            </View>
          ) : null}
        </View>
      ))}
      {draft.trim() || replyName ? (
        <View style={[s.draft, { backgroundColor: palette.surface }]}>
          {replyName ? (
            <Text style={{ color: palette.secondaryText }}>
              {t(`回复 ${replyName}`, `Reply to ${replyName}`)}
            </Text>
          ) : null}
          {draft.trim() ? (
            <Text style={{ color: palette.text }}>{draft.trim()}</Text>
          ) : null}
        </View>
      ) : null}
      {!items.length ? (
        <Text style={{ color: palette.secondaryText }}>
          {t('未选择附件', 'No attachments selected')}
        </Text>
      ) : null}
    </ScrollView>
  );
}
