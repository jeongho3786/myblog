"use client";

import { useEffect, useState, type ReactNode } from "react";

// 입력을 멈춘 뒤 이만큼 지나면 미리보기를 다시 그린다 (글자마다 코드 하이라이트를 돌리지 않게)
const PREVIEW_DELAY_MS = 300;

// 글쓰기 화면의 실시간 미리보기. 글 페이지와 같은 renderMarkdown(src/lib/markdown.tsx)으로 그려서,
// 여기서 본 모습 그대로 글이 올라간다. 제목 · 본문 스타일도 글 페이지(src/app/[slug]/page.tsx)와 맞춘다.
const PostPreview = ({ title, body }: { title: string; body: string }) => {
  const [content, setContent] = useState<ReactNode>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // 이 effect가 다시 실행되면(입력이 바뀌면) 이전 렌더 결과는 버린다 — 늦게 끝난 옛 결과가 새 결과를 덮지 않게
    let isStale = false;

    const timer = setTimeout(async () => {
      try {
        // 렌더러(코드 하이라이트 shiki 포함)는 무거워서 처음 미리보기를 그릴 때 불러온다
        const { renderMarkdown } = await import("@/lib/markdown");
        const rendered = await renderMarkdown(body);

        if (isStale) return;
        setContent(rendered);
        setError(null);
      } catch (renderError) {
        if (isStale) return;
        console.error("[PostPreview] 미리보기 렌더링 실패", renderError);
        setError("미리보기를 그리지 못했습니다.");
      }
    }, PREVIEW_DELAY_MS);

    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [body]);

  return (
    <div className="px-5 py-6 sm:px-8">
      <h1 className="mb-10 text-4xl leading-tight font-bold tracking-tight text-foreground">
        {title || <span className="text-subtle">제목</span>}
      </h1>

      {error && <p className="mb-5 text-sm text-accent-alt">{error}</p>}

      <article>{content}</article>
    </div>
  );
};

export default PostPreview;
