import { GestureResponderEvent } from 'react-native';
import { textFor } from '../../../shared/i18n';
import {
  type AIAssistGestureTarget,
  type AIAssistObjectReference,
  type AIAssistPoint,
} from '../../assist';
import {
  chatMessageToolsLabel,
  chatMessageToolsPressProps,
} from '../chatMessageTools';
import type { MeasureMessageMenuSource } from '../messageMenuGeometry';
import type { ChatMessageItemProps } from './chatMessageItemTypes';
import type { MessagePresentation } from './useChatMessagePresentation';
import type { messageMedia } from './ChatMessageMedia';

export function messageTools(
  { item, chatImageAIEnabled = false, language, thread }: ChatMessageItemProps,
  {
    assistActions,
    assistSurface,
    presentedMessageContent,
    ordinaryConversation,
    assist,
    openMessageActions,
  }: MessagePresentation,
  {
    photoMessage,
    standaloneAttachment,
    sticker,
    hasAttachmentOnlyBody,
    visibleAttachments,
  }: ReturnType<typeof messageMedia>,
) {
  const messageActions = assistActions.filter(action => {
    if (action.direction === 'left') return true;
    if (item.deletedAt || item.localStatus) return false;
    return (
      (action.direction === 'right' &&
        !(photoMessage && standaloneAttachment)) ||
      (!sticker &&
        !hasAttachmentOnlyBody &&
        Boolean(presentedMessageContent.trim()))
    );
  });
  const openTools = (
    event?: GestureResponderEvent,
    target?: AIAssistGestureTarget,
  ) => {
    if (event) {
      assistSurface.current?.openAt(
        { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY },
        target,
      );
    } else {
      assistSurface.current?.activateAt(undefined, target);
    }
  };
  const openAttachmentTools = (
    event?: GestureResponderEvent,
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
    pressPoint?: AIAssistPoint,
  ) => {
    const selected = visibleAttachments.find(
      attachment => attachment.id === attachmentId,
    );
    const image = selected?.kind === 'image' ? selected : undefined;
    const imageObject: AIAssistObjectReference | undefined =
      image &&
      chatImageAIEnabled &&
      ordinaryConversation &&
      !item.deletedAt &&
      !item.localStatus
        ? {
            kind: 'chat-image',
            id: image.id,
            title:
              image.filename || textFor(language, '聊天图片', 'Chat image'),
            metadata: { threadId: thread.id, messageId: item.id },
          }
        : undefined;
    const actions = assistActions
      .filter(
        action =>
          action.direction === 'left' ||
          (action.direction === 'right' &&
            (image
              ? Boolean(imageObject)
              : selected?.kind !== 'location' &&
                !item.deletedAt &&
                !item.localStatus)),
      )
      .map(action =>
        action.direction === 'left'
          ? {
              ...action,
              onSelect: (
                _object: AIAssistObjectReference,
                point?: AIAssistPoint,
              ) => {
                assist.dismiss();
                openMessageActions(point, attachmentId, measureSource);
              },
            }
          : action,
      );
    const target = {
      actions,
      object: imageObject,
      measureInWindow: measureSource,
    };
    if (pressPoint) assistSurface.current?.openAt(pressPoint, target);
    else openTools(event, target);
  };

  const messageToolsLabel = chatMessageToolsLabel(language);
  const captionTools = chatMessageToolsPressProps(language, openTools);

  return {
    messageActions,
    openAttachmentTools,
    messageToolsLabel,
    captionTools,
  };
}
