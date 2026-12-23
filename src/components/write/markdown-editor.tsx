"use client";

import { useEffect, useRef } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { EditorView } from "@codemirror/view";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { imageAltFrom, uploadImage } from "@/components/write/upload-image";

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

type UploadCallbacks = {
  // 새로 이미지를 넣기 시작할 때 (한 번 끌어다 놓기 · 붙여넣기마다 한 번)
  onUploadStart?: () => void;
  // 업로드에 실패했을 때 보여줄 메시지
  onUploadError?: (message: string) => void;
  // 올리는 중인 이미지 개수가 바뀔 때 (0이 되면 모두 끝난 것)
  onUploadingChange?: (count: number) => void;
};

// 이미지 파일들을 pos 위치에 넣는다.
// 먼저 "업로드 중" 표시를 넣고, 각 파일이 올라가면 그 표시를 ![설명](URL)로 바꾼다.
function insertImages(
  view: EditorView,
  files: File[],
  pos: number,
  callbacksRef: { current: UploadCallbacks },
  uploadingCountRef: { current: number },
) {
  // 표시마다 짧은 무작위 id를 붙인다: 업로드 중에 위쪽에 글을 더 써서 위치가 밀려도, 이 문자열로 자리를 찾아 바꾼다
  const items = files.map((file) => ({
    file,
    alt: imageAltFrom(file),
    placeholder: `![업로드 중... ${imageAltFrom(file)} #${crypto.randomUUID().slice(0, 8)}]()`,
  }));

  // 이미지는 한 줄에 하나씩: 줄 중간이면 앞에 줄바꿈을 넣고, 끝에도 줄바꿈을 넣는다
  const isLineStart = view.state.doc.lineAt(pos).from === pos;
  const text = `${isLineStart ? "" : "\n"}${items.map((item) => item.placeholder).join("\n")}\n`;

  view.dispatch({
    changes: { from: pos, insert: text },
    // 커서를 넣은 이미지 다음 줄로 옮겨 바로 이어 쓸 수 있게 한다
    selection: { anchor: pos + text.length },
  });
  view.focus();
  callbacksRef.current.onUploadStart?.();

  const setUploadingCount = (delta: number) => {
    uploadingCountRef.current += delta;
    callbacksRef.current.onUploadingChange?.(uploadingCountRef.current);
  };

  for (const item of items) {
    setUploadingCount(1);

    uploadImage(item.file)
      .then((result) => {
        if (result.error !== null) {
          // 실패하면 표시와 그 뒤 줄바꿈을 지운다
          replacePlaceholder(view, item.placeholder, "", true);
          callbacksRef.current.onUploadError?.(`${item.file.name}: ${result.error}`);
          return;
        }

        replacePlaceholder(view, item.placeholder, `![${item.alt}](${result.url})`, false);
      })
      .catch((uploadError) => {
        console.error("[MarkdownEditor] 이미지 업로드 실패", uploadError);
        replacePlaceholder(view, item.placeholder, "", true);
        callbacksRef.current.onUploadError?.(`${item.file.name}: 이미지를 올리지 못했습니다.`);
      })
      .finally(() => setUploadingCount(-1));
  }
}

// 문서에서 placeholder를 찾아 replacement로 바꾼다.
// 업로드하는 동안 사용자가 그 줄을 지웠으면 찾지 못하므로 아무것도 하지 않는다
function replacePlaceholder(
  view: EditorView,
  placeholder: string,
  replacement: string,
  removeTrailingNewline: boolean,
) {
  // 업로드 중에 다른 글로 이동해서 에디터가 사라졌으면 건드리지 않는다
  if (!view.dom.isConnected) return;

  const doc = view.state.doc.toString();
  const from = doc.indexOf(placeholder);
  if (from === -1) return;

  let to = from + placeholder.length;
  if (removeTrailingNewline && doc[to] === "\n") to += 1;

  view.dispatch({ changes: { from, to, insert: replacement } });
}

// markdown 본문 에디터. value/onChange만 받는 제어 컴포넌트라 react-hook-form의 Controller로 연결한다.
// 이미지 파일을 끌어다 놓거나 붙여넣으면 Storage에 올리고 그 자리에 ![설명](URL)을 넣는다
const MarkdownEditor = ({
  value,
  onChange,
  onBlur,
  onUploadStart,
  onUploadError,
  onUploadingChange,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
} & UploadCallbacks) => {
  // 업로드가 끝나는 시점에 최신 콜백을 부르도록 ref로 들고 있는다
  const callbacksRef = useRef<UploadCallbacks>({ onUploadStart, onUploadError, onUploadingChange });
  const uploadingCountRef = useRef(0);
  // 에디터를 감싸는 요소와 CodeMirror 에디터 인스턴스
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  useEffect(() => {
    callbacksRef.current = { onUploadStart, onUploadError, onUploadingChange };
  });

  // 붙여넣기 · 드롭을 에디터를 감싼 요소에서 캡처 단계로 받는다.
  // 캡처 단계라 CodeMirror보다 먼저 실행되므로, 파일이 있을 때만 가로채고 나머지(일반 텍스트 붙여넣기, 텍스트 끌어 옮기기)는 그대로 넘긴다
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 클립보드에 파일(캡처 이미지 등)이 있으면 커서 위치에 올린다
    const handlePaste = (event: ClipboardEvent) => {
      const view = viewRef.current;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (!view || files.length === 0) return;

      event.preventDefault();
      event.stopPropagation();
      insertImages(view, files, view.state.selection.main.head, callbacksRef, uploadingCountRef);
    };

    // 파일을 끌어다 놓으면 놓은 위치에 올린다
    const handleDrop = (event: DragEvent) => {
      const view = viewRef.current;
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (!view || files.length === 0) return;

      event.preventDefault();
      event.stopPropagation();
      const pos =
        view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
      insertImages(view, files, pos, callbacksRef, uploadingCountRef);
    };

    container.addEventListener("paste", handlePaste, true);
    container.addEventListener("drop", handleDrop, true);
    return () => {
      container.removeEventListener("paste", handlePaste, true);
      container.removeEventListener("drop", handleDrop, true);
    };
  }, []);

  return (
    <div ref={containerRef} className="h-full">
      <CodeMirror
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        onCreateEditor={(view) => {
          viewRef.current = view;
        }}
        extensions={extensions}
        // 기본 light/dark 테마 대신 위의 editorTheme만 쓴다
        theme="none"
        height="100%"
        placeholder="본문을 markdown으로 입력하세요. 이미지는 끌어다 놓거나 붙여넣으면 올라갑니다."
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
    </div>
  );
};

export default MarkdownEditor;
