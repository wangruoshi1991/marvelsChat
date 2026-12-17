import type { StationVisibility } from '../../models/api';

export type StationTab = 'posts' | 'agents';
export type StationPage =
  | 'home'
  | 'creations'
  | 'builder'
  | 'timeline'
  | StationTab;

export type StationCreateKind = 'diary' | 'album' | 'outfit';

export type StationContentListKind = 'diary' | 'album';

export type StationManageTarget =
  | { kind: 'diary'; id: string }
  | { kind: 'album'; id: string };

export type StationContentEntry =
  | { type: 'list'; kind: StationContentListKind }
  | { type: 'create'; kind: StationContentListKind }
  | { type: 'detail'; target: StationManageTarget };

export type StationOutfitPayload = {
  title: string;
  note: string;
  visibility: StationVisibility;
};
