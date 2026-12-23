import { notFound, redirect } from "next/navigation";
import { getCurrentUser, verifyAdmin } from "@/lib/dal";
import { getDraftPosts, getPostForEdit } from "@/lib/posts-admin";
import { buildCategoryTree, getAllCategories, toCategoryOptions } from "@/lib/categories";
import PostEditor from "@/components/write/post-editor";

// 글쓰기 화면 (어드민 전용). 새 글은 /write, 기존 글 수정은 /write?id=<글 id>.
// /write는 정적 경로라 /[slug]보다 먼저 매칭된다 → slug가 "write"인 글은 만들 수 없다 (src/lib/post-rules.ts의 RESERVED_SLUGS).
const WritePage = async ({ searchParams }: PageProps<"/write">) => {
  // 로그인 안 했으면 로그인 버튼이 있는 관리 페이지로 보낸다
  if (!(await getCurrentUser())) redirect("/admin");

  // 로그인은 했지만 어드민이 아니면 여기서 403으로 중단된다
  await verifyAdmin();

  const { id } = await searchParams;
  const post = typeof id === "string" ? await getPostForEdit(id) : null;

  // ?id=가 있는데 글이 없으면 (삭제됐거나 주소를 잘못 친 경우)
  if (typeof id === "string" && !post) notFound();

  const [categories, drafts] = await Promise.all([getAllCategories(), getDraftPosts()]);
  const categoryOptions = toCategoryOptions(buildCategoryTree(categories));

  return <PostEditor post={post} categoryOptions={categoryOptions} drafts={drafts} />;
};

export default WritePage;
