import { User } from '@/features/auth';

export interface Access {
  id: string;
  max_ancestors_role: Role;
  role: Role;
  max_role: Role;
  team: string;
  /** Name of the group or workspace a team access is granted to. */
  team_label?: string | null;
  /** Unset when the access is granted to a team. */
  user?: User | null;
  document: {
    id: string;
    path: string;
    depth: number;
  };
  abilities: {
    destroy: boolean;
    partial_update: boolean;
    retrieve: boolean;
    set_role_to: Role[];
    update: boolean;
  };
}

export enum Role {
  READER = 'reader',
  EDITOR = 'editor',
  ADMIN = 'administrator',
  OWNER = 'owner',
}

export const RoleImportance = {
  [Role.READER]: 1,
  [Role.EDITOR]: 2,
  [Role.ADMIN]: 3,
  [Role.OWNER]: 4,
};

export enum LinkReach {
  RESTRICTED = 'restricted',
  AUTHENTICATED = 'authenticated',
  PUBLIC = 'public',
}

export enum LinkRole {
  READER = 'reader',
  EDITOR = 'editor',
}

export type Base64 = string;

export interface Doc {
  id: string;
  title?: string;
  children?: Doc[];
  childrenCount?: number;
  created_at: string;
  creator: string;
  deleted_at: string | null;
  depth: number;
  path: string;
  is_favorite: boolean;
  link_reach: LinkReach;
  link_role?: LinkRole;
  nb_accesses_direct: number;
  nb_accesses_ancestors: number;
  computed_link_reach: LinkReach;
  computed_link_role?: LinkRole;
  ancestors_link_reach: LinkReach;
  ancestors_link_role?: LinkRole;
  numchild: number;
  updated_at: string;
  user_role: Role;
  /** A page, or a space: the root of a tree of pages. */
  kind?: 'page' | 'space';
  /** For a space, the workspace that owns it. */
  home_workspace?: { id: string; name: string; slug: string } | null;
  abilities: {
    accesses_manage: boolean;
    accesses_view: boolean;
    ai_proxy: boolean;
    ai_transform: boolean;
    ai_translate: boolean;
    attachment_upload: boolean;
    children_create: boolean;
    children_list: boolean;
    collaboration_auth: boolean;
    // Collaborators: false when the live document is not handed over (see
    // doc-editor/components/BlockVisibility)
    content_live?: boolean;
    comment: boolean;
    content_patch: boolean;
    content_retrieve: boolean;
    destroy: boolean;
    duplicate: boolean;
    favorite: boolean;
    formatted_content: boolean;
    visible_content?: boolean;
    invite_owner: boolean;
    leave: boolean;
    link_configuration: boolean;
    link_select_options: LinkSelectOption;
    media_auth: boolean;
    move: boolean;
    partial_update: boolean;
    restore: boolean;
    retrieve: boolean;
    search: boolean;
    update: boolean;
    versions_list: boolean;
  };
}

export interface LinkSelectOption {
  public?: LinkRole[];
  authenticated?: LinkRole[];
  restricted?: LinkRole[];
}

export enum DocDefaultFilter {
  ALL_DOCS = 'all_docs',
  MY_DOCS = 'my_docs',
  SHARED_WITH_ME = 'shared_with_me',
  STARRED = 'starred',
  TRASHBIN = 'trashbin',
  // Collaborators: the full screens of the dashboard's cards
  NOTIFICATIONS = 'notifications',
  LABELS = 'labels',
  // The people one may see: "My Collaborators"
  PEOPLE = 'collaborators',
}

/**
 * Collaborators: the list asked for by the address (?target=…), if any;
 * "people", the former address of My Collaborators, still opens it.
 */
export const readTarget = (param: string | null): DocDefaultFilter | null =>
  param === 'people'
    ? DocDefaultFilter.PEOPLE
    : (param as DocDefaultFilter | null);

export type DocsOrdering =
  | 'title'
  | 'created_at'
  | '-created_at'
  | 'updated_at'
  | '-updated_at'
  | '-title'
  | undefined;

export interface AccessRequest {
  id: string;
  document: string;
  user: User;
  role: Role;
  created_at: string;
  abilities: {
    destroy: boolean;
    update: boolean;
    partial_update: boolean;
    retrieve: boolean;
    accept: boolean;
    set_role_to: Role[];
  };
}
