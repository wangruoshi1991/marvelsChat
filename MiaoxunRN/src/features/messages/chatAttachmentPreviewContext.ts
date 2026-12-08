import { createContext } from 'react';
import type { ChatAttachmentDTO } from '../../models/api';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';

export type ChatImagePreviewSource = {
  getSnapshot: () => (onClose: () => void) => React.ReactNode;
  subscribe: (listener: () => void) => () => void;
  onRemoved: () => void;
};

export type ChatAttachmentPreviewRequest = {
  attachment: ChatAttachmentDTO;
  token: string;
  palette: ThemeColors;
  language: Language;
  reduceMotion: boolean;
  imagePreview?: ChatImagePreviewSource;
};

export type ChatAttachmentPreviewProps = ChatAttachmentPreviewRequest & {
  callOwnsBack: boolean;
  allowRemoval: () => boolean;
  voiceCallOverlay?: React.ReactNode;
};

export const ChatAttachmentPreviewContext = createContext<
  ((request: ChatAttachmentPreviewRequest) => void | (() => void)) | undefined
>(undefined);
