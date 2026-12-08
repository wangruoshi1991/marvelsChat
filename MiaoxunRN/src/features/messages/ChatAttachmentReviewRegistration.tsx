import { createContext, useContext } from 'react';
import type { ChatAttachmentReviewProps } from './ChatAttachmentReview';
import {
  type ChatMediaPageSource,
  useChatMediaPageRegistration,
} from './useChatMediaPageRegistration';

export type ChatAttachmentReviewSource =
  ChatMediaPageSource<ChatAttachmentReviewProps>;

export const ChatAttachmentReviewContext = createContext<
  ((source: ChatAttachmentReviewSource) => void | (() => void)) | undefined
>(undefined);

/** The source chat keeps the draft and native file ownership after opening the review. */
export function ChatAttachmentReviewRegistration({
  active = true,
  ...props
}: ChatAttachmentReviewProps & { active?: boolean }) {
  useChatMediaPageRegistration(
    props,
    active,
    useContext(ChatAttachmentReviewContext),
  );
  return null;
}
