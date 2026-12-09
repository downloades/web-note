import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { MAX_ATTACHMENTS_PER_NOTE, MAX_FILE_SIZE_BYTES } from '@/lib/utils';
import { sendPushNotificationToUser } from '@/lib/webPush';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildSharedHtmlContent(text: string, url: string): string {
  const parts: string[] = [];
  if (text.trim()) {
    const paragraphs = text
      .trim()
      .split(/\r?\n/)
      .map((line) => (line.trim() ? `<p>${escapeHtml(line)}</p>` : '<p><br></p>'));
    parts.push(...paragraphs);
  }
  if (url.trim()) {
    const safeUrl = escapeHtml(url.trim());
    parts.push(
      `<p><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a></p>`
    );
  }
  return parts.join('') || '<p></p>';
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(new URL('/login', request.url), 303);
  }

  let title = '';
  let text = '';
  let url = '';
  let files: File[] = [];

  try {
    const formData = await request.formData();
    title = String(formData.get('title') ?? '').trim();
    text = String(formData.get('text') ?? '').trim();
    url = String(formData.get('url') ?? '').trim();
    files = formData
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  } catch {
    return NextResponse.redirect(new URL('/notes', request.url), 303);
  }

  const noteTitle =
    title ||
    (url ? url.slice(0, 80) : '') ||
    (text ? text.split(/\r?\n/)[0].slice(0, 80) : '') ||
    (files.length > 0 ? files[0].name : '공유된 메모');

  const content = buildSharedHtmlContent(text, url);

  const { data: createdNote, error: noteError } = await supabase
    .from('notes')
    .insert({
      user_id: user.id,
      folder_id: null,
      title: noteTitle,
      content,
      is_starred: false,
      is_draft: true,
      is_read: true,
    })
    .select('id')
    .single();

  if (noteError || !createdNote) {
    return NextResponse.redirect(new URL('/notes', request.url), 303);
  }

  const validFiles = files
    .filter((f) => f.size <= MAX_FILE_SIZE_BYTES)
    .slice(0, MAX_ATTACHMENTS_PER_NOTE);

  for (const file of validFiles) {
    const safeName = file.name.replace(/[^\w.\-가-힣]/g, '_');
    const filePath = `${user.id}/${createdNote.id}/${Date.now()}_${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await supabase.storage
      .from('attachments')
      .upload(filePath, buffer, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      });

    if (!uploadError) {
      await supabase.from('attachments').insert({
        user_id: user.id,
        note_id: createdNote.id,
        file_name: file.name,
        file_path: filePath,
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream',
      });
    }
  }

  await sendPushNotificationToUser(
    user.id,
    {
      title: 'Web Note · 공유 쪽지 도착',
      body: noteTitle,
      url: `/notes?noteId=${createdNote.id}`,
    },
    { supabaseClient: supabase }
  ).catch(() => {
    // ignore push errors during share redirect
  });

  const targetUrl = new URL(`/notes?noteId=${createdNote.id}`, request.url);
  return NextResponse.redirect(targetUrl, 303);
}

export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL('/notes', request.url), 303);
}
