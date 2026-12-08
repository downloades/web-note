import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { AttachmentsWorkspace } from '@/components/AttachmentsWorkspace';

async function AttachmentsContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return (
    <AttachmentsWorkspace
      userId={user.id}
      userEmail={user.email || 'admin@note.com'}
    />
  );
}

export default function AttachmentsPage() {
  return (
    <Suspense fallback={null}>
      <AttachmentsContent />
    </Suspense>
  );
}
