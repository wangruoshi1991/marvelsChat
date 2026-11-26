import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { textFor } from '../../shared/i18n';
import type { Language } from '../session/sessionTypes';

function activeGroupMute(value?: string | null) {
  return value && Date.parse(value) > Date.now() ? value : undefined;
}

export function useActiveGroupMute(value?: string | null) {
  const [, setClock] = useState(0);
  useEffect(() => {
    if (!value) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      clearTimeout(timer);
      setClock(Date.now());
      schedule();
    };
    const schedule = () => {
      const remaining = Date.parse(value) - Date.now();
      if (remaining > 0)
        timer = setTimeout(wake, Math.min(remaining, 2147483647));
    };
    schedule();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') wake();
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, [value]);
  return activeGroupMute(value);
}

export function groupMuteExpiryText(language: Language, value: string) {
  return new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

export function groupMuteNotice(language: Language, value: string) {
  const expiry = groupMuteExpiryText(language, value);
  return textFor(
    language,
    `你已被禁言，${expiry} 后可发送消息。`,
    `You are muted and can send messages after ${expiry}.`,
  );
}
