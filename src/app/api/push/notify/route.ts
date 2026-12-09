import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sendPushNotificationToUser } from '@/lib/webPush';

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      title?: string;
      body?: string;
      url?: string;
      excludeEndpoint?: string;
    };

    const result = await sendPushNotificationToUser(
      user.id,
      {
        title: body.title?.trim() || 'Web Note',
        body: body.body?.trim() || '새 쪽지가 저장되었습니다.',
        url: body.url?.trim() || '/notes',
      },
      {
        excludeEndpoint: body.excludeEndpoint,
        supabaseClient: supabase,
      }
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : '푸시 알림 발송 중 오류가 발생했습니다.',
      },
      { status: 500 }
    );
  }
}
