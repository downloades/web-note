import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabaseAdmin = createAdminClient();
    const cutoffIso = new Date(Date.now() - THIRTY_DAYS_MS).toISOString();

    const { data: expiredNotes, error: fetchError } = await supabaseAdmin
      .from('notes')
      .select('id')
      .eq('is_deleted', true)
      .not('deleted_at', 'is', null)
      .lt('deleted_at', cutoffIso);

    if (fetchError) {
      return NextResponse.json(
        { error: fetchError.message },
        { status: 500 }
      );
    }

    const noteIds = (expiredNotes ?? []).map((n) => n.id);
    if (noteIds.length === 0) {
      return NextResponse.json({
        deletedNotesCount: 0,
        deletedFilesCount: 0,
      });
    }

    const { data: attachments, error: attError } = await supabaseAdmin
      .from('attachments')
      .select('file_path')
      .in('note_id', noteIds);

    if (attError) {
      return NextResponse.json({ error: attError.message }, { status: 500 });
    }

    const filePaths = (attachments ?? [])
      .map((a) => a.file_path)
      .filter((p): p is string => Boolean(p));

    let deletedFilesCount = 0;
    for (let i = 0; i < filePaths.length; i += 100) {
      const batch = filePaths.slice(i, i + 100);
      const { error: removeError } = await supabaseAdmin.storage
        .from('attachments')
        .remove(batch);
      if (removeError) {
        return NextResponse.json(
          { error: removeError.message },
          { status: 500 }
        );
      }
      deletedFilesCount += batch.length;
    }

    const { error: deleteError } = await supabaseAdmin
      .from('notes')
      .delete()
      .in('id', noteIds);

    if (deleteError) {
      return NextResponse.json(
        { error: deleteError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      deletedNotesCount: noteIds.length,
      deletedFilesCount,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : '휴지통 정리 중 오류가 발생했습니다.',
      },
      { status: 500 }
    );
  }
}
