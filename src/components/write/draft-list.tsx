import type { DraftSummary } from "@/lib/posts-admin";

// 서버(Vercel)는 UTC로 돌아서 시간대를 직접 지정한다 — 서버 · 브라우저가 같은 문자열을 만들어야 hydration이 어긋나지 않는다
const savedAtFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

// 글쓰기 화면 위쪽의 임시저장 글 목록. 접었다 펼 수 있다 (<details>라 상태 관리가 필요 없다).
// 링크는 next/link가 아니라 <a>다: 다른 글로 넘어갈 때 페이지를 새로 불러와서 에디터를 깨끗하게 시작하려고.
// (에디터는 처음 만들어질 때의 값만 쓰고, 저장 후 서버가 다시 그려도 입력 중인 내용을 유지한다 — post-editor.tsx)
const DraftList = ({
  drafts,
  currentPostId,
}: {
  drafts: DraftSummary[];
  currentPostId: string | null;
}) => (
  <details className="border border-border">
    <summary className="cursor-pointer px-4 py-2 text-sm text-muted select-none hover:text-foreground">
      임시저장 글 {drafts.length}개
    </summary>

    <div className="flex flex-col border-t border-border">
      {drafts.length === 0 && (
        <p className="px-4 py-3 text-sm text-muted">임시저장한 글이 없습니다.</p>
      )}

      {drafts.map((draft) => {
        const isCurrent = draft.id === currentPostId;
        return (
          <a
            key={draft.id}
            href={`/write?id=${draft.id}`}
            aria-current={isCurrent ? "page" : undefined}
            className="flex items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-border/10"
          >
            <span className={`truncate ${isCurrent ? "font-medium text-foreground" : "text-foreground-secondary"}`}>
              {draft.title}
              {isCurrent && <span className="ml-2 text-xs text-muted">(지금 쓰는 글)</span>}
            </span>
            <span className="shrink-0 text-xs text-muted">
              {savedAtFormat.format(new Date(draft.updatedAt))}
            </span>
          </a>
        );
      })}
    </div>
  </details>
);

export default DraftList;
