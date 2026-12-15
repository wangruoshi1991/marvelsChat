import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { miaoxunScanPayloadPattern } from '../../features/profile/useProfileFlows';
import type { PublicProfileDTO } from '../../models/api';
import type { Language } from '../../models/language';
import { parseGroupJoinQRCode } from '../../services/groupJoinQRCode';
import { appErrorText, textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';

type ExternalLinkOptions = {
  owner: string | null;
  ready: boolean;
  language: Language;
  resolveScanPayload: (payload: string) => Promise<PublicProfileDTO>;
  openResolvedPublicProfile: (profile: PublicProfileDTO) => void;
  openGroupJoin: (code: string) => void;
  showToast: (message: string) => void;
};

export function useExternalLink({
  owner,
  ready,
  language,
  resolveScanPayload,
  openResolvedPublicProfile,
  openGroupJoin,
  showToast,
}: ExternalLinkOptions) {
  const pending = useRef<string | null>(null);
  const generation = useRef(0);
  const isCurrent = useCurrentScope(ready ? owner : null);

  // A signed-out launch may wait for login. An existing owner's link cannot
  // follow a logout or account switch, even if getInitialURL is still pending.
  useLayoutEffect(() => {
    if (!owner) return;
    return () => {
      pending.current = null;
      generation.current += 1;
    };
  }, [owner]);

  const openPending = useEffectEvent(async () => {
    const url = pending.current;
    if (!url || !owner || !ready) return;
    pending.current = null;
    const request = generation.current;
    const current = () => isCurrent() && generation.current === request;
    try {
      const code = parseGroupJoinQRCode(url);
      if (code) {
        openGroupJoin(code);
      } else if (miaoxunScanPayloadPattern.test(url)) {
        const profile = await resolveScanPayload(url);
        if (current()) openResolvedPublicProfile(profile);
      } else {
        showToast(
          textFor(language, '无法识别此妙讯链接', 'Unrecognized Miaoxun link'),
        );
      }
    } catch (error) {
      if (current()) {
        showToast(
          appErrorText(language, error, '无法打开链接', 'Cannot open link'),
        );
      }
    }
  });
  useEffect(() => {
    openPending();
  }, [owner, ready]);

  const reportInitialError = useEffectEvent(() => {
    showToast(textFor(language, '无法读取启动链接', 'Cannot read launch link'));
  });
  useEffect(() => {
    let active = true;
    const initial = generation.current;
    const receive = (url: string) => {
      if (!active || !url.startsWith('miaoxun://')) return;
      generation.current += 1;
      pending.current = url;
      openPending();
    };
    const subscription = Linking.addEventListener('url', ({ url }) =>
      receive(url),
    );
    async function readInitial() {
      try {
        const url = await Linking.getInitialURL();
        if (url && generation.current === initial) receive(url);
      } catch {
        if (active && generation.current === initial) reportInitialError();
      }
    }
    readInitial();
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
}
