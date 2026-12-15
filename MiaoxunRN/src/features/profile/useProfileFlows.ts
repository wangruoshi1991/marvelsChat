import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { confirm } from '../../shared/dialog';
import { PublicProfileDTO, UserDTO } from '../../models/api';
import { scanQRCode } from '../../services/qrScanner';
import { parseGroupJoinQRCode } from '../../services/groupJoinQRCode';
import { appErrorText, textFor } from '../../shared/i18n';
import { Language } from '../session/useMiaoxunSession';

export const miaoxunScanPayloadPattern =
  /^(miaoxun:\/\/ai\/[A-Za-z0-9]{12}(?:[?&][^#\s]+)?|[A-Za-z0-9]{12})$/;

export type PersonalQRCodeRequest = {
  aiId: string;
  payload: string;
  restoreFocus?: () => void;
};

type ProfileFlowsOptions = {
  sessionOwner: string;
  profileVisible: boolean;
  language: Language;
  user: UserDTO | null;
  loadPublicProfileByAiId: (aiId: string) => Promise<PublicProfileDTO>;
  resolveScanPayload: (payload: string) => Promise<PublicProfileDTO>;
  openGroupJoinCode: (code: string) => void;
  showToast: (message: string) => void;
  openModal: (route: 'public-profile') => void;
  openPersonalQRCode: (request: PersonalQRCodeRequest) => void;
  closePublicProfileModal: () => void;
};

export function useProfileFlows({
  sessionOwner,
  profileVisible,
  language,
  user,
  loadPublicProfileByAiId,
  resolveScanPayload,
  openGroupJoinCode,
  showToast,
  openModal,
  openPersonalQRCode,
  closePublicProfileModal,
}: ProfileFlowsOptions) {
  const [publicProfile, setPublicProfile] = useState<PublicProfileDTO | null>(
    null,
  );
  const [loadingProfile, setLoadingProfile] = useState(false);
  const isScanningRef = useRef(false);
  const generation = useRef(0);
  const resetProfile = useCallback(() => {
    generation.current += 1;
    setPublicProfile(null);
    setLoadingProfile(false);
  }, []);
  useLayoutEffect(() => {
    resetProfile();
    closePublicProfileModal();
    return () => {
      generation.current += 1;
    };
  }, [sessionOwner, resetProfile, closePublicProfileModal]);
  const wasVisible = useRef(profileVisible);
  useLayoutEffect(() => {
    if (wasVisible.current && !profileVisible) resetProfile();
    wasVisible.current = profileVisible;
  }, [profileVisible, resetProfile]);

  const closeProfile = () => {
    resetProfile();
    closePublicProfileModal();
  };
  const displayedGeneration = generation.current;
  const isCurrentProfile = () =>
    publicProfile !== null && generation.current === displayedGeneration;
  const updateRelation = (patch: Partial<PublicProfileDTO['relation']>) => {
    if (!isCurrentProfile()) return;
    setPublicProfile(current =>
      current && current.user.id === publicProfile?.user.id
        ? { ...current, relation: { ...current.relation, ...patch } }
        : current,
    );
  };

  const openQRCode = useCallback(
    (restoreFocus?: () => void) => {
      const aiId = user?.aiId || '';
      if (!aiId) {
        showToast(
          textFor(
            language,
            '登录后可查看 AI ID 动态码',
            'Log in to view the AI ID code',
          ),
        );
        return;
      }
      openPersonalQRCode({
        aiId,
        payload: `miaoxun://ai/${aiId}?e=${
          Math.floor(Date.now() / 1000) + 120
        }`,
        restoreFocus,
      });
    },
    [language, openPersonalQRCode, showToast, user?.aiId],
  );

  const openPublicProfileByAiId = useCallback(
    async (aiId: string) => {
      const request = ++generation.current;
      setPublicProfile(null);
      setLoadingProfile(true);
      openModal('public-profile');
      try {
        const profile = await loadPublicProfileByAiId(aiId);
        if (generation.current !== request) return;
        setPublicProfile(profile);
      } catch (error) {
        if (generation.current !== request) return;
        closePublicProfileModal();
        showToast(
          appErrorText(
            language,
            error,
            '无法打开用户主页',
            'Cannot open profile',
          ),
        );
      } finally {
        if (generation.current === request) setLoadingProfile(false);
      }
    },
    [
      language,
      loadPublicProfileByAiId,
      openModal,
      closePublicProfileModal,
      showToast,
    ],
  );

  const openResolvedPublicProfile = useCallback(
    (profile: PublicProfileDTO) => {
      generation.current += 1;
      setPublicProfile(profile);
      setLoadingProfile(false);
      openModal('public-profile');
    },
    [openModal],
  );

  const startQRCodeScan = useCallback(async () => {
    if (isScanningRef.current) {
      return;
    }
    isScanningRef.current = true;
    const request = ++generation.current;
    try {
      const value = await scanQRCode();
      if (generation.current !== request) return;
      const groupJoinCode = parseGroupJoinQRCode(value);
      if (groupJoinCode) {
        openGroupJoinCode(groupJoinCode);
        return;
      }
      if (!miaoxunScanPayloadPattern.test(value.trim())) {
        showToast(
          textFor(
            language,
            '无法识别此妙讯二维码',
            'Unrecognized Miaoxun QR code',
          ),
        );
        return;
      }
      setPublicProfile(null);
      setLoadingProfile(true);
      openModal('public-profile');
      const profile = await resolveScanPayload(value);
      if (generation.current === request) setPublicProfile(profile);
    } catch (error) {
      if (generation.current !== request) return;
      closePublicProfileModal();
      const code =
        error && typeof error === 'object' && 'code' in error
          ? error.code
          : undefined;
      if (code === 'scanner_cancelled') return;
      if (code === 'camera_denied') {
        confirm({
          title: textFor(language, '需要相机权限', 'Camera access needed'),
          message: textFor(
            language,
            '可在系统设置中允许妙讯使用相机，然后重新扫码。',
            'Allow camera access in Settings, then scan again.',
          ),
          cancel: {
            text: textFor(language, '取消', 'Cancel'),
          },
          accept: {
            text: textFor(language, '打开设置', 'Open Settings'),
            onPress: () => {
              if (generation.current !== request) return;
              Linking.openSettings().catch(() => {
                if (generation.current === request) {
                  showToast(
                    textFor(
                      language,
                      '无法打开系统设置',
                      'Cannot open Settings',
                    ),
                  );
                }
              });
            },
          },
        });
        return;
      }
      showToast(appErrorText(language, error, '扫码失败', 'Scan failed'));
    } finally {
      isScanningRef.current = false;
      if (generation.current === request) setLoadingProfile(false);
    }
  }, [
    closePublicProfileModal,
    language,
    openModal,
    resolveScanPayload,
    openGroupJoinCode,
    showToast,
  ]);

  return {
    publicProfile,
    loadingProfile,
    isScanning: () => isScanningRef.current,
    updateRelation,
    isCurrentProfile,
    closeProfile,
    openQRCode,
    openPublicProfileByAiId,
    openResolvedPublicProfile,
    startQRCodeScan,
  };
}
