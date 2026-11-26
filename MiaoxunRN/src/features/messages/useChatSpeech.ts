import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  prepareSpeechRecognition,
  startSpeechRecognition,
  SpeechPermissionPreparation,
  SpeechRecognitionSession,
  SpeechRecognitionUpdate,
} from '../../services/speechToText';
import { triggerHaptic } from '../../shared/haptics';

type SpeechMode = 'tap' | 'hold';
type CapturePhase = SpeechRecognitionUpdate['state'] | 'idle' | 'completed';
export type ChatSpeechCapture = { phase: CapturePhase; transcript: string };
const idleCapture: ChatSpeechCapture = { phase: 'idle', transcript: '' };
type Owner = { threadId: string; token?: string | null };
type ActiveSpeech = Owner & {
  mode: SpeechMode;
  prefix: string;
  permission: SpeechPermissionPreparation | null;
  session: SpeechRecognitionSession | null;
  didListen: boolean;
  finishing: boolean;
};

/** Own both permission and microphone lifetimes; only this exact chat session may update its draft. */
export function useChatSpeech({
  threadId,
  token,
  language,
  onText,
  onError,
}: Owner & {
  language: 'zh' | 'en';
  onText: (text: string, prefix: string, mode: SpeechMode) => void;
  onError: (error: unknown) => void;
}) {
  const [capture, setCapture] = useState(idleCapture);
  const active = useRef<ActiveSpeech | null>(null);
  const mounted = useRef(true);
  const owner = useRef({ threadId, token });
  owner.current = { threadId, token };
  const callbacks = useRef({ onText, onError });
  callbacks.current = { onText, onError };
  const background = useRef(AppState.currentState === 'background');
  const isCurrent = useCallback(
    (session: ActiveSpeech) =>
      mounted.current &&
      !background.current &&
      active.current === session &&
      owner.current.threadId === session.threadId &&
      owner.current.token === session.token,
    [],
  );
  const cancel = useCallback(() => {
    const previous = active.current;
    active.current = null;
    previous?.permission?.cancel();
    previous?.session?.cancel();
    if (mounted.current) setCapture(idleCapture);
  }, []);
  const start = useCallback(
    (mode: SpeechMode, prefix: string) => {
      if (active.current || !mounted.current || background.current) return;
      const current: ActiveSpeech = {
        ...owner.current,
        mode,
        prefix: prefix.trimEnd(),
        permission: null,
        session: null,
        didListen: false,
        finishing: false,
      };
      active.current = current;
      setCapture({ phase: 'preparing', transcript: '' });
      const settle = (transcript = '') => {
        if (active.current !== current) return;
        active.current = null;
        if (mounted.current)
          setCapture(
            transcript ? { phase: 'completed', transcript } : idleCapture,
          );
      };
      try {
        current.permission = prepareSpeechRecognition();
        current.permission.result
          .then(() => {
            if (!isCurrent(current)) return;
            current.permission = null;
            const recognition = startSpeechRecognition(language, update => {
              if (!isCurrent(current) || current.mode !== 'hold') return;
              if (
                !current.finishing &&
                !current.didListen &&
                update.state === 'listening'
              ) {
                current.didListen = true;
                triggerHaptic('activation');
              }
              setCapture({
                phase: current.finishing ? 'finishing' : update.state,
                transcript: update.text.trim(),
              });
            });
            current.session = recognition;
            return recognition.result;
          })
          .then(text => {
            if (!isCurrent(current)) return;
            const transcript = typeof text === 'string' ? text.trim() : '';
            if (transcript) {
              callbacks.current.onText(
                transcript,
                current.prefix,
                current.mode,
              );
            }
            settle(current.mode === 'hold' ? transcript : '');
          })
          .catch(error => {
            if (isCurrent(current)) callbacks.current.onError(error);
          })
          .finally(() => settle());
      } catch (error) {
        if (isCurrent(current)) callbacks.current.onError(error);
        settle();
      }
    },
    [isCurrent, language],
  );
  const finish = useCallback(() => {
    const current = active.current;
    if (!current || current.mode !== 'hold' || current.finishing) return;
    if (!current.session) {
      // A released permission gesture must never open the microphone later.
      cancel();
      return;
    }
    current.finishing = true;
    setCapture(previous => ({ ...previous, phase: 'finishing' }));
    current.session.finish();
  }, [cancel]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancel();
    };
  }, [cancel]);
  useEffect(() => {
    cancel();
  }, [cancel, threadId, token]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      background.current = state === 'background';
      // System permission prompts may make the App inactive; only background
      // is a navigation-away boundary for this permission/microphone session.
      if (background.current) cancel();
    });
    return () => subscription.remove();
  }, [cancel]);
  const isRecognizing =
    capture.phase !== 'idle' && capture.phase !== 'completed';
  return { capture, isRecognizing, start, finish, cancel };
}
