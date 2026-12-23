// 글 입력 규칙. 글쓰기 화면(클라이언트 검증)과 저장 서버 액션(src/lib/actions/posts.ts)이 같이 쓴다.
// DB check 제약(supabase/migrations/0011_posts.sql)과 같은 값으로 맞춘다.

export const TITLE_MAX_LENGTH = 200;
export const SLUG_MAX_LENGTH = 100;
export const EXCERPT_MAX_LENGTH = 300;
export const BODY_MAX_LENGTH = 100000;

// 영문 소문자 · 숫자 · 한글을 하이픈으로 이은 형태 (예: ui-freeze-retrospective, 건축구조-1)
export const SLUG_PATTERN = /^[a-z0-9가-힣]+(-[a-z0-9가-힣]+)*$/;

// 같은 이름의 정적 경로(src/app/admin 등)가 /[slug]보다 먼저 잡혀서 글을 열 수 없게 되는 slug
export const RESERVED_SLUGS = new Set(["admin", "auth", "write"]);

export const SLUG_RULE_MESSAGE = `slug는 ${SLUG_MAX_LENGTH}자 이내의 영문 소문자 · 숫자 · 한글과 하이픈만 쓸 수 있습니다 (예: ui-freeze-retrospective, 건축구조-1).`;

export const reservedSlugMessage = (slug: string) =>
  `"${slug}"는 사이트 주소로 쓰이고 있어서 slug로 쓸 수 없습니다.`;

// 제목으로 slug 후보를 만든다. 글쓰기 화면에서 slug를 직접 고치기 전까지 제목을 따라 자동으로 채운다.
// 예: "UI 프리징 회고 (1편)" → "ui-프리징-회고-1편"
export function slugify(title: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      // 허용하지 않는 글자(특수문자 · 조합 중인 자모 등)는 버린다
      .replace(/[^a-z0-9가-힣\s-]/g, "")
      // 공백 · 하이픈이 여러 개 이어지면 하이픈 하나로
      .replace(/[\s-]+/g, "-")
      // 앞뒤 하이픈 제거
      .replace(/^-+|-+$/g, "")
      .slice(0, SLUG_MAX_LENGTH)
      // 길이를 자르다 끝에 하이픈이 남으면 제거
      .replace(/-+$/, "")
  );
}
