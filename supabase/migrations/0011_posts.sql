-- 블로그 글 테이블 + 권한 · RLS (2026-12-23 블로그 개편).
-- 배경: 글을 MDX 파일 대신 홈페이지의 글쓰기 화면(어드민 전용)에서 markdown으로 쓰고 DB에 저장한다.
-- 읽기: 공개(published) 글만 누구나 읽을 수 있다. 임시저장(draft) 글은 RLS로 가려진다.
-- 쓰기(작성·수정·삭제)와 임시저장 글 조회: 서버 액션 · 페이지가 verifyAdmin()으로 어드민을 확인한 뒤 service role로만 한다.
--       anon/authenticated에는 쓰기 grant도 정책도 주지 않는다 (categories와 같은 패턴, 0005 참고).

create table public.posts (
  id uuid primary key default gen_random_uuid(),

  -- 주소(/slug)에 쓰이는 식별자. 영문 소문자 · 숫자 · 한글을 하이픈으로 이은 형태 (예: ui-freeze-retrospective, 건축구조-1).
  -- 정적 경로와 겹치는 이름(admin, write, auth 등)은 서버 액션에서 막는다.
  -- 댓글(comments.post_slug)이 이 값으로 글을 찾으므로, 공개한 뒤에는 바꾸지 않는다.
  slug text not null unique
    check (char_length(slug) between 1 and 100 and slug ~ '^[a-z0-9가-힣]+(-[a-z0-9가-힣]+)*$'),

  title text not null check (char_length(title) between 1 and 200),

  -- 글 요약. 화면에 보이지 않고, 검색엔진 · 링크 미리보기 설명(meta description)용. 안 쓰면 빈 문자열.
  excerpt text not null default '' check (char_length(excerpt) <= 300),

  -- markdown 본문. 임시저장 단계에서는 비어 있어도 된다.
  body text not null default '' check (char_length(body) <= 100000),

  -- 글이 바로 속한 폴더. null이면 uncategorized. 1 · 2 · 3단계 어느 폴더에나 넣을 수 있다.
  -- on delete restrict: 글이 들어 있는 폴더는 지울 수 없다 (먼저 글을 옮기거나 지워야 한다).
  category_id uuid references public.categories (id) on delete restrict,

  -- draft: 임시저장 (어드민만 볼 수 있음) / published: 공개
  status text not null default 'draft' check (status in ('draft', 'published')),

  -- 처음 공개한 시각. 글 목록 정렬 · 글 날짜 표시에 쓴다.
  -- created_at(처음 쓰기 시작한 시각)과 따로 둔다: 임시저장해두고 며칠 뒤 공개하면 공개한 날이 글 날짜가 되어야 하므로.
  -- 공개했다가 다시 임시저장으로 돌려도 지우지 않는다 → 다시 공개하면 원래 날짜가 유지된다.
  published_at timestamptz,

  created_at timestamptz not null default now(),
  -- 마지막 저장 시각. 서버 액션이 저장할 때마다 now()로 갱신한다.
  updated_at timestamptz not null default now(),

  -- 공개 상태인데 공개 시각이 없는 행을 막는다
  constraint posts_published_has_date check (status = 'draft' or published_at is not null)
);

-- 공개 글 목록은 published_at 최신순으로 조회한다 (사이드바 · 이전/다음 글).
-- 공개 글만 담는 부분 인덱스라 임시저장 글은 인덱스에 들어가지 않는다.
create index posts_published_at_idx
  on public.posts (published_at desc)
  where status = 'published';

-- 폴더를 지울 때 외래 키 검사(on delete restrict)와 "이 폴더에 든 글" 조회가 category_id로 찾으므로 인덱스를 둔다.
-- 외래 키 컬럼에는 Postgres가 인덱스를 자동으로 만들어주지 않는다.
create index posts_category_id_idx on public.posts (category_id);

-- "Automatically expose new tables"를 꺼뒀기 때문에 API 역할에 명시적으로 권한을 부여한다.
grant select on public.posts to anon, authenticated;

-- service_role은 RLS는 우회하지만 grant는 별도로 필요하다 (0003 참고).
-- 어드민이 작성 · 수정 · 삭제를 모두 하므로 네 가지 다 준다.
grant select, insert, update, delete on public.posts to service_role;

-- RLS 활성화. 아래 select 정책 외에는 anon/authenticated에게 허용되는 동작이 없다.
alter table public.posts enable row level security;

-- 공개 글만 읽을 수 있다. 임시저장 글은 REST API로 직접 조회해도 보이지 않는다.
create policy "published posts are publicly readable"
  on public.posts for select
  to anon, authenticated
  using (status = 'published');
