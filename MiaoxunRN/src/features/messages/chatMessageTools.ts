import type { GestureResponderEvent, PressableProps } from 'react-native';
import { textFor } from '../../shared/i18n';
import {
  aiAssistLongPressDelayMs,
  aiAssistMenuActionName,
} from '../assist/AIAssistGestureSurface';
import type { Language } from '../session/sessionTypes';

export const chatMessageToolsLabel = (language: Language) =>
  textFor(language, '妙讯工具', 'Miaoxun tools');

export function chatMessageToolsPressProps(
  language: Language,
  openTools: (event?: GestureResponderEvent) => void,
): Pick<
  PressableProps,
  | 'accessibilityActions'
  | 'onAccessibilityAction'
  | 'onLongPress'
  | 'delayLongPress'
> {
  return {
    accessibilityActions: [
      { name: aiAssistMenuActionName, label: chatMessageToolsLabel(language) },
    ],
    onAccessibilityAction: event => {
      if (event.nativeEvent.actionName === aiAssistMenuActionName) openTools();
    },
    delayLongPress: aiAssistLongPressDelayMs,
    onLongPress: openTools,
  };
}
