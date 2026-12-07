import { useLayoutEffect, useRef } from 'react';
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

let nextOwner = 0;
const owners: string[] = [];

export function useAndroidEscape(active: boolean, onEscape: () => void) {
  const latest = useRef(onEscape);
  useLayoutEffect(() => {
    latest.current = onEscape;
  }, [onEscape]);
  useLayoutEffect(() => {
    if (Platform.OS !== 'android' || !active) return;
    const keys = NativeModules.MiaoxunOverlayKeys as {
      setEscapeOwner: (value: string | null) => void;
    };
    const owner = String(++nextOwner);
    const escape = DeviceEventEmitter.addListener(
      'miaoxunOverlayEscape',
      (currentOwner: string) => {
        if (currentOwner === owner && owners.at(-1) === owner) latest.current();
      },
    );
    owners.push(owner);
    keys.setEscapeOwner(owner);
    return () => {
      const wasTop = owners.at(-1) === owner;
      owners.splice(owners.indexOf(owner), 1);
      escape.remove();
      if (wasTop) keys.setEscapeOwner(owners.at(-1) ?? null);
    };
  }, [active]);
}
