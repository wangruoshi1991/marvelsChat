import React, {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import {
  ChatAttachmentPreviewContext,
  type ChatAttachmentPreviewRequest,
  type ChatImagePreviewSource,
} from './chatAttachmentPreviewContext';

type RegistrationProps = Omit<ChatAttachmentPreviewRequest, 'imagePreview'> & {
  children: (onClose: () => void) => React.ReactNode;
  onRemoved: () => void;
};

/** The route reads the live gallery owned by the originating message or chat. */
export function ChatImagePreviewRegistration(props: RegistrationProps) {
  const open = useContext(ChatAttachmentPreviewContext);
  const mounted = useRef(false);
  const latest = useRef({ open, props });
  latest.current = { open, props };
  const [source] = useState(() => {
    let render = props.children;
    const listeners = new Set<() => void>();
    return {
      getSnapshot: () => render,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      onRemoved() {
        if (mounted.current) latest.current.props.onRemoved();
      },
      update(next: RegistrationProps['children']) {
        if (render === next) return;
        render = next;
        listeners.forEach(listener => listener());
      },
    };
  });
  useLayoutEffect(() => {
    source.update(props.children);
  }, [props.children, source]);
  useLayoutEffect(() => {
    mounted.current = true;
    const { attachment, token, language, palette, reduceMotion } =
      latest.current.props;
    const invalidate = latest.current.open?.({
      attachment,
      token,
      language,
      palette,
      reduceMotion,
      imagePreview: source,
    });
    if (!invalidate) source.onRemoved();
    return () => {
      mounted.current = false;
      invalidate?.();
    };
  }, [source]);
  return null;
}

export function ChatImagePreviewScreen({
  imagePreview,
  ...page
}: {
  imagePreview: ChatImagePreviewSource;
} & Omit<ImagePreviewScreenProps, 'children'>) {
  const render = useSyncExternalStore(
    imagePreview.subscribe,
    imagePreview.getSnapshot,
  );
  return <ImagePreviewScreen {...page}>{render}</ImagePreviewScreen>;
}

type ImagePreviewScreenProps = {
  children: (onClose: () => void) => React.ReactNode;
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
};

export function ImagePreviewScreen({
  children,
  callOwnsBack,
  allowRemoval,
  voiceCallOverlay,
}: ImagePreviewScreenProps) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const closing = useRef(false);
  const close = () => {
    if (callOwnsBack || closing.current || !navigation.isFocused()) return;
    closing.current = true;
    navigation.goBack();
  };
  usePreventRemove(true, ({ data }) => {
    if (closing.current || allowRemoval() || data.action.type === 'RESET') {
      closing.current = true;
      navigation.dispatch(data.action);
    } else {
      close();
    }
  });
  useAndroidEscape(focused && !callOwnsBack, close);
  return (
    <SafeAreaProvider>
      {children(close)}
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}
