import type { ComponentProps } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeUnwrapImages from "rehype-unwrap-images";
import rehypePrettyCode from "rehype-pretty-code";
import { toJsxRuntime, type Components } from "hast-util-to-jsx-runtime";
import { components } from "@/mdx-components";

// DB에 저장된 글 본문(markdown)을 React 요소로 바꾼다.
// 글 페이지(서버)와 글쓰기 화면의 미리보기(브라우저)가 이 함수를 같이 써서, 미리보기에서 본 모습 그대로 글이 올라간다.
//
// 처리 순서: markdown 텍스트 → markdown 트리(remark) → HTML 트리(rehype) → React 요소
// raw HTML은 렌더링하지 않는다: remark-rehype가 기본값(allowDangerousHtml: false)으로 본문 속 <script> 같은 태그를 버린다.
const processor = unified()
  .use(remarkParse)
  // 표 · 취소선 · 체크리스트 · 자동 링크 (GitHub 방식 markdown)
  .use(remarkGfm)
  .use(remarkRehype)
  // 이미지만 있는 문단의 <p>를 벗겨낸다. 문단(p)의 첫 줄 들여쓰기(indent-4)가 이미지까지 밀어내지 않게.
  .use(rehypeUnwrapImages)
  // 코드블록 하이라이트. 기존 MDX 설정(next.config.ts)과 같은 테마 · 옵션
  .use(rehypePrettyCode, {
    theme: "one-dark-pro",
    // 배경색은 테마 대신 globals.css의 --color-code-bg를 쓴다
    keepBackground: false,
  });

// mdx-components.tsx의 요소별 스타일에 markdown 이미지(![alt](url))용 img만 더한다.
// MDX 글은 <Image>(next/image)를 직접 썼지만, markdown 이미지는 img 태그로 나온다.
const markdownComponents = {
  ...components,
  img: ({ className, alt, src, ...props }: ComponentProps<"img">) =>
    // 주소가 비어 있으면(글쓰기 화면에서 업로드 중인 ![업로드 중...]() 표시) 빈 src로 페이지를 다시 요청하지 않게,
    // 이미지 대신 설명 글자만 보여준다
    !src ? (
      <span className="mb-5 block text-sm text-muted">{alt ?? ""}</span>
    ) : (
      // 업로드한 이미지는 가로 · 세로 크기를 미리 알 수 없어서, 크기가 꼭 필요한 next/image 대신 img를 쓴다
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={`mb-5 block h-auto max-w-full ${className ?? ""}`}
        alt={alt ?? ""}
        src={src}
        loading="lazy"
        {...props}
      />
    ),
} as Components;

export async function renderMarkdown(markdown: string) {
  // 코드 하이라이트(shiki)가 비동기라 run을 쓴다
  const tree = await processor.run(processor.parse(markdown));

  return toJsxRuntime(tree, {
    Fragment,
    jsx,
    jsxs,
    components: markdownComponents,
  });
}
