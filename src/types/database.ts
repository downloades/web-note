export interface Folder {
  id: string;
  user_id: string;
  name: string;
  color: string;
  sort_order: number;
  created_at: string;
}

export interface Attachment {
  id: string;
  user_id: string;
  note_id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  created_at: string;
}

export interface Note {
  id: string;
  user_id: string;
  folder_id: string | null;
  title: string;
  content: string;
  is_starred: boolean;
  is_draft: boolean;
  is_read: boolean;
  is_deleted?: boolean;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttachmentDeletionLog {
  id: string;
  user_id: string;
  note_id: string;
  file_name: string;
  file_size: number;
  deleted_at: string;
}

export interface NoteWithDetails extends Note {
  folder?: Folder | null;
  attachments?: Attachment[];
  active_share?: NoteShare | null;
  deleted_attachment_logs?: AttachmentDeletionLog[];
  first_read_at?: string | null;
}

export interface AttachmentWithNote extends Attachment {
  note?: {
    id: string;
    title: string;
    folder_id: string | null;
    folder?: Folder | null;
  } | null;
}

export type NoteBoxFilter =
  | 'all'
  | 'unread'
  | 'starred'
  | 'drafts'
  | 'shared'
  | 'trash'
  | string; // folder id

export interface NoteShare {
  id: string;
  note_id: string;
  user_id: string;
  token: string;
  expires_at: string;
  created_at: string;
}

export interface UserPreferences {
  theme: 'light' | 'dark';
  defaultBox: string; // 'all' | 'starred' | folder id
  autoSaveDraft: boolean;
  keepSignedIn: boolean;
}
