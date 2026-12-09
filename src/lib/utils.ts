export const STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1.0 GB
export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_ATTACHMENTS_PER_NOTE = 10;

export const FOLDER_COLORS = [
  { name: '틸 그린', value: '#148F77' },
  { name: '에메랄드', value: '#10B981' },
  { name: '스카이 블루', value: '#0EA5E9' },
  { name: '코발트 블루', value: '#2563EB' },
  { name: '인디고', value: '#4F46E5' },
  { name: '퍼플', value: '#8B5CF6' },
  { name: '핑크', value: '#EC4899' },
  { name: '로즈 레드', value: '#EF4444' },
  { name: '오렌지', value: '#F97316' },
  { name: '앰버 옐로우', value: '#EAB308' },
  { name: '브라운', value: '#92400E' },
  { name: '슬레이트 그레이', value: '#64748B' },
] as const;

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 100 || exp === 0 ? Math.round(value) : value.toFixed(1)} ${units[exp]}`;
}

export function formatListDate(dateStr: string): string {
  const date = new Date(dateStr);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');
  return `${year}-${month}-${day} | ${hour}:${min}:${sec}`;
}

export function formatFullDate(dateStr: string): string {
  const date = new Date(dateStr);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const weekday = date.toLocaleDateString('ko-KR', { weekday: 'short' });
  const time = date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${year}년 ${month}월 ${day}일 (${weekday}) ${time}`;
}

export function formatTableDate(dateStr: string): string {
  const date = new Date(dateStr);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const time = date.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${year}.${month}.${day} ${time}`;
}

export function isImageMime(mimeType: string, fileName?: string): boolean {
  if (mimeType.startsWith('image/')) return true;
  if (!fileName) return false;
  return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(fileName);
}

export function isDocumentMime(mimeType: string, fileName?: string): boolean {
  if (
    mimeType.includes('pdf') ||
    mimeType.includes('word') ||
    mimeType.includes('document') ||
    mimeType.includes('spreadsheet') ||
    mimeType.includes('excel') ||
    mimeType.includes('presentation') ||
    mimeType.startsWith('text/')
  ) {
    return true;
  }
  if (!fileName) return false;
  return /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|hwp|hwpx)$/i.test(fileName);
}

export function formatErrorMessage(err: unknown): string {
  if (!err) return '알 수 없는 오류가 발생했습니다.';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || err.name;
  if (typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const parts: string[] = [];
    if (record.message) parts.push(String(record.message));
    if (record.code) parts.push(`code: ${String(record.code)}`);
    if (record.details) parts.push(`details: ${String(record.details)}`);
    if (record.hint) parts.push(`hint: ${String(record.hint)}`);
    if (parts.length > 0) return parts.join(' | ');
    try {
      const json = JSON.stringify(err, Object.getOwnPropertyNames(err));
      if (json && json !== '{}') return json;
    } catch {
      // ignore stringify error
    }
  }
  return String(err);
}

export function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isHtmlContent(content: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(content);
}

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

export function isConnectionPauseError(err: unknown): boolean {
  if (!err) return false;
  const message =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : '';
  const lower = message.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('503') ||
    lower.includes('521') ||
    lower.includes('522') ||
    lower.includes('544') ||
    lower.includes('paused') ||
    lower.includes('supabase_not_configured')
  );
}
