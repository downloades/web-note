import type { MetadataRoute } from 'next';

type ManifestWithShareTarget = MetadataRoute.Manifest & {
  share_target?: {
    action: string;
    method: 'POST' | 'GET';
    enctype?: string;
    params: {
      title?: string;
      text?: string;
      url?: string;
      files?: Array<{
        name: string;
        accept: string[];
      }>;
    };
  };
};

export default function manifest(): ManifestWithShareTarget {
  return {
    name: 'Web Note - 개인용 메모 워크스페이스',
    short_name: 'Web Note',
    description: 'PC와 모바일에서 실시간으로 동기화되는 개인용 쪽지함',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0f766e',
    icons: [
      {
        src: '/favicon.ico',
        sizes: 'any',
        type: 'image/x-icon',
      },
      {
        src: '/icons/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
    share_target: {
      action: '/share',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [
          {
            name: 'files',
            accept: [
              'image/*',
              'application/pdf',
              'text/*',
              '.hwp',
              '.hwpx',
              '.zip',
              '.docx',
              '.xlsx',
              '.pptx',
            ],
          },
        ],
      },
    },
  };
}
