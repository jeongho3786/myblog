"use server";

import { updateTag } from "next/cache";
import { verifyAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase/server-client";
import {
  BODY_MAX_LENGTH,
  EXCERPT_MAX_LENGTH,
  RESERVED_SLUGS,
  reservedSlugMessage,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  SLUG_RULE_MESSAGE,
  TITLE_MAX_LENGTH,
} from "@/lib/post-rules";
import { extractImagePaths, POST_IMAGES_BUCKET } from "@/lib/post-images";

// 글쓰기 화면(/write)의 저장 · 삭제. 테이블 정의는 supabase/migrations/0011_posts.sql 참고.
// 모든 액션은 맨 앞에서 verifyAdmin()으로 어드민을 확인한 뒤 service role로 쓴다.
// 입력 규칙(src/lib/post-rules.ts)은 화면에서도 검사하지만, 서버 액션은 직접 호출될 수 있으므로 여기서 다시 검사한다.

export type PostStatus = "draft" | "published";

export type PostInput = {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  // null이면 uncategorized
  categoryId: string | null;
};

type SaveResult =
  | { error: string; id?: undefined; slug?: undefined }
  | { error: null; id: string; slug: string };

type ActionResult = { error: string | null };

// 입력 검사. 문제가 없으면 null
function validateInput(input: PostInput, status: PostStatus): string | null {
  if (input.title.length < 1 || input.title.length > TITLE_MAX_LENGTH) {
    return `제목은 1~${TITLE_MAX_LENGTH}자로 입력해 주세요.`;
  }

  if (input.slug.length > SLUG_MAX_LENGTH || !SLUG_PATTERN.test(input.slug)) {
    return SLUG_RULE_MESSAGE;
  }

  if (RESERVED_SLUGS.has(input.slug)) {
    return reservedSlugMessage(input.slug);
  }

  if (input.excerpt.length > EXCERPT_MAX_LENGTH) {
    return `요약은 ${EXCERPT_MAX_LENGTH}자 이내로 입력해 주세요.`;
  }

  if (input.body.length > BODY_MAX_LENGTH) {
    return `본문은 ${BODY_MAX_LENGTH.toLocaleString()}자 이내로 입력해 주세요.`;
  }

  // 임시저장은 본문이 비어 있어도 되지만, 공개하는 글은 본문이 있어야 한다
  if (status === "published" && input.body.trim().length === 0) {
    return "본문을 입력해 주세요.";
  }

  return null;
}

// 글을 저장한다. id가 null이면 새 글, 있으면 수정.
// status "draft" = 임시저장, "published" = 출간 (이미 공개된 글을 고칠 때도 published로 저장한다).
// 공개된 글을 draft로 저장하면 다시 비공개가 된다 (published_at은 남겨서, 다시 공개하면 원래 날짜가 유지된다)
export async function savePost({
  id,
  input,
  status,
}: {
  id: string | null;
  input: PostInput;
  status: PostStatus;
}): Promise<SaveResult> {
  await verifyAdmin();

  // 본문은 앞뒤 공백도 내용(코드블록 들여쓰기 등)이라 그대로 둔다
  const trimmed: PostInput = {
    title: input.title.trim(),
    slug: input.slug.trim(),
    excerpt: input.excerpt.trim(),
    body: input.body,
    categoryId: input.categoryId,
  };

  const inputError = validateInput(trimmed, status);
  if (inputError) return { error: inputError };

  // 고치는 글이면 지금 상태를 DB에서 읽는다 (slug 변경 가능 여부 · 처음 공개 시각)
  let existing: { slug: string; published_at: string | null } | null = null;

  if (id !== null) {
    const { data, error } = await supabaseAdmin
      .from("posts")
      .select("slug, published_at")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      console.error("[savePost] 기존 글 조회 실패", error);
      return { error: "글을 저장하지 못했습니다." };
    }

    if (!data) {
      return { error: "글을 찾을 수 없습니다. 이미 삭제된 글일 수 있습니다." };
    }

    existing = data;
  }

  // 한 번이라도 공개한 글은 slug를 바꿀 수 없다.
  // 댓글(comments.post_slug)이 slug로 글을 찾고, 이미 퍼진 링크도 깨지기 때문
  if (existing?.published_at && existing.slug !== trimmed.slug) {
    return { error: `공개한 적이 있는 글은 slug를 바꿀 수 없습니다 (현재: ${existing.slug}).` };
  }

  const now = new Date().toISOString();
  const row = {
    title: trimmed.title,
    slug: trimmed.slug,
    excerpt: trimmed.excerpt,
    body: trimmed.body,
    category_id: trimmed.categoryId,
    status,
    // 처음 공개할 때만 지금 시각을 넣고, 이후로는 처음 공개 시각을 유지한다
    published_at:
      existing?.published_at ?? (status === "published" ? now : null),
    updated_at: now,
  };

  // insert · update 둘 다 select를 붙여야 저장된 행이 돌아온다 — update가 0행이면 그 사이 삭제된 글
  const { data, error } =
    id === null
      ? await supabaseAdmin.from("posts").insert(row).select("id, slug")
      : await supabaseAdmin.from("posts").update(row).eq("id", id).select("id, slug");

  if (error) {
    // 23505 = unique 제약 위반 (slug)
    if (error.code === "23505" && error.message.includes("posts_slug_key")) {
      return { error: `이미 사용 중인 slug입니다: ${trimmed.slug}` };
    }
    // 23503 = 외래 키 위반. 고르는 사이에 폴더가 삭제된 경우
    if (error.code === "23503") {
      return { error: "카테고리를 찾을 수 없습니다. 새로고침 후 다시 골라 주세요." };
    }

    console.error("[savePost] 저장 실패", error);
    return { error: "글을 저장하지 못했습니다." };
  }

  if (data.length === 0) {
    return { error: "글을 찾을 수 없습니다. 이미 삭제된 글일 수 있습니다." };
  }

  // 글 목록 · 글 페이지 캐시를 한 번에 만료시킨다 (사이드바 · /[slug] · 이전/다음 글).
  // 임시저장만 했어도 만료시킨다: 공개 글을 임시저장으로 돌린 경우 사이트에서 바로 사라져야 하므로
  updateTag("posts");
  return { error: null, id: data[0].id, slug: data[0].slug };
}

// 글을 삭제하고, 그 글의 댓글과 본문 이미지도 함께 지운다.
// 댓글(comments)은 외래 키가 아니라 post_slug로만 이어져 있어서 직접 지워야 한다.
// 남겨두면 나중에 같은 slug로 새 글을 썼을 때 예전 댓글이 다시 보인다.
export async function deletePost({ id }: { id: string }): Promise<ActionResult> {
  await verifyAdmin();

  // 글을 먼저 지운다: 댓글을 먼저 지웠는데 글 삭제가 실패하면, 글은 남고 댓글만 사라지기 때문.
  // 지운 행의 slug · 본문을 돌려받아 댓글 · 이미지를 찾는 데 쓴다 — 0개면 그 사이 이미 삭제된 글
  const { data, error } = await supabaseAdmin
    .from("posts")
    .delete()
    .eq("id", id)
    .select("slug, body");

  if (error) {
    console.error("[deletePost] 삭제 실패", error);
    return { error: "글을 삭제하지 못했습니다." };
  }

  if (data.length === 0) {
    return { error: "글을 찾을 수 없습니다. 이미 삭제된 글일 수 있습니다." };
  }

  // 글은 이미 지워졌으므로, 여기서 실패해도 캐시는 갱신해서 사이트에서 글이 사라지게 한다
  updateTag("posts");

  const { error: commentError } = await supabaseAdmin
    .from("comments")
    .delete()
    .eq("post_slug", data[0].slug);

  if (commentError) {
    console.error("[deletePost] 댓글 삭제 실패", data[0].slug, commentError);
    return {
      error: `글은 삭제했지만 댓글을 지우지 못했습니다. Supabase에서 post_slug가 "${data[0].slug}"인 댓글을 직접 지워 주세요.`,
    };
  }

  await deleteUnusedImages(data[0].body);

  return { error: null };
}

// 지운 글 본문에 있던 이미지 중, 다른 글에서 쓰지 않는 것만 Storage에서 지운다.
// (이미지 주소를 다른 글에 복사해 썼을 수 있으므로, 남은 글 본문에 같은 경로가 있으면 남겨둔다)
// 실패해도 글 · 댓글 삭제는 이미 끝났고 남은 파일은 사이트에 영향이 없어서, 화면에 에러를 띄우지 않고 로그만 남긴다
async function deleteUnusedImages(body: string) {
  const paths = extractImagePaths(body, process.env.NEXT_PUBLIC_SUPABASE_URL!);
  if (paths.length === 0) return;

  // 경로마다 남은 글 본문에 그 경로가 들어 있는지 확인한다 (지운 글은 이미 없으므로 걸리지 않는다)
  const usage = await Promise.all(
    paths.map(async (path) => {
      const { count, error } = await supabaseAdmin
        .from("posts")
        .select("id", { count: "exact", head: true })
        .ilike("body", `%${path}%`);

      // 확인에 실패하면 지우지 않는다 (다른 글의 이미지를 잘못 지우는 것보다 파일이 남는 편이 낫다)
      if (error) {
        console.error("[deletePost] 이미지 사용 여부 확인 실패", path, error);
        return { path, isUsed: true };
      }

      return { path, isUsed: (count ?? 0) > 0 };
    }),
  );

  const unusedPaths = usage.filter((item) => !item.isUsed).map((item) => item.path);
  if (unusedPaths.length === 0) return;

  const { error } = await supabaseAdmin.storage.from(POST_IMAGES_BUCKET).remove(unusedPaths);

  if (error) {
    console.error("[deletePost] 이미지 삭제 실패", unusedPaths, error);
  }
}
