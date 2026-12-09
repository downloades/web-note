import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Attachment,
  AttachmentDeletionLog,
  Folder,
  NoteShare,
  NoteWithDetails,
} from '@/types/database';
import type { SidebarCounts } from '@/components/AppShell';
import {
  formatErrorMessage,
  MAX_ATTACHMENTS_PER_NOTE,
  MAX_FILE_SIZE_BYTES,
} from '@/lib/utils';

export interface WorkspaceSnapshot {
  folders: Folder[];
  notes: NoteWithDetails[];
  attachments: Attachment[];
  counts: SidebarCounts;
  storageUsedBytes: number;
}

const DEVICE_ID_STORAGE_KEY = 'web-note-device-id-v1';
const DEVICE_READS_STORAGE_KEY = 'web-note-device-reads-v1';
const DEVICE_READ_AT_STORAGE_KEY = 'web-note-device-read-at-v1';

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length > 0) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return '';
  }
}

function loadLocalDeviceReads(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(DEVICE_READS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveLocalDeviceReads(map: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEVICE_READS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function loadLocalDeviceReadAt(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(DEVICE_READ_AT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function saveLocalDeviceReadAt(map: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEVICE_READ_AT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function isMissingNoteReadsTable(errObj: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!errObj) return false;
  return (
    errObj.code === '42P01' ||
    errObj.code === 'PGRST205' ||
    Boolean(errObj.message?.includes('note_reads'))
  );
}

export async function setDeviceNotesRead(
  supabase: SupabaseClient,
  userId: string,
  items: Array<{ id: string; version: string }>,
  isRead: boolean
): Promise<void> {
  if (items.length === 0) return;
  const deviceId = getOrCreateDeviceId();
  const localMap = loadLocalDeviceReads();
  const localReadAtMap = loadLocalDeviceReadAt();
  const nowIso = new Date().toISOString();

  if (isRead) {
    for (const item of items) {
      localMap[item.id] = item.version;
      if (!localReadAtMap[item.id]) {
        localReadAtMap[item.id] = nowIso;
      }
    }
  } else {
    for (const item of items) {
      delete localMap[item.id];
      delete localReadAtMap[item.id];
    }
  }
  saveLocalDeviceReads(localMap);
  saveLocalDeviceReadAt(localReadAtMap);

  if (!deviceId) return;

  if (isRead) {
    const rows = items.map((item) => ({
      user_id: userId,
      note_id: item.id,
      device_id: deviceId,
      note_version: item.version,
      read_at: localReadAtMap[item.id] || nowIso,
    }));
    const { error } = await supabase
      .from('note_reads')
      .upsert(rows, { onConflict: 'note_id,device_id' });
    if (error && !isMissingNoteReadsTable(error)) {
      throw new Error(`[note_reads] ${formatErrorMessage(error)}`);
    }
  } else {
    const ids = items.map((i) => i.id);
    const { error } = await supabase
      .from('note_reads')
      .delete()
      .eq('user_id', userId)
      .eq('device_id', deviceId)
      .in('note_id', ids);
    if (error && !isMissingNoteReadsTable(error)) {
      throw new Error(`[note_reads] ${formatErrorMessage(error)}`);
    }
  }
}

export async function clearAllDeviceReadsForNote(
  supabase: SupabaseClient,
  noteId: string
): Promise<void> {
  const localMap = loadLocalDeviceReads();
  if (noteId in localMap) {
    delete localMap[noteId];
    saveLocalDeviceReads(localMap);
  }
  const { error } = await supabase
    .from('note_reads')
    .delete()
    .eq('note_id', noteId);
  if (error && !isMissingNoteReadsTable(error)) {
    throw new Error(`[note_reads] ${formatErrorMessage(error)}`);
  }
}

export async function fetchWorkspaceSnapshot(
  supabase: SupabaseClient,
  userId?: string
): Promise<WorkspaceSnapshot> {
  // 브라우저 클라이언트 세션 하이드레이션 보장
  await supabase.auth.getSession();
  const deviceId = getOrCreateDeviceId();

  let foldersQuery = supabase
    .from('folders')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  let notesQuery = supabase
    .from('notes')
    .select('*')
    .order('updated_at', { ascending: false });

  let attachmentsQuery = supabase
    .from('attachments')
    .select('*')
    .order('created_at', { ascending: false });

  if (userId) {
    foldersQuery = foldersQuery.eq('user_id', userId);
    notesQuery = notesQuery.eq('user_id', userId);
    attachmentsQuery = attachmentsQuery.eq('user_id', userId);
  }

  let readsQuery = deviceId
    ? supabase
        .from('note_reads')
        .select('note_id, note_version, read_at')
        .eq('device_id', deviceId)
    : null;
  if (readsQuery && userId) {
    readsQuery = readsQuery.eq('user_id', userId);
  }

  const nowIso = new Date().toISOString();
  let sharesQuery = supabase
    .from('note_shares')
    .select('*')
    .gt('expires_at', nowIso)
    .order('created_at', { ascending: false });
  if (userId) {
    sharesQuery = sharesQuery.eq('user_id', userId);
  }

  let deletionLogsQuery = supabase
    .from('attachment_deletion_logs')
    .select('*')
    .order('deleted_at', { ascending: false });
  if (userId) {
    deletionLogsQuery = deletionLogsQuery.eq('user_id', userId);
  }

  const [
    foldersRes,
    notesRes,
    attachmentsRes,
    readsRes,
    sharesRes,
    deletionLogsRes,
  ] = await Promise.all([
    foldersQuery,
    notesQuery,
    attachmentsQuery,
    readsQuery ?? Promise.resolve({ data: null, error: null }),
    sharesQuery,
    deletionLogsQuery,
  ]);

  if (foldersRes.error) {
    throw new Error(`[folders] ${formatErrorMessage(foldersRes.error)}`);
  }
  if (notesRes.error) {
    throw new Error(`[notes] ${formatErrorMessage(notesRes.error)}`);
  }
  if (attachmentsRes.error) {
    throw new Error(`[attachments] ${formatErrorMessage(attachmentsRes.error)}`);
  }

  const readVersionMap: Record<string, string> = {
    ...loadLocalDeviceReads(),
  };
  const readAtMap: Record<string, string> = {
    ...loadLocalDeviceReadAt(),
  };
  if (readsRes && !readsRes.error && Array.isArray(readsRes.data)) {
    for (const row of readsRes.data as Array<{
      note_id: string;
      note_version: string;
      read_at?: string;
    }>) {
      const prev = readVersionMap[row.note_id];
      if (
        !prev ||
        new Date(row.note_version).getTime() > new Date(prev).getTime()
      ) {
        readVersionMap[row.note_id] = row.note_version;
      }
      if (row.read_at && !readAtMap[row.note_id]) {
        readAtMap[row.note_id] = row.read_at;
      }
    }
    saveLocalDeviceReadAt(readAtMap);
  } else if (readsRes?.error && !isMissingNoteReadsTable(readsRes.error)) {
    throw new Error(`[note_reads] ${formatErrorMessage(readsRes.error)}`);
  }

  const folders = (foldersRes.data || []) as Folder[];
  const rawNotes = (notesRes.data || []) as NoteWithDetails[];
  const attachments = (attachmentsRes.data || []) as Attachment[];

  const folderMap = new Map<string, Folder>();
  for (const f of folders) folderMap.set(f.id, f);

  const attByNote = new Map<string, Attachment[]>();
  let storageUsedBytes = 0;
  for (const att of attachments) {
    const size = Number(att.file_size || 0);
    if (Number.isFinite(size) && size > 0) {
      storageUsedBytes += size;
    }
    const list = attByNote.get(att.note_id) || [];
    list.push(att);
    attByNote.set(att.note_id, list);
  }

  const activeShareByNote = new Map<string, NoteShare>();
  if (sharesRes && !sharesRes.error && Array.isArray(sharesRes.data)) {
    for (const share of sharesRes.data as NoteShare[]) {
      if (!activeShareByNote.has(share.note_id)) {
        activeShareByNote.set(share.note_id, share);
      }
    }
  }

  const deletionLogsByNote = new Map<string, AttachmentDeletionLog[]>();
  if (
    deletionLogsRes &&
    !deletionLogsRes.error &&
    Array.isArray(deletionLogsRes.data)
  ) {
    for (const log of deletionLogsRes.data as AttachmentDeletionLog[]) {
      const list = deletionLogsByNote.get(log.note_id) || [];
      list.push(log);
      deletionLogsByNote.set(log.note_id, list);
    }
  }

  const folderUnreadCounts: Record<string, number> = {};
  const folderTotalCounts: Record<string, number> = {};
  let unreadCount = 0;
  let starredCount = 0;
  let draftsCount = 0;
  let sharedCount = 0;
  let trashCount = 0;

  const notes: NoteWithDetails[] = rawNotes.map((n) => {
    const folder = n.folder_id ? folderMap.get(n.folder_id) || null : null;
    const noteAtts = attByNote.get(n.id) || [];
    const activeShare = !n.is_deleted
      ? activeShareByNote.get(n.id) || null
      : null;

    const noteVersionMs = new Date(n.updated_at || n.created_at).getTime();
    const readVersionStr = readVersionMap[n.id];
    const isReadOnDevice = Boolean(
      readVersionStr && new Date(readVersionStr).getTime() >= noteVersionMs
    );

    if (n.is_deleted) {
      trashCount += 1;
    } else {
      if (activeShare) sharedCount += 1;
      if (n.is_draft) {
        draftsCount += 1;
      } else {
        if (!isReadOnDevice) {
          unreadCount += 1;
          if (n.folder_id) {
            folderUnreadCounts[n.folder_id] =
              (folderUnreadCounts[n.folder_id] || 0) + 1;
          }
        }
        if (n.is_starred) starredCount += 1;
        if (n.folder_id) {
          folderTotalCounts[n.folder_id] =
            (folderTotalCounts[n.folder_id] || 0) + 1;
        }
      }
    }

    return {
      ...n,
      is_read: isReadOnDevice,
      folder,
      attachments: noteAtts,
      active_share: activeShare,
      deleted_attachment_logs: n.is_deleted
        ? []
        : deletionLogsByNote.get(n.id) || [],
      first_read_at: isReadOnDevice ? readAtMap[n.id] || null : null,
    };
  });

  // 중요(별표) 쪽지를 상단에 고정하고, 각 그룹 내에서는 최신순(오래된 쪽지는 아래쪽)으로 정렬
  notes.sort((a, b) => {
    if (a.is_starred !== b.is_starred) {
      return a.is_starred ? -1 : 1;
    }
    const timeA = new Date(a.updated_at || a.created_at).getTime();
    const timeB = new Date(b.updated_at || b.created_at).getTime();
    return timeB - timeA;
  });

  const deletedNoteIds = new Set<string>();
  for (const n of rawNotes) {
    if (n.is_deleted) deletedNoteIds.add(n.id);
  }
  const activeAttachments = attachments.filter(
    (att) => !deletedNoteIds.has(att.note_id)
  );

  return {
    folders,
    notes,
    attachments: activeAttachments,
    counts: {
      all: unreadCount,
      unread: unreadCount,
      starred: starredCount,
      drafts: draftsCount,
      shared: sharedCount,
      trash: trashCount,
      attachments: activeAttachments.length,
      folders: folderUnreadCounts,
      folderTotals: folderTotalCounts,
    },
    storageUsedBytes,
  };
}

export function validateAttachmentBatch(
  existingCount: number,
  newFiles: File[]
): string | null {
  if (existingCount + newFiles.length > MAX_ATTACHMENTS_PER_NOTE) {
    return `첨부파일은 한 쪽지당 최대 ${MAX_ATTACHMENTS_PER_NOTE}개까지 첨부할 수 있습니다.`;
  }
  for (const file of newFiles) {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `'${file.name}' 파일이 50MB를 초과합니다. (파일 1개당 최대 50MB)`;
    }
  }
  return null;
}

function buildSafeStoragePath(
  userId: string,
  noteId: string,
  originalName: string
): string {
  const dotIdx = originalName.lastIndexOf('.');
  const rawExt = dotIdx > 0 ? originalName.slice(dotIdx) : '';
  const safeExt = rawExt.replace(/[^a-zA-Z0-9.]/g, '').slice(0, 16);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${userId}/${noteId}/${Date.now()}_${rand}${safeExt}`;
}

export async function uploadSingleAttachmentWithProgress(
  supabase: SupabaseClient,
  userId: string,
  noteId: string,
  file: File,
  onProgress: (loadedBytes: number, totalBytes: number) => void,
  signal?: AbortSignal
): Promise<Attachment> {
  const uniquePath = buildSafeStoragePath(userId, noteId, file.name);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (supabaseUrl && anonKey && session?.access_token) {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const encodedPath = uniquePath
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      xhr.open(
        'POST',
        `${supabaseUrl}/storage/v1/object/attachments/${encodedPath}`
      );
      xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
      xhr.setRequestHeader('apikey', anonKey);
      xhr.setRequestHeader(
        'Content-Type',
        file.type || 'application/octet-stream'
      );
      xhr.setRequestHeader('cache-control', '3600');
      xhr.setRequestHeader('x-upsert', 'false');

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          onProgress(e.loaded, e.total);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(file.size, file.size);
          resolve();
        } else {
          reject(
            new Error(`[storage] 업로드 실패 (${xhr.status}): ${xhr.responseText}`)
          );
        }
      };

      xhr.onerror = () => {
        reject(new Error('[storage] 네트워크 오류로 업로드에 실패했습니다.'));
      };

      xhr.onabort = () => {
        reject(new Error('업로드가 취소되었습니다.'));
      };

      if (signal) {
        if (signal.aborted) {
          xhr.abort();
          return;
        }
        signal.addEventListener('abort', () => xhr.abort(), { once: true });
      }

      xhr.send(file);
    });
  } else {
    const { error: uploadErr } = await supabase.storage
      .from('attachments')
      .upload(uniquePath, file, {
        cacheControl: '3600',
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(`[storage] ${formatErrorMessage(uploadErr)}`);
    }
    onProgress(file.size, file.size);
  }

  const { data: row, error: insertErr } = await supabase
    .from('attachments')
    .insert({
      user_id: userId,
      note_id: noteId,
      file_name: file.name,
      file_path: uniquePath,
      file_size: file.size,
      mime_type: file.type || 'application/octet-stream',
    })
    .select('*')
    .single();

  if (insertErr) {
    await supabase.storage.from('attachments').remove([uniquePath]);
    throw new Error(`[attachments] ${formatErrorMessage(insertErr)}`);
  }

  return row as Attachment;
}

export async function uploadNoteAttachments(
  supabase: SupabaseClient,
  userId: string,
  noteId: string,
  files: File[]
): Promise<Attachment[]> {
  const inserted: Attachment[] = [];

  for (const file of files) {
    const uniquePath = buildSafeStoragePath(userId, noteId, file.name);

    const { error: uploadErr } = await supabase.storage
      .from('attachments')
      .upload(uniquePath, file, {
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`[storage] ${formatErrorMessage(uploadErr)}`);
    }

    const { data: row, error: insertErr } = await supabase
      .from('attachments')
      .insert({
        user_id: userId,
        note_id: noteId,
        file_name: file.name,
        file_path: uniquePath,
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream',
      })
      .select('*')
      .single();

    if (insertErr) {
      await supabase.storage.from('attachments').remove([uniquePath]);
      throw new Error(`[attachments] ${formatErrorMessage(insertErr)}`);
    }

    inserted.push(row as Attachment);
  }

  return inserted;
}

export async function deleteAttachmentRecord(
  supabase: SupabaseClient,
  attachment: Attachment,
  options?: { recordLog?: boolean }
): Promise<void> {
  if (attachment.file_path) {
    const { error: storageErr } = await supabase.storage
      .from('attachments')
      .remove([attachment.file_path]);
    if (storageErr) {
      throw new Error(`[storage] ${formatErrorMessage(storageErr)}`);
    }
  }
  const { error } = await supabase
    .from('attachments')
    .delete()
    .eq('id', attachment.id);
  if (error) {
    throw new Error(`[attachments] ${formatErrorMessage(error)}`);
  }

  if (options?.recordLog) {
    // 첨부 파일함에서 삭제된 이력을 쪽지 상세에서 확인할 수 있도록 기록 (테이블 미생성 시 무시)
    await supabase.from('attachment_deletion_logs').insert({
      user_id: attachment.user_id,
      note_id: attachment.note_id,
      file_name: attachment.file_name,
      file_size: attachment.file_size,
      deleted_at: new Date().toISOString(),
    });
  }
}

export async function getSignedAttachmentUrl(
  supabase: SupabaseClient,
  filePath: string,
  downloadName?: string
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from('attachments')
    .createSignedUrl(
      filePath,
      3600,
      downloadName ? { download: downloadName } : undefined
    );
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function downloadSignedAttachment(
  supabase: SupabaseClient,
  filePath: string,
  fileName: string
): Promise<boolean> {
  const signedUrl = await getSignedAttachmentUrl(supabase, filePath);
  if (!signedUrl) return false;

  try {
    const res = await fetch(signedUrl);
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    return true;
  } catch {
    // 폴백: 직접 링크 이동
    const fallbackUrl = await getSignedAttachmentUrl(
      supabase,
      filePath,
      fileName
    );
    if (!fallbackUrl) return false;
    const a = document.createElement('a');
    a.href = fallbackUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }
}
