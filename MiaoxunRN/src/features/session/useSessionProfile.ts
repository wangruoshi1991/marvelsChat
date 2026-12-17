import { useCallback, useRef, useState } from 'react';
import { ProfileDTO, ProfileVisibilityDTO } from '../../models/api';
import { apiClient } from '../../services/apiClient';
import type { Appearance } from '../../shared/theme';
import { defaultProfileVisibility, emptyProfile } from './sessionDefaults';
import type { Language } from '../../models/language';
import { useProfileActions } from './useProfileActions';
import { useSessionSetter } from './useSessionSetter';
import { defaultUIPreferences } from '../ui';
import type { UIPreferences } from '../../models/uiPreferences';
import type { SessionScope } from './useSessionScope';

export function useSessionProfile(scope: SessionScope) {
  const {
    token,
    language,
    appearance,
    setLanguage,
    setAppearance,
    tokenRef,
    setSessionUser,
    setSessionError,
  } = scope;

  const [profile, setProfile] = useState<ProfileDTO>(emptyProfile);

  const [profileVisibility, setProfileVisibility] =
    useState<ProfileVisibilityDTO>(defaultProfileVisibility);

  const [uiPreferences, setUIPreferences] =
    useState<UIPreferences>(defaultUIPreferences);
  const uiPreferencesRef = useRef<UIPreferences>(uiPreferences);

  const profileRevisionRef = useRef(0);
  const profileVisibilityRevisionRef = useRef(0);

  const setSessionProfile = useSessionSetter(token, tokenRef, setProfile);

  const setSessionProfileVisibility = useSessionSetter(
    token,
    tokenRef,
    setProfileVisibility,
  );

  const applyProfileUIPreferences = useCallback((savedProfile: ProfileDTO) => {
    const incoming =
      savedProfile.stationConfig.uiPreferences || defaultUIPreferences();
    // Profile and appearance responses contain snapshots too. A delayed one
    // must not replace a newer server-confirmed UI preference revision.
    if (incoming.revision < uiPreferencesRef.current.revision) {
      return {
        ...savedProfile,
        stationConfig: {
          ...savedProfile.stationConfig,
          uiPreferences: uiPreferencesRef.current,
        },
      };
    }
    uiPreferencesRef.current = incoming;
    setUIPreferences(incoming);
    return savedProfile;
  }, []);

  const applySavedProfile = useCallback(
    (savedProfile: ProfileDTO) => {
      if (!token || tokenRef.current !== token) return;
      profileRevisionRef.current += 1;
      setSessionProfile(applyProfileUIPreferences(savedProfile));
      setSessionUser(current =>
        current ? { ...current, displayName: savedProfile.nickname } : current,
      );
    },
    [
      applyProfileUIPreferences,
      setSessionProfile,
      setSessionUser,
      token,
      tokenRef,
    ],
  );

  const syncStationConfig = useCallback(
    async (nextLanguage: Language, nextAppearance: Appearance) => {
      if (!token) {
        return;
      }
      try {
        const updatedProfile = await apiClient.updateStationConfig(token, {
          language: nextLanguage,
          appearance: nextAppearance,
        });
        if (tokenRef.current !== token) return;
        profileRevisionRef.current += 1;
        const updated = applyProfileUIPreferences(updatedProfile);
        setSessionProfile(current => ({
          ...current,
          stationConfig: updated.stationConfig,
        }));
      } catch (error) {
        setSessionError(
          error instanceof Error ? error.message : '设置同步失败。',
        );
      }
    },
    [
      applyProfileUIPreferences,
      setSessionError,
      setSessionProfile,
      token,
      tokenRef,
    ],
  );

  const setLanguageAndSync = useCallback(
    (nextLanguage: Language) => {
      setLanguage(nextLanguage);
      syncStationConfig(nextLanguage, appearance).catch(() => undefined);
    },
    [appearance, setLanguage, syncStationConfig],
  );

  const setAppearanceAndSync = useCallback(
    (nextAppearance: Appearance) => {
      setAppearance(nextAppearance);
      syncStationConfig(language, nextAppearance).catch(() => undefined);
    },
    [language, setAppearance, syncStationConfig],
  );

  const applyProfileVisibility = useCallback(
    (value: ProfileVisibilityDTO) => {
      profileVisibilityRevisionRef.current += 1;
      setSessionProfileVisibility(value);
    },
    [setSessionProfileVisibility],
  );
  const { updatePresence, updateProfileVisibility, updateProfile } =
    useProfileActions({
      token,
      applySavedProfile,
      setProfileVisibility: applyProfileVisibility,
      setUser: setSessionUser,
    });

  const applyConfirmedUIPreferences = useCallback(
    (saved: UIPreferences) => {
      // An older bootstrap in flight must not undo a successful mutation.
      // Conversely, a newer bootstrap can beat this mutation's HTTP receipt.
      if (saved.revision < uiPreferencesRef.current.revision) return;
      profileRevisionRef.current += 1;
      uiPreferencesRef.current = saved;
      setUIPreferences(saved);
      setSessionProfile(current => ({
        ...current,
        stationConfig: {
          ...current.stationConfig,
          uiPreferences: saved,
        },
      }));
    },
    [setSessionProfile],
  );

  const previewUIPreferences = useCallback(
    (instruction: string, surface?: 'messages' | 'miao' | 'secondFloor') =>
      apiClient.previewUIPreferences(token, instruction, surface),
    [token],
  );
  const confirmUIPreferences = useCallback(
    async (previewId: string, baseRevision: number) => {
      const result = await apiClient.confirmUIPreferences(
        token,
        previewId,
        baseRevision,
      );
      if (tokenRef.current !== token)
        throw new Error('登录状态已变更，请重新操作');
      applyConfirmedUIPreferences(result.preferences);
      return result;
    },
    [applyConfirmedUIPreferences, token, tokenRef],
  );
  const resetUIPreferences = useCallback(
    async (baseRevision: number) => {
      const result = await apiClient.resetUIPreferences(token, baseRevision);
      if (tokenRef.current !== token)
        throw new Error('登录状态已变更，请重新操作');
      applyConfirmedUIPreferences(result.preferences);
      return result;
    },
    [applyConfirmedUIPreferences, token, tokenRef],
  );
  const undoUIPreferences = useCallback(
    async (baseRevision: number) => {
      const result = await apiClient.undoUIPreferences(token, baseRevision);
      if (tokenRef.current !== token)
        throw new Error('登录状态已变更，请重新操作');
      applyConfirmedUIPreferences(result.preferences);
      return result;
    },
    [applyConfirmedUIPreferences, token, tokenRef],
  );

  return {
    profile,
    setProfile,
    profileVisibility,
    setProfileVisibility,
    uiPreferences,
    setUIPreferences,
    uiPreferencesRef,
    profileRevisionRef,
    profileVisibilityRevisionRef,
    applyProfileUIPreferences,
    setLanguageAndSync,
    setAppearanceAndSync,
    updatePresence,
    updateProfileVisibility,
    updateProfile,
    previewUIPreferences,
    confirmUIPreferences,
    resetUIPreferences,
    undoUIPreferences,
  };
}

export type SessionProfile = ReturnType<typeof useSessionProfile>;
