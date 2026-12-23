# jeong-ho blog

개인 기술 블로그입니다. 글은 사이트 안의 글쓰기 화면(`/write`, 어드민 전용)에서 markdown으로 쓰고, 글 · 이미지 · 카테고리 · 댓글은 Supabase에 저장합니다.
단색 배경 + 실선 테두리 디자인에, 한글 · 영문 · 코드를 고정폭 폰트(D2Coding) 하나로 통일했습니다.

## 기술 스택

| 분류 | 사용 기술 |
| --- | --- |
| 프레임워크 | Next.js 16 (App Router, Server Actions), React 19 |
| 언어 | TypeScript |
| 스타일 | Tailwind CSS v4, class-variance-authority, tailwind-merge |
| 콘텐츠 | markdown (unified · remark · rehype), Shiki · rehype-pretty-code |
| 글쓰기 | CodeMirror 6 (`@uiw/react-codemirror`), 실시간 미리보기 |
| 폼 | react-hook-form |
| 백엔드 · DB | Supabase (Postgres, RLS, Auth — Google OAuth, Storage, pg_cron) |
| 배포 | Vercel |
| 패키지 매니저 | pnpm |
