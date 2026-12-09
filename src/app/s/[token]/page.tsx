import React, { Suspense } from 'react';
import { connection } from 'next/server';
import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  SharedNoteView,
  type SharedAttachmentItem,
} from '@/components/SharedNoteView';

function ExpiredShareView() {
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg p-7 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-500 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            공유 링크가 만료되었거나 유효하지 않습니다
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            링크가 만료되었거나, 작성자에 의해 공유가 중지되었습니다.
          </p>
        </div>
        <Link
          href="/login"
          className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-[#148F77] hover:bg-[#0D9488] text-white text-sm font-semibold transition"
        >
          Web Note로 이동
        </Link>
      </div>
    </main>
  );
}

async function fetchSharedNotePayload(token: string) {
  let supabaseAdmin;
  try {
    supabaseAdmin = createAdminClient();
  } catch {
    return null;
  }

  const nowMs = Date.now();
  const { data: share, error: shareError } = await supabaseAdmin
    .from('note_shares')
    .select('id, note_id, expires_at')
    .eq('token', token)
    .gt('expires_at', new Date(nowMs).toISOString())
    .maybeSingle();

  if (shareError || !share) {
    return null;
  }

  const expiresAtMs = new Date(share.expires_at).getTime();
  const remainingSeconds = Math.max(
    60,
    Math.floor((expiresAtMs - nowMs) / 1000)
  );

  const { data: note, error: noteError } = await supabaseAdmin
    .from('notes')
    .select(
      'id, title, content, created_at, updated_at, is_deleted, is_starred, folder_id'
    )
    .eq('id', share.note_id)
    .maybeSingle();

  if (noteError || !note || note.is_deleted) {
    return null;
  }

  let folder: { name: string; color: string } | null = null;
  if (note.folder_id) {
    const { data: folderRow } = await supabaseAdmin
      .from('folders')
      .select('name, color')
      .eq('id', note.folder_id)
      .maybeSingle();
    if (folderRow) {
      folder = {
        name: folderRow.name,
        color: folderRow.color,
      };
    }
  }

  const { data: rawAttachments } = await supabaseAdmin
    .from('attachments')
    .select('id, file_name, file_path, file_size, mime_type')
    .eq('note_id', note.id)
    .order('created_at', { ascending: true });

  const attachments: SharedAttachmentItem[] = [];
  for (const att of rawAttachments ?? []) {
    const { data: signed } = await supabaseAdmin.storage
      .from('attachments')
      .createSignedUrl(att.file_path, remainingSeconds, {
        download: att.file_name,
      });

    attachments.push({
      id: att.id,
      file_name: att.file_name,
      file_size: att.file_size,
      mime_type: att.mime_type,
      signedUrl: signed?.signedUrl ?? null,
    });
  }

  return {
    note: {
      id: note.id,
      title: note.title,
      content: note.content,
      created_at: note.created_at,
      updated_at: note.updated_at,
      is_starred: note.is_starred,
    },
    folder,
    expiresAt: share.expires_at,
    attachments,
  };
}

async function SharedNoteContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;

  if (!token) {
    return <ExpiredShareView />;
  }

  const payload = await fetchSharedNotePayload(token);
  if (!payload) {
    return <ExpiredShareView />;
  }

  return (
    <SharedNoteView
      note={payload.note}
      folder={payload.folder}
      expiresAt={payload.expiresAt}
      attachments={payload.attachments}
    />
  );
}

export default function SharedNotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-400">
          공유된 쪽지를 불러오는 중...
        </div>
      }
    >
      <SharedNoteContent params={params} />
    </Suspense>
  );
}
