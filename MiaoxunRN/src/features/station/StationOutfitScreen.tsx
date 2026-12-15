import React, { useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
  useRoute,
} from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCurrentScope } from '../../shared/useCurrentScope';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { styles } from '../../shared/styles';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../../models/language';
import type { useMiaoxunSession } from '../session';
import { StationCreateSheet } from './StationCreateSheet';
import type { StationOutfitPayload } from './stationTypes';

type OutfitSession = ReturnType<typeof useMiaoxunSession>;

/** A request remains pending for its account when its editor closes. */
export function useStationOutfitSave({
  session,
  onSaved,
  onActionMessage,
  onActionError,
}: {
  session: OutfitSession;
  onSaved: () => void;
  onActionMessage: (message: string) => void;
  onActionError: (error: unknown) => void;
}) {
  const owner = session.user && session.token ? session.user.id : '';
  const isCurrent = useCurrentScope(owner ? `${owner}:${session.token}` : null);
  const pending = useRef(new Set<string>());
  const [savingOwners, setSavingOwners] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const save = async (payload: StationOutfitPayload) => {
    if (!owner || !isCurrent() || pending.current.has(owner)) return false;
    pending.current.add(owner);
    setSavingOwners(new Set(pending.current));
    try {
      await session.createStationOutfit(payload);
      if (!isCurrent()) return false;
      onActionMessage(textFor(session.language, '穿搭已保存', 'Outfit saved'));
      onSaved();
      return true;
    } catch (error) {
      if (isCurrent()) onActionError(error);
      return false;
    } finally {
      pending.current.delete(owner);
      setSavingOwners(new Set(pending.current));
    }
  };
  return { isSaving: savingOwners.has(owner), save };
}

export type StationOutfitScreenProps = {
  owner: string;
  palette: ThemeColors;
  language: Language;
  isSaving: boolean;
  onSave: (payload: StationOutfitPayload) => Promise<boolean>;
  callOwnsBack: boolean;
  voiceCallOverlay?: React.ReactNode;
};

export function StationOutfitScreen({
  owner,
  palette,
  language,
  isSaving,
  onSave,
  callOwnsBack,
  voiceCallOverlay,
}: StationOutfitScreenProps) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const route = useRoute();
  const isCurrent = useCurrentScope(owner);
  const [saved, setSaved] = useState(false);
  const isOpen = () =>
    navigation.isFocused() &&
    navigation.getState()?.routes.at(-1)?.key === route.key;
  const close = () => {
    if (isCurrent() && isOpen() && !callOwnsBack) navigation.goBack();
  };

  usePreventRemove(focused && callOwnsBack, ({ data }) => {
    if (data.action.type === 'RESET') navigation.dispatch(data.action);
  });
  useAndroidEscape(focused && !callOwnsBack, () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else close();
  });

  useEffect(() => {
    if (saved && focused && !callOwnsBack) navigation.goBack();
  }, [callOwnsBack, focused, navigation, saved]);

  const save = async (payload: StationOutfitPayload) => {
    if (!isCurrent() || !isOpen()) return;
    if ((await onSave(payload)) && isCurrent() && isOpen()) setSaved(true);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <StationCreateSheet
        kind="outfit"
        palette={palette}
        language={language}
        isSaving={isSaving || saved}
        onBack={close}
        onSubmit={payload => {
          if (payload.kind === 'outfit') {
            const { title, note, visibility } = payload;
            save({ title, note, visibility });
          }
        }}
      />
      {focused ? voiceCallOverlay : null}
    </SafeAreaView>
  );
}
