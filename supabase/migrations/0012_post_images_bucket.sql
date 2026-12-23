-- 글 본문 이미지용 Storage 버킷 (2026-12-23 블로그 개편).
-- 글쓰기 화면에서 드래그앤드롭 · 붙여넣기한 이미지를 여기에 올리고, 본문에는 공개 URL(![](https://...))을 넣는다.
--
-- 읽기: public 버킷이라 공개 URL(/storage/v1/object/public/post-images/...)로 누구나 볼 수 있다.
--       공개 URL은 storage.objects의 RLS를 거치지 않으므로 select 정책이 필요 없다.
--       select 정책이 없어서 API로 파일 목록을 조회하는 건 막힌다 (URL을 알아야만 볼 수 있음).
-- 쓰기: 서버 액션이 verifyAdmin()으로 어드민을 확인한 뒤 service role로 서명된 업로드 URL을 발급하고,
--       브라우저는 그 URL로만 올린다. 서명된 URL 업로드는 RLS 정책 없이 동작하므로
--       anon/authenticated에 insert 정책을 주지 않는다 → 로그인한 사용자라도 직접 올릴 수 없다.
--       (서버 액션으로 파일 자체를 받지 않는 이유: 서버 액션 본문 기본 1MB · Vercel 함수 4.5MB 제한)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-images',
  'post-images',
  true,
  -- 파일 하나당 10MB. 큰 스크린샷도 들어가는 크기. 화면에 보여줄 용도라 더 클 필요는 없다.
  10 * 1024 * 1024,
  -- SVG는 넣지 않는다: 스크립트를 담을 수 있어서, 주소를 직접 열면 Supabase 도메인에서 실행될 수 있다.
  array['image/png', 'image/jpeg', 'image/gif', 'image/webp']
);
