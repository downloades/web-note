import * as webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

function configureVapid(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@note.com';

  if (!publicKey || !privateKey) {
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export async function sendPushNotificationToUser(
  userId: string,
  payload: PushPayload,
  options?: {
    excludeEndpoint?: string;
    supabaseClient?: SupabaseClient;
  }
): Promise<{ sent: number; removed: number; configured: boolean }> {
  if (!configureVapid()) {
    return { sent: 0, removed: 0, configured: false };
  }

  let db: SupabaseClient;
  try {
    db = options?.supabaseClient ?? createAdminClient();
  } catch {
    return { sent: 0, removed: 0, configured: false };
  }

  const { data: subscriptions, error } = await db
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', userId);

  if (error || !subscriptions || subscriptions.length === 0) {
    return { sent: 0, removed: 0, configured: true };
  }

  const targets = options?.excludeEndpoint
    ? subscriptions.filter((s) => s.endpoint !== options.excludeEndpoint)
    : subscriptions;

  if (targets.length === 0) {
    return { sent: 0, removed: 0, configured: true };
  }

  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/notes',
  });

  let sent = 0;
  const expiredIds: string[] = [];

  await Promise.all(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          message,
          {
            TTL: 86400,
            urgency: 'high',
          }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await db.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return { sent, removed: expiredIds.length, configured: true };
}
