import Link from "next/link";
import { notFound } from "next/navigation";
import {
  formatPostDate,
  getAdjacentPosts,
  getPublishedPost,
  getPublishedPosts,
  getReadingTimeMinutes,
} from "@/lib/posts";
import { renderMarkdown } from "@/lib/markdown";
import { getAllCategoriesOrEmpty, getCategoryPath } from "@/lib/categories";
import Divider from "@/components/ui/divider";
import CommentForm from "@/components/comments/comment-form";
import CommentList from "@/components/comments/comment-list";
import PostToc from "@/components/layout/post-toc";
import PostAdminActions from "@/components/post/post-admin-actions";

const PostPage = async ({ params }: { params: Promise<{ slug: string }> }) => {
  // 한글 slug는 주소에서 %EA%B1%B4… 처럼 인코딩되어 올 수 있어서 되돌린다.
  // slug에는 %가 들어갈 수 없어서(0011_posts.sql의 check), 이미 풀린 값을 한 번 더 풀어도 그대로다
  const slug = decodeURIComponent((await params).slug);
  const post = await getPublishedPost(slug);

  // 없는 글이거나 임시저장 글
  if (!post) notFound();

  const [{ prev, next }, content, categories] = await Promise.all([
    getAdjacentPosts(slug),
    renderMarkdown(post.body),
    getAllCategoriesOrEmpty(),
  ]);
  const readingTime = getReadingTimeMinutes(post.body);
  // 글에는 바로 속한 폴더의 id만 있으므로, 상위 경로는 DB에서 계산한다 (uncategorized면 빈 배열)
  const categoryPath = getCategoryPath(categories, post.categoryId);

  return (
    <>
      <main className="w-full px-5 pt-8 pb-14 sm:min-w-160 sm:px-14 sm:pt-14 sm:pb-25 min-[1120px]:w-2/3">
        <div className="mb-10">
          {/* 메타 줄 오른쪽에 어드민 전용 [수정] [삭제] 버튼 (방문자에게는 아무것도 그리지 않는다) */}
          <div className="mb-5 flex items-start justify-between gap-3">
            <div className="text-sm tracking-wide text-muted">
              {formatPostDate(post.publishedAt)}
              {categoryPath.length > 0 &&
                ` · ${categoryPath.map((category) => category.name.toUpperCase()).join(" / ")}`}
              {` · ${readingTime} MIN READ`}
            </div>

            <PostAdminActions postId={post.id} />
          </div>

          <h1 className="text-4xl leading-tight font-bold tracking-tight text-foreground">
            {post.title}
          </h1>
        </div>

        <Divider variant="rule" className="mb-10" />

        <article id="post-content">{content}</article>

        <div className="mt-15 flex justify-between border-t border-border pt-6 text-base tracking-normal">
          {prev ? (
            <Link href={`/${prev.slug}`} className="text-muted">
              &larr; 이전 글
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link href={`/${next.slug}`} className="text-muted">
              다음 글 &rarr;
            </Link>
          ) : (
            <span />
          )}
        </div>

        <section className="mt-16">
          <h2 className="mb-4 text-xl font-semibold">댓글</h2>

          <CommentForm postSlug={slug} />

          <div className="mt-8">
            <CommentList postSlug={slug} />
          </div>
        </section>
      </main>

      <aside className="hidden w-1/3 min-w-55 shrink-0 px-8 pt-14 min-[1120px]:block">
        <div className="sticky top-14">
          <PostToc />
        </div>
      </aside>
    </>
  );
}

export default PostPage;

// 빌드할 때 공개 글 페이지를 미리 만들어 둔다.
// 빌드 뒤에 공개한 글은 첫 요청 때 만들어서 캐시한다 (dynamicParams 기본값 true).
// 없는 slug는 위에서 notFound()로 404.
export const generateStaticParams = async () => {
  const posts = await getPublishedPosts();
  return posts.map((post) => ({ slug: post.slug }));
};
