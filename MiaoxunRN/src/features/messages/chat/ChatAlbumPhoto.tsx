import React, { memo, useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { ImageOff } from 'lucide-react-native';
import { readChatPhoto } from '../../../services/chatPhotoLibrary';
import { albumStyles as styles } from './chatAlbumStyles';
import { AlbumTextButton } from './ChatAlbumTextButton';

export const AlbumPhoto = memo(function RenderAlbumPhoto({
  id,
  preview = false,
  localUri,
  color,
  retryLabel,
}: {
  id: string;
  preview?: boolean;
  localUri?: string;
  color: string;
  retryLabel?: string;
}) {
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (localUri) return;
    let active = true;
    readChatPhoto(id, preview)
      .then(result => {
        if (active) setUri(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id, preview, localUri, attempt]);
  if (localUri || uri)
    return (
      <Image
        source={{ uri: localUri || uri }}
        resizeMode={preview ? 'contain' : 'cover'}
        style={StyleSheet.absoluteFill}
        accessible={false}
      />
    );
  if (failed && preview)
    return (
      <AlbumTextButton
        color={color}
        label={retryLabel ?? 'Retry'}
        onPress={() => {
          setFailed(false);
          setAttempt(value => value + 1);
        }}
      />
    );
  return failed ? (
    <View style={styles.center} accessible={false}>
      <ImageOff color={color} size={23} />
    </View>
  ) : (
    <ActivityIndicator color={color} style={StyleSheet.absoluteFill} />
  );
});
