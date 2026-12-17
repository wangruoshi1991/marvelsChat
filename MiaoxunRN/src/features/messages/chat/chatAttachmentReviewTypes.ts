import type React from 'react';
import type { ChatLocation } from '../../../models/api';
import type { ThemeColors } from '../../../shared/theme';
import type { Language } from '../../../models/language';
import type { ChatAttachmentDraft } from '../useChatAttachments';

export type ChatAttachmentReviewProps = {
  items: ChatAttachmentDraft[];
  locationToken?: string;
  onLocationChange?: (
    key: string,
    location: ChatLocation,
    expected?: ChatLocation,
  ) => void;
  draft: string;
  replyName?: string;
  palette: ThemeColors;
  language: Language;
  busy: boolean;
  sendBlockReason: string;
  sendError?: string;
  photoSelection?: boolean;
  photoCaption?: string;
  onChangePhotoCaption?: (text: string) => void;
  photoReplySelected?: boolean;
  onTogglePhotoReply?: () => void;
  choosing?: boolean;
  chooseMoreLabel?: string;
  onChooseMore?: () => void;
  onRetakePhoto?: (key: string) => void;
  onClose: () => boolean | void;
  onRemove: (key: string) => void;
  onSend: () => void;
  children?: React.ReactNode;
  onOverlayBack?: () => void;
};
