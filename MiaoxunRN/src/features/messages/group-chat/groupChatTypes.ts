import {
  type GroupChatDetailsDTO,
  type GroupMuteDuration,
} from '../../../services/api/groupChatApi';
import type { GroupAnnouncementState } from '../../../services/api/groupAnnouncementApi';
import type { ThemeColors } from '../../../shared/theme';
import type { Language } from '../../../models/language';

export type Member = GroupChatDetailsDTO['members'][number];
export type Intent =
  | 'leave'
  | 'disband'
  | 'remove'
  | 'transfer'
  | 'promote'
  | 'demote';
export type Confirmation = {
  kind: 'confirm';
  action: Intent;
  member?: Member;
  revision: number;
  fromMemberList: boolean;
};
export type EditPage = {
  kind: 'edit';
  title: string;
  announcement: string;
  originalTitle: string;
  originalAnnouncement: string;
  revision: number;
};
type MutePage = {
  kind: 'mute';
  id: string;
  revision: number;
  duration?: GroupMuteDuration;
  fromMemberList: boolean;
};

export type Page =
  | EditPage
  | MutePage
  | { kind: 'publish-announcement'; draft: EditPage }
  | { kind: 'announcement' }
  | { kind: 'nickname'; nickname: string; revision: number }
  | { kind: 'invite'; revision: number }
  | { kind: 'members' }
  | { kind: 'member'; id: string; fromMemberList: boolean }
  | { kind: 'join-code' | 'join-requests' }
  | Confirmation;

export type GroupChatProps = {
  token: string;
  groupId: string;
  currentUserId: string;
  groupRevision?: number;
  groupJoinApprovalEnabled?: boolean;
  groupMentionsEnabled?: boolean;
  groupMemberMuteEnabled?: boolean;
  groupAnnouncementReadEnabled?: boolean;
  groupAnnouncementVersion?: number;
  groupAnnouncementSyncVersion?: number;
  palette: ThemeColors;
  language: Language;
  onBack: () => void;
  onNestedBackChange: (close?: () => void) => void;
  onGroupChanged?: (details?: GroupChatDetailsDTO) => void | Promise<void>;
  onGroupAnnouncementChanged?: (state: GroupAnnouncementState) => void;
  onGroupLeft: (revision?: number) => void | Promise<void>;
};
