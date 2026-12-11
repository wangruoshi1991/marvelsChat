import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MoreHorizontal } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import { SettingsLinkRow, SettingsSection } from '../../shared/settingsUi';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

type ProfileMenuItem = {
  label: string;
  destructive?: boolean;
  onPress: () => void;
};

export function ProfileMoreAction({
  language,
  palette,
  items,
}: {
  language: Language;
  palette: ThemeColors;
  items: ProfileMenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const label = textFor(language, '更多', 'More');
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={styles.trigger}
      >
        <MoreHorizontal color={palette.text} size={24} />
      </Pressable>
      {open ? (
        <Sheet enterDuration={0} exitDuration={0} onRequestClose={close}>
          <SafeAreaView edges={['bottom']} style={styles.overlay}>
            <Pressable
              accessible={false}
              onPress={close}
              style={StyleSheet.absoluteFill}
            />
            <View accessibilityViewIsModal onAccessibilityEscape={close}>
              <SettingsSection palette={palette}>
                {items.map(item => (
                  <SettingsLinkRow
                    key={item.label}
                    palette={palette}
                    title={item.label}
                    destructive={item.destructive}
                    onPress={() => {
                      close();
                      item.onPress();
                    }}
                  />
                ))}
                <SettingsLinkRow
                  palette={palette}
                  title={textFor(language, '取消', 'Cancel')}
                  onPress={close}
                />
              </SettingsSection>
            </View>
          </SafeAreaView>
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
