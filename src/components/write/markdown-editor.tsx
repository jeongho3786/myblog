"use client";

import CodeMirror from "@uiw/react-codemirror";
import { EditorView } from "@codemirror/view";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";

// 사이트 디자인(밝은 배경 · 실선 테두리 · D2Coding)에 맞춘 에디터 모양.
// 색은 globals.css의 CSS 변수를 그대로 써서, 토큰을 바꾸면 에디터도 같이 바뀐다
const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "transparent",
    color: "var(--color-foreground)",
    fontSize: "var(--text-md)",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--font-d2coding), monospace",
    lineHeight: "1.7",
  },
  ".cm-content": { padding: "16px 0", caretColor: "var(--color-primary)" },
  ".cm-line": { padding: "0 16px" },
  ".cm-cursor": { borderLeftColor: "var(--color-primary)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in srgb, var(--color-primary) 18%, transparent)",
  },
  ".cm-placeholder": { color: "var(--color-muted)" },
});

const extensions = [
  // markdown 문법 색칠 + 코드블록 안 언어(```ts 등) 색칠. 언어별 파일은 그 언어가 나올 때만 불러온다
  markdown({ base: markdownLanguage, codeLanguages: languages }),
  // 긴 줄은 가로 스크롤 대신 다음 줄로 넘긴다
  EditorView.lineWrapping,
  editorTheme,
];

// markdown 본문 에디터. value/onChange만 받는 제어 컴포넌트라 react-hook-form의 Controller로 연결한다
const MarkdownEditor = ({
  value,
  onChange,
  onBlur,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) => (
  <CodeMirror
    value={value}
    onChange={onChange}
    onBlur={onBlur}
    extensions={extensions}
    // 기본 light/dark 테마 대신 위의 editorTheme만 쓴다
    theme="none"
    height="100%"
    placeholder="본문을 markdown으로 입력하세요"
    basicSetup={{
      // 글쓰기라 코드 에디터용 기능은 끈다 (줄 번호 · 접기 · 현재 줄 강조 · 자동완성)
      lineNumbers: false,
      foldGutter: false,
      highlightActiveLine: false,
      highlightActiveLineGutter: false,
      autocompletion: false,
    }}
    className="h-full"
  />
);

export default MarkdownEditor;
