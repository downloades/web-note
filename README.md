# Web Note

> **[English](#web-note) | [한국어 (Korean)](#-web-note-한국어-안내)**

A private, single-user personal web note and memo workspace synchronized across PC and mobile. Built with **Next.js 16 (App Router + Turbopack)**, **React 19**, **Supabase** (Auth, PostgreSQL with RLS, Storage), **Tailwind CSS v4**, and **PWA** support. The application interface, HTML metadata (`lang="ko"`), and system messages are built in **Korean**. This system was built with **Google Antigravity** AI.

---

## Screenshots (Local Run)

Captured from the local development server (`http://127.0.0.1:3000/login`, Next.js 16.5.1 Turbopack):

| Desktop (`1280 × 800`) | Mobile (`390 × 844`) |
| :---: | :---: |
| ![Web Note Desktop Login](./docs/images/login-desktop.png) | ![Web Note Mobile Login](./docs/images/login-mobile.png) |

> **Private Access Gate**: External sign-up is disabled (`Secured by Supabase Auth`). Only the authorized owner account can sign in and access the workspace.

---

## Key Features

- **Notes & Folders Workspace (`/notes`)**
  - Rich note editor (`RichNoteEditor`) with folder organization, custom folder colors, and sort ordering.
  - Inbox-style filters: All, Unread, Starred, Drafts, Shared, and Trash.
  - Soft-delete trash bin (`is_deleted`, `deleted_at`) with automated 30-day cleanup via `/api/cron/cleanup-trash`.
- **Attachments Workspace (`/attachments`)**
  - File management backed by Supabase Storage with signed download URLs.
  - Filter by category (All, Images, Documents, Other) and sort by date, size, or filename.
  - Inline image preview and bulk `.zip` archive download powered by `jszip`.
- **External Note Sharing (`/s/[token]`)**
  - Public, read-only share links served via server-side Supabase service role access without requiring visitor login.
- **PWA & OS Share Target (`/manifest.webmanifest`, `/share`)**
  - Installable as a standalone Progressive Web App (`display: standalone`) on desktop and mobile.
  - Supports Web Share Target (`POST /share`, `multipart/form-data`) for receiving shared text, URLs, images, PDFs, Office files (`.docx`, `.xlsx`, `.pptx`), `.hwp`/`.hwpx`, and `.zip` files directly from the OS share sheet.
- **Web Push Notifications (`/api/push/subscribe`, `/api/push/notify`)**
  - Real-time browser/mobile push notifications using VAPID keys (`web-push`).
- **Settings & Data Export (`/settings`)**
  - User preferences, theme/display options, storage quota monitoring, and Excel export (`exceljs`).
- **Security**
  - Strict Supabase Row Level Security (RLS) policies on `folders`, `notes`, and `attachments` (`auth.uid() = user_id`).
  - Route protection in `src/proxy.ts` and HTTP security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) configured in `next.config.ts`.

---

## Development Environment & Local Versions

Verified on the local development machine:

| Component | Version | Notes |
| :--- | :--- | :--- |
| **OS** | `Microsoft Windows 11 Pro` (`10.0.26200`) | Local development OS |
| **Node.js** | `v24.15.0` | JavaScript runtime |
| **npm** | `11.12.1` | Package manager |
| **Git** | `2.56.1.windows.2` | Version control |
| **TypeScript** | `5.9.3` | Static type checking |
| **Next.js** | `16.5.1` | App Router, Turbopack, `cacheComponents`, `partialPrefetching` |
| **React / React DOM** | `19.3.1` | UI library |
| **Tailwind CSS** | `4.3.3` | Styling (`@tailwindcss/turbopack`) |
| **Supabase** | `@supabase/supabase-js ^2.120.0`, `@supabase/ssr ^0.12.7` | Auth, PostgreSQL, Storage |
| **Utilities** | `lucide-react ^1.89.0`, `exceljs ^4.4.0`, `jszip ^3.10.2`, `web-push ^4.0.0` | Icons, Excel export, ZIP, Push |

---

## Project Structure

```text
web-note/
├── docs/
│   └── images/                  # Local execution screenshots
│       ├── login-desktop.png
│       └── login-mobile.png
├── public/
│   ├── icons/icon.svg           # App & PWA icon
│   ├── manifest.json
│   └── sw.js                    # Service Worker (PWA & Push)
├── supabase/
│   └── schema.sql               # PostgreSQL tables, triggers, and RLS policies
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── cron/cleanup-trash/route.ts   # 30-day trash cleanup cron
│   │   │   └── push/                         # Web Push subscribe & notify APIs
│   │   ├── attachments/page.tsx # Attachments workspace page
│   │   ├── login/page.tsx       # Private login page
│   │   ├── notes/page.tsx       # Main notes workspace page
│   │   ├── s/[token]/page.tsx   # Public shared note viewer
│   │   ├── settings/page.tsx    # Settings & preferences page
│   │   ├── share/route.ts       # PWA Web Share Target handler
│   │   ├── layout.tsx           # Root layout & metadata
│   │   ├── manifest.ts          # Dynamic PWA manifest
│   │   └── page.tsx             # Redirects to /notes
│   ├── components/              # UI components (AppShell, NotesWorkspace, etc.)
│   ├── lib/                     # Supabase clients, Web Push, utilities
│   ├── types/database.ts        # Database TypeScript definitions
│   └── proxy.ts                 # Auth session & route guard
├── .env.example                 # Environment variable template
├── next.config.ts               # Next.js + Turbopack + security headers
├── package.json
└── vercel.json                  # Vercel Cron configuration
```

---

## Getting Started (Local Setup)

### 1. Clone the Repository

```bash
git clone https://github.com/downloades/web-note.git
cd web-note
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Set Up Supabase Database

1. Create a project in [Supabase](https://supabase.com/).
2. Open **SQL Editor** in your Supabase Dashboard.
3. Copy the entire contents of [`supabase/schema.sql`](./supabase/schema.sql) and run it to create the `folders`, `notes`, and `attachments` tables, triggers, and RLS policies.

### 4. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase Project URL (`Project Settings > API`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase `anon` public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only `service_role` key (never expose to client; used for `/s/[token]` & trash cleanup cron) |
| `CRON_SECRET` | Yes | Random secret string (e.g. `openssl rand -hex 32`) for `Authorization: Bearer` on `/api/cron/cleanup-trash` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Optional | Web Push VAPID public key (`npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | Optional | Web Push VAPID private key |
| `VAPID_SUBJECT` | Optional | Contact URI (e.g. `mailto:admin@note.com`) |

### 5. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (or `http://127.0.0.1:3000`) in your browser. Unauthenticated requests automatically redirect to `/login`.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js development server with Turbopack |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |

---

## Deployment (Vercel)

1. Push your repository to GitHub and import it into [Vercel](https://vercel.com/).
2. Add all environment variables from `.env.example` in **Vercel Project Settings > Environment Variables**.
3. `vercel.json` automatically configures a daily Cron job (`0 18 * * *` UTC) targeting `/api/cron/cleanup-trash` to permanently delete notes that have been in Trash for over 30 days.

---
---

# Web Note (한국어 안내)

> **[English](#web-note) | [한국어 (Korean)](#-web-note-한국어-안내)**

PC와 모바일에서 실시간으로 동기화되는 **1인 전용 개인용 웹 쪽지 및 메모 워크스페이스**입니다. **Next.js 16 (App Router + Turbopack)**, **React 19**, **Supabase** (Auth, RLS 기반 PostgreSQL, Storage), **Tailwind CSS v4**, 그리고 **PWA**를 기반으로 구축되었으며, 전체 사용자 인터페이스(UI), HTML 메타데이터(`lang="ko"`), 시스템 안내 메시지가 **한국어**로 제작되었습니다. 이 시스템은 **Google Antigravity** AI를 활용하여 제작되었습니다.

---

## 로컬 실행 스크린샷

로컬 개발 서버(`http://127.0.0.1:3000/login`, Next.js 16.5.1 Turbopack)에서 직접 실행하여 촬영한 화면입니다:

| 데스크톱 (`1280 × 800`) | 모바일 (`390 × 844`) |
| :---: | :---: |
| ![Web Note 데스크톱 로그인](./docs/images/login-desktop.png) | ![Web Note 모바일 로그인](./docs/images/login-mobile.png) |

> **비공개 접근 제어**: 외부 회원가입이 비활성화되어 있으며(`Secured by Supabase Auth`), 허가된 소유자 계정으로만 로그인하여 워크스페이스에 접근할 수 있습니다.

---

## 주요 기능

- **쪽지 및 폴더 워크스페이스 (`/notes`)**
  - 리치 텍스트 에디터(`RichNoteEditor`), 커스텀 색상 및 정렬 순서를 지원하는 폴더 관리 기능.
  - 메일함 스타일 필터: 전체, 읽지 않음, 별표(중요), 임시보관함, 공유됨, 휴지통.
  - 소프트 삭제 기반 휴지통(`is_deleted`, `deleted_at`) 및 `/api/cron/cleanup-trash`를 통한 30일 경과 메모 자동 영구 삭제.
- **첨부파일 관리 (`/attachments`)**
  - Supabase Storage 서명된 URL(Signed URL) 기반의 안전한 파일 업로드 및 다운로드.
  - 파일 유형별 필터(전체, 이미지, 문서, 기타) 및 날짜/크기/이름순 정렬.
  - 이미지 미리보기 및 `jszip`을 활용한 다중 파일 일괄 `.zip` 압축 다운로드.
- **외부 공유 뷰 (`/s/[token]`)**
  - 서버 측 Supabase Service Role을 사용하여 비로그인 방문자도 읽기 전용으로 공유된 메모를 열람할 수 있는 링크 제공.
- **PWA 및 OS 공유 타겟 (`/manifest.webmanifest`, `/share`)**
  - 데스크톱과 모바일에서 독립 실행형 앱(`display: standalone`)으로 설치 가능.
  - OS 공유 시트(Web Share Target, `POST /share`, `multipart/form-data`)를 통해 텍스트, URL, 이미지, PDF, 오피스 문서(`.docx`, `.xlsx`, `.pptx`), `.hwp`/`.hwpx`, `.zip` 파일을 바로 메모로 전송 가능.
- **웹 푸시 알림 (`/api/push/subscribe`, `/api/push/notify`)**
  - VAPID 키(`web-push`) 기반의 PC/모바일 실시간 푸시 알림 지원.
- **환경설정 및 데이터 내보내기 (`/settings`)**
  - 사용자 환경설정, 화면/테마 설정, 저장공간 사용량 확인, `exceljs` 기반 엑셀 내보내기 기능.
- **보안**
  - `folders`, `notes`, `attachments` 테이블에 엄격한 Supabase RLS(Row Level Security, `auth.uid() = user_id`) 적용.
  - `src/proxy.ts` 인증 가드 및 `next.config.ts`의 HTTP 보안 헤더(`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) 적용.

---

## 개발 환경 및 로컬 버전 정보

현재 로컬 개발 환경에서 직접 확인된 버전 정보입니다:

| 항목 | 버전 | 비고 |
| :--- | :--- | :--- |
| **운영체제 (OS)** | `Microsoft Windows 11 Pro` (`10.0.26200`) | 로컬 개발 환경 OS |
| **Node.js** | `v24.15.0` | JavaScript 런타임 |
| **npm** | `11.12.1` | 패키지 매니저 |
| **Git** | `2.56.1.windows.2` | 버전 관리 도구 |
| **TypeScript** | `5.9.3` | 정적 타입 검사 |
| **Next.js** | `16.5.1` | App Router, Turbopack, `cacheComponents`, `partialPrefetching` |
| **React / React DOM** | `19.3.1` | UI 라이브러리 |
| **Tailwind CSS** | `4.3.3` | 스타일링 (`@tailwindcss/turbopack`) |
| **Supabase** | `@supabase/supabase-js ^2.120.0`, `@supabase/ssr ^0.12.7` | 인증, PostgreSQL, 스토리지 |
| **주요 라이브러리** | `lucide-react ^1.89.0`, `exceljs ^4.4.0`, `jszip ^3.10.2`, `web-push ^4.0.0` | 아이콘, 엑셀 내보내기, ZIP 압축, 웹 푸시 |

---

## 프로젝트 구조

```text
web-note/
├── docs/
│   └── images/                  # 로컬 실행 스크린샷
│       ├── login-desktop.png
│       └── login-mobile.png
├── public/
│   ├── icons/icon.svg           # 앱 및 PWA 아이콘
│   ├── manifest.json
│   └── sw.js                    # 서비스 워커 (PWA 및 푸시 알림)
├── supabase/
│   └── schema.sql               # PostgreSQL 테이블, 트리거, RLS 정책
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── cron/cleanup-trash/route.ts   # 휴지통 30일 자동 정리 Cron API
│   │   │   └── push/                         # 웹 푸시 구독 및 발송 API
│   │   ├── attachments/page.tsx # 첨부파일 워크스페이스 페이지
│   │   ├── login/page.tsx       # 비공개 로그인 페이지
│   │   ├── notes/page.tsx       # 메인 쪽지/메모 워크스페이스 페이지
│   │   ├── s/[token]/page.tsx   # 비로그인 외부 공유 메모 뷰어
│   │   ├── settings/page.tsx    # 설정 및 환경관리 페이지
│   │   ├── share/route.ts       # PWA Web Share Target 수신 핸들러
│   │   ├── layout.tsx           # 루트 레이아웃 및 메타데이터
│   │   ├── manifest.ts          # 동적 PWA 매니페스트
│   │   └── page.tsx             # /notes 경로로 리다이렉트
│   ├── components/              # UI 컴포넌트 (AppShell, NotesWorkspace 등)
│   ├── lib/                     # Supabase 클라이언트, Web Push, 유틸리티
│   ├── types/database.ts        # 데이터베이스 TypeScript 타입 정의
│   └── proxy.ts                 # 인증 세션 확인 및 라우트 보호
├── .env.example                 # 환경변수 설정 예시 파일
├── next.config.ts               # Next.js + Turbopack + 보안 헤더 설정
├── package.json
└── vercel.json                  # Vercel Cron 스케줄 설정
```

---

## 시작하기 (로컬 실행 가이드)

### 1. 저장소 클론

```bash
git clone https://github.com/downloades/web-note.git
cd web-note
```

### 2. 의존성 패키지 설치

```bash
npm install
```

### 3. Supabase 데이터베이스 설정

1. [Supabase](https://supabase.com/)에서 새 프로젝트를 생성합니다.
2. Supabase Dashboard의 **SQL Editor** 메뉴로 이동합니다.
3. [`supabase/schema.sql`](./supabase/schema.sql) 파일의 전체 내용을 복사하여 실행하면 `folders`, `notes`, `attachments` 테이블과 트리거, RLS 정책이 생성됩니다.

### 4. 환경변수 설정

`.env.example` 파일을 복사하여 `.env.local`을 생성하고 본인의 키 값을 입력합니다:

```bash
cp .env.example .env.local
```

| 환경변수 | 필수 여부 | 설명 |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | 필수 | Supabase 프로젝트 URL (`Project Settings > API`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 필수 | Supabase `anon` 공개 키 |
| `SUPABASE_SERVICE_ROLE_KEY` | 필수 | 서버 전용 `service_role` 관리자 키 (클라이언트 노출 금지, `/s/[token]` 및 휴지통 자동 정리에 사용) |
| `CRON_SECRET` | 필수 | `/api/cron/cleanup-trash` 호출 시 `Authorization: Bearer` 검증용 랜덤 시크릿 (예: `openssl rand -hex 32`) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | 선택 | 웹 푸시 VAPID 공개 키 (`npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | 선택 | 웹 푸시 VAPID 비밀 키 |
| `VAPID_SUBJECT` | 선택 | 연락처 URI (예: `mailto:admin@note.com`) |

### 5. 로컬 개발 서버 실행

```bash
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000) (또는 `http://127.0.0.1:3000`)에 접속합니다. 로그인하지 않은 상태에서는 자동으로 `/login` 페이지로 이동합니다.

### 사용 가능한 스크립트

| 명령어 | 설명 |
| :--- | :--- |
| `npm run dev` | Turbopack 기반 Next.js 개발 서버 실행 |
| `npm run build` | 프로덕션 빌드 생성 |
| `npm run start` | 프로덕션 서버 실행 |
| `npm run lint` | ESLint 코드 검사 실행 |

---

## 배포 안내 (Vercel)

1. GitHub 저장소를 [Vercel](https://vercel.com/)에 연동합니다.
2. **Vercel Project Settings > Environment Variables**에 `.env.example`의 환경변수를 모두 등록합니다.
3. `vercel.json` 설정에 의해 매일 `0 18 * * *` (UTC)마다 `/api/cron/cleanup-trash`가 실행되어 휴지통에 30일 이상 보관된 메모를 자동으로 영구 삭제합니다.
