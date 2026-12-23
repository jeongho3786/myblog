import { supabaseAdmin } from "@/lib/supabase/server-client";
import type { PostStatus } from "@/lib/actions/posts";

// 어드민 전용 글 조회 (임시저장 글 포함). 공개 글 조회는 src/lib/posts.ts.
// service role(RLS 우회)을 쓰므로, 반드시 verifyAdmin()을 통과한 페이지 · 서버 액션에서만 부른다.
// 클라이언트 컴포넌트에서 import하면 안 된다 (server-client.ts 주석 참고).

// 글쓰기 화면에 채울 글 하나
export type EditablePost = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  categoryId: string | null;
  status: PostStatus;
  // 한 번이라도 공개했으면 값이 있다 → slug를 바꿀 수 없다
  publishedAt: string | null;
  updatedAt: string;
};

// 임시저장 글 목록 (글쓰기 화면 위쪽의 목록용)
export type DraftSummary = { id: string; title: string; updatedAt: string };

// 임시저장 글 전체, 마지막 저장 시각 최신순.
// 캐시하지 않는다: 어드민만 보는 화면이고, 저장 직후 바로 목록에 반영돼야 하므로
export async function getDraftPosts(): Promise<DraftSummary[]> {
  const { data, error } = await supabaseAdmin
    .from("posts")
    .select("id, title, updated_at")
    .eq("status", "draft")
    .order("updated_at", { ascending: false });

  if (error) throw new Error(`임시저장 글 조회 실패: ${error.message}`);

  return data.map((row) => ({ id: row.id, title: row.title, updatedAt: row.updated_at }));
}

// 수정할 글을 id로 불러온다. 없으면 null
export async function getPostForEdit(id: string): Promise<EditablePost | null> {
  const { data, error } = await supabaseAdmin
    .from("posts")
    .select("id, title, slug, excerpt, body, category_id, status, published_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    // 22P02 = uuid 형식이 아닌 값 (?id=abc처럼 주소를 잘못 친 경우) → 없는 글로 취급
    if (error.code === "22P02") return null;
    throw new Error(`글 조회 실패: ${error.message}`);
  }

  if (!data) return null;

  return {
    id: data.id,
    title: data.title,
    slug: data.slug,
    excerpt: data.excerpt,
    body: data.body,
    categoryId: data.category_id,
    status: data.status,
    publishedAt: data.published_at,
    updatedAt: data.updated_at,
  };
}
