import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Sheet } from '../../shared/overlay/OverlayHost';
import { styles } from '../../shared/styles';

export function AlbumOperationPickerSheet({
  children,
  backgroundColor,
  onRequestClose,
  onShow,
  onDismiss,
}: {
  children: React.ReactNode;
  backgroundColor: string;
  onRequestClose: () => void;
  onShow?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <Sheet
      id="chat-album-operation"
      enterDuration={0}
      exitDuration={0}
      onRequestClose={onRequestClose}
      onShow={onShow}
      onDismiss={onDismiss}
    >
      <SafeAreaView style={[styles.chatSwipeSurface, { backgroundColor }]}>
        {children}
      </SafeAreaView>
    </Sheet>
  );
}
