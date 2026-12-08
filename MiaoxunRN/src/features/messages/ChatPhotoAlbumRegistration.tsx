import { createContext, useContext } from 'react';
import type { ChatPhotoAlbumProps } from './ChatPhotoAlbum';
import {
  type ChatMediaPageSource,
  useChatMediaPageRegistration,
} from './useChatMediaPageRegistration';

export type ChatPhotoAlbumSource = ChatMediaPageSource<ChatPhotoAlbumProps>;

export const ChatPhotoAlbumContext = createContext<
  ((source: ChatPhotoAlbumSource) => void | (() => void)) | undefined
>(undefined);

export function ChatPhotoAlbumRegistration({
  active,
  ...props
}: ChatPhotoAlbumProps & { active: boolean }) {
  useChatMediaPageRegistration(
    props,
    active,
    useContext(ChatPhotoAlbumContext),
  );
  return null;
}
