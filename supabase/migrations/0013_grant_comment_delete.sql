-- 글을 삭제할 때 그 글의 댓글도 함께 지우기 위해 service_role에 comments delete 권한을 준다 (2026-12-23 블로그 개편).
-- 배경: 댓글은 외래 키가 아니라 post_slug 문자열로 글과 이어져 있어서, 글을 지워도 댓글이 자동으로 지워지지 않는다.
--       남겨두면 나중에 같은 slug로 새 글을 썼을 때 예전 댓글이 다시 보인다.
-- 삭제는 글 삭제 서버 액션(src/lib/actions/posts.ts의 deletePost)이 verifyAdmin() 뒤에 service role로만 한다.
-- anon/authenticated에는 delete grant도 정책도 주지 않는다 → 방문자는 댓글을 지울 수 없다.
-- post_slug로 찾아서 지우므로 0008의 comments_post_slug 인덱스를 그대로 탄다.
grant delete on public.comments to service_role;
