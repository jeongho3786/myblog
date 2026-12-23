import Link from "next/link";
import { getPublishedPostsOrEmpty, type PostSummary } from "@/lib/posts";
import {
  buildCategoryTree,
  getAllCategoriesOrEmpty,
  type CategoryNode,
} from "@/lib/categories";
import SidebarTree, { type SidebarFolder, type SidebarPost } from "./sidebar-tree";

const Sidebar = async () => {
  // 사이드바는 루트 레이아웃에 있어서 여기서 에러가 나면 모든 페이지가 깨지므로, 둘 다 실패하면 빈 배열로 받는다
  const [posts, categories] = await Promise.all([
    getPublishedPostsOrEmpty(),
    getAllCategoriesOrEmpty(),
  ]);

  const categoryTree = buildCategoryTree(categories);

  // 트리에 실제로 들어간 폴더의 id만 모은다 (순환 등으로 트리에서 빠진 폴더에 속한 글도 uncategorized로)
  const folderIds = new Set<string>();
  const collectIds = (nodes: CategoryNode[]) =>
    nodes.forEach((node) => {
      folderIds.add(node.id);
      collectIds(node.children);
    });
  collectIds(categoryTree);

  // 폴더 id → 그 폴더에 바로 속한 글 (getPublishedPosts가 이미 공개 시각 최신순이라 순서가 유지된다)
  const postsByCategory = new Map<string, SidebarPost[]>();
  const uncategorized: SidebarPost[] = [];

  for (const post of posts) {
    if (post.categoryId && folderIds.has(post.categoryId)) {
      const list = postsByCategory.get(post.categoryId) ?? [];
      list.push(toSidebarPost(post));
      postsByCategory.set(post.categoryId, list);
      continue;
    }

    uncategorized.push(toSidebarPost(post));
  }

  const toSidebarFolders = (nodes: CategoryNode[]): SidebarFolder[] =>
    nodes.map((node) => ({
      id: node.id,
      name: node.name,
      children: toSidebarFolders(node.children),
      posts: postsByCategory.get(node.id) ?? [],
    }));

  return (
    <>
      <Link
        href="/"
        className="mb-10 block text-lg font-bold -tracking-tight text-foreground"
      >
        jeong-ho blog
      </Link>

      <SidebarTree
        folders={toSidebarFolders(categoryTree)}
        uncategorized={uncategorized}
      />
    </>
  );
};

const toSidebarPost = (post: PostSummary): SidebarPost => ({
  slug: post.slug,
  title: post.title,
});

export default Sidebar;
