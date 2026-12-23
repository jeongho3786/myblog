"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { checkIsAdmin } from "@/lib/actions/auth";
import { deletePost } from "@/lib/actions/posts";
import Button from "@/components/ui/button";

// 로그인하면 Supabase가 남기는 세션 쿠키 (sb-<프로젝트 ref>-auth-token, 길면 .0 .1 로 나뉜다).
// httpOnly가 아니라서(@supabase/ssr 기본값) 브라우저에서 있는지만 확인할 수 있다
const SESSION_COOKIE_PATTERN = /(?:^|;\s*)sb-[^=]+-auth-token/;

// 글 페이지의 어드민 전용 [수정] [삭제] 버튼.
// 글 페이지는 정적이라 서버에서 어드민인지 알 수 없어서, 페이지가 열린 뒤 브라우저에서 확인하고 버튼을 그린다.
// 실제 권한 확인은 deletePost · /write의 verifyAdmin()이 다시 한다 — 이 컴포넌트는 버튼을 숨기는 역할만 한다.
const PostAdminActions = ({ postId }: { postId: string }) => {
  const router = useRouter();
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    // 세션 쿠키가 없으면(일반 방문자) 서버에 묻지 않는다 → 방문자에게는 요청이 하나도 생기지 않는다
    if (!SESSION_COOKIE_PATTERN.test(document.cookie)) return;

    checkIsAdmin()
      .then(setIsAdminUser)
      // 확인에 실패하면 버튼을 안 보여주면 그만이라 로그만 남긴다
      .catch((checkError) => console.error("[PostAdminActions] 어드민 확인 실패", checkError));
  }, []);

  if (!isAdminUser) return null;

  const handleDelete = () => {
    setError(null);

    startTransition(async () => {
      const result = await deletePost({ id: postId });

      if (result.error) {
        setError(result.error);
        return;
      }

      // 지운 글로 뒤로 가기 하지 않도록 기록을 바꿔치기한다
      router.replace("/");
    });
  };

  // 버튼은 메타 줄(날짜 · 카테고리) 오른쪽에 작게 붙는다 — 늦게 나타나도 본문이 밀리지 않게 같은 줄에 둔다
  const smallButtonClassName = "px-2 py-0.5 text-xs text-muted";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        {isConfirming ? (
          <>
            <span className="text-xs text-accent-alt">글과 댓글을 모두 삭제할까요?</span>
            <Button
              type="button"
              variant="text"
              disabled={isPending}
              onClick={handleDelete}
              className={`${smallButtonClassName} text-accent-alt`}
            >
              {isPending ? "삭제 중..." : "삭제"}
            </Button>
            <Button
              type="button"
              variant="text"
              disabled={isPending}
              onClick={() => setIsConfirming(false)}
              className={smallButtonClassName}
            >
              취소
            </Button>
          </>
        ) : (
          <>
            <Link
              href={`/write?id=${postId}`}
              className={`border border-transparent hover:bg-border/10 ${smallButtonClassName}`}
            >
              수정
            </Link>
            <Button
              type="button"
              variant="text"
              onClick={() => setIsConfirming(true)}
              className={smallButtonClassName}
            >
              삭제
            </Button>
          </>
        )}
      </div>

      {error && <p className="text-xs text-accent-alt">{error}</p>}
    </div>
  );
};

export default PostAdminActions;
