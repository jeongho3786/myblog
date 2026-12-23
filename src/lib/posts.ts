import { unstable_cache } from "next/cache";
import { supabase } from "@/lib/supabase/client";

// 블로그 글 조회. 테이블 정의는 supabase/migrations/0011_posts.sql 참고.
// 여기 함수는 모두 공개(published) 글만 다룬다. 읽기는 anon 클라이언트로 충분하고, RLS도 임시저장 글을 가린다.
// 캐시는 태그 "posts"로 묶여 있어서, 글을 저장 · 공개 · 삭제하는 서버 액션이 updateTag("posts")로 한 번에 만료시킨다.

// 목록용 (사이드바 · 이전/다음 글). 본문은 무거워서 빼고 가져온다
export type PostSummary = {
  id: string;
  slug: string;
  title: string;
  // 글이 바로 속한 폴더. null이면 uncategorized. 상위 경로는 categories의 parent_id를 따라 계산한다 (src/lib/categories.ts)
  categoryId: string | null;
  publishedAt: string;
};

// 글 페이지용 (본문 포함)
export type Post = PostSummary & {
  excerpt: string;
  body: string;
};

type PostRow = {
  id: string;
  slug: string;
  title: string;
  category_id: string | null;
  published_at: string;
};

const SUMMARY_COLUMNS = "id, slug, title, category_id, published_at";

const toPostSummary = (row: PostRow): PostSummary => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  categoryId: row.category_id,
  publishedAt: row.published_at,
});

// 공개 글 전체 목록, 공개 시각 최신순
export const getPublishedPosts = unstable_cache(
  async (): Promise<PostSummary[]> => {
    const { data, error } = await supabase
      .from("posts")
      .select(SUMMARY_COLUMNS)
      // RLS가 이미 공개 글만 돌려주지만, 부분 인덱스(posts_published_at_idx)를 타려면 조건을 직접 적어야 한다
      .eq("status", "published")
      .order("published_at", { ascending: false });

    // 에러를 던지면 실패한 결과는 캐시되지 않는다
    if (error) throw new Error(`글 목록 조회 실패: ${error.message}`);

    return data.map(toPostSummary);
  },
  ["published-posts"],
  { tags: ["posts"] },
);

// 사이드바처럼 글 목록 없이도 화면이 그려져야 하는 곳에서 쓴다.
// 사이드바는 루트 레이아웃에 있어서 여기서 에러가 나면 모든 페이지가 깨지므로, 실패하면 로그만 남기고 빈 배열을 돌려준다
export async function getPublishedPostsOrEmpty(): Promise<PostSummary[]> {
  try {
    return await getPublishedPosts();
  } catch (error) {
    console.error("[posts] 글 목록 조회 실패", error);
    return [];
  }
}

// 공개 글 하나. 없거나 임시저장 글이면 null
// unstable_cache는 함수 인자(slug)도 캐시 키에 포함한다
export const getPublishedPost = unstable_cache(
  async (slug: string): Promise<Post | null> => {
    const { data, error } = await supabase
      .from("posts")
      .select(`${SUMMARY_COLUMNS}, excerpt, body`)
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();

    if (error) throw new Error(`글 조회 실패: ${error.message}`);
    if (!data) return null;

    return { ...toPostSummary(data), excerpt: data.excerpt, body: data.body };
  },
  ["published-post"],
  { tags: ["posts"] },
);

// 이전 글 = 바로 전에 공개한 글, 다음 글 = 바로 뒤에 공개한 글 (목록이 최신순이라 index + 1이 이전 글)
export async function getAdjacentPosts(
  slug: string,
): Promise<{ prev: PostSummary | null; next: PostSummary | null }> {
  const posts = await getPublishedPosts();
  const index = posts.findIndex((post) => post.slug === slug);

  return {
    prev: index >= 0 ? (posts[index + 1] ?? null) : null,
    next: index >= 0 ? (posts[index - 1] ?? null) : null,
  };
}

// 500자당 1분, 최소 1분
export function getReadingTimeMinutes(body: string): number {
  return Math.max(1, Math.round(body.length / 500));
}

// published_at(UTC 시각) → 한국 날짜 "2026-12-23". 서버(Vercel)는 UTC로 돌아서 시간대를 직접 지정한다.
// sv-SE(스웨덴) 형식이 YYYY-MM-DD라서 빌려 쓴다
const postDateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

export function formatPostDate(isoTimestamp: string): string {
  return postDateFormat.format(new Date(isoTimestamp));
}
