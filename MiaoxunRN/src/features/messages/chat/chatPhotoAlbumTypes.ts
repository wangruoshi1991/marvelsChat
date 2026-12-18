import type React from 'react';
import type { ChatPhotoExport } from '../../../services/chatPhotoLibrary';
import type { ThemeColors } from '../../../shared/theme';
import type { Language } from '../../../models/language';

export type ChatPhotoAlbumProps = {
  palette: ThemeColors;
  language: Language;
  limit: number;
  originalEnabled?: boolean;
  onClose: () => void;
  // A true result transfers responsibility for releasing the exported photos.
  onSend: (photos: ChatPhotoExport[]) => boolean;
};

export type AlbumPageProps = ChatPhotoAlbumProps & {
  embeddedBack?: React.RefObject<(() => void) | undefined>;
  routeBack?: React.RefObject<(() => void) | undefined>;
  reduceMotion?: boolean;
  callOwnsBack?: boolean;
};
