"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { deletePost, savePost, type PostStatus } from "@/lib/actions/posts";
import type { DraftSummary, EditablePost } from "@/lib/posts-admin";
import type { CategoryOption } from "@/lib/categories";
import {
  BODY_MAX_LENGTH,
  EXCERPT_MAX_LENGTH,
  RESERVED_SLUGS,
  reservedSlugMessage,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  SLUG_RULE_MESSAGE,
  slugify,
  TITLE_MAX_LENGTH,
} from "@/lib/post-rules";
import Input from "@/components/ui/input";
import Button from "@/components/ui/button";
import MarkdownEditor from "@/components/write/markdown-editor";
import PostPreview from "@/components/write/post-preview";
import DraftList from "@/components/write/draft-list";
import { useLocalBackup } from "@/components/write/use-local-backup";

// 보관본 시각 표시. 브라우저에서만 그려지는 문구라 사용자 시간대 그대로 쓴다
const backupTimeFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

type PostEditorValues = {
  title: string;
  slug: string;
  excerpt: string;
  // select 값이라 문자열. ""이면 분류 없음(uncategorized)
  categoryId: string;
  body: string;
};

// 공백만 입력한 값은 required를 통과하므로 validate로 한 번 더 막는다. 서버 액션도 trim 후 같은 검사를 한다.
const notBlank = (message: string) => (value: string) =>
  value.trim().length > 0 || message;

const STATUS_LABELS: Record<PostStatus | "new", string> = {
  new: "새 글",
  draft: "임시저장 글",
  published: "공개 중인 글",
};

// 글쓰기 폼. post가 null이면 새 글, 있으면 그 글을 수정한다.
// 실제 권한 확인은 서버 액션(savePost)의 verifyAdmin()이 다시 한다.
// post는 처음 만들어질 때의 값만 쓴다: 저장하면 updateTag로 서버가 페이지를 다시 그려 새 post가 내려오지만,
// 그걸로 폼을 덮어쓰면 입력 중인 화면(커서 · 스크롤)이 흔들리므로 무시한다.
// 다른 글로 넘어갈 때는 링크가 페이지를 새로 불러와서 이 컴포넌트가 처음부터 다시 만들어진다 (draft-list.tsx).
const PostEditor = ({
  post,
  categoryOptions,
  drafts,
}: {
  post: EditablePost | null;
  categoryOptions: CategoryOption[];
  drafts: DraftSummary[];
}) => {
  const router = useRouter();
  // RHF의 isSubmitting 대신 useTransition을 쓴다 (comment-form.tsx와 같은 이유)
  const [isPending, startTransition] = useTransition();

  // 새 글을 처음 저장하면 id가 생기고, 그 뒤 저장은 같은 글을 고친다
  const [postId, setPostId] = useState(post?.id ?? null);
  const [status, setStatus] = useState<PostStatus | null>(post?.status ?? null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  // 한 번이라도 공개한 글은 slug를 바꿀 수 없다 (서버 액션도 막는다)
  const isSlugLocked = !!post?.publishedAt;
  // slug를 직접 고치기 전까지는 제목을 따라 자동으로 채운다. 기존 글은 처음부터 자동 채우기를 하지 않는다
  const [isSlugEdited, setIsSlugEdited] = useState(post !== null);

  // 삭제 확인 중인지 (한 번 더 눌러야 삭제된다)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  // 본문에 끌어다 놓거나 붙여넣은 이미지 업로드 상태
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // 업로드 중에 저장하면 본문에 "업로드 중" 표시가 그대로 저장되므로 저장 버튼을 잠근다
  const isSaveLocked = isPending || uploadingCount > 0;

  const {
    register,
    control,
    handleSubmit,
    getValues,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitted },
  } = useForm<PostEditorValues>({
    defaultValues: {
      title: post?.title ?? "",
      slug: post?.slug ?? "",
      excerpt: post?.excerpt ?? "",
      categoryId: post?.categoryId ?? "",
      body: post?.body ?? "",
    },
  });

  // 미리보기에 넘길 현재 입력값 (입력할 때마다 갱신된다)
  const [title, body] = useWatch({ control, name: ["title", "body"] });

  // 저장 버튼을 누르기 전에 창이 닫혀도 되살릴 수 있게 브라우저에 보관한다 (1분마다 + 탭을 떠날 때)
  const { pendingBackup, markSaved, acceptBackup, discardBackup, clearBackup } =
    // 타입을 직접 적는다: getValues는 호출 형태가 여러 개라 그대로 두면 엉뚱한 타입으로 추론된다
    useLocalBackup<PostEditorValues>({
      postId: post?.id ?? null,
      getValues,
      serverUpdatedAt: post?.updatedAt ?? null,
    });

  const restoreBackup = () => {
    if (!pendingBackup) return;
    // 폼 전체를 보관본으로 바꾼다 (본문 에디터도 Controller로 연결돼 있어서 같이 바뀐다)
    reset(pendingBackup.values);
    // 불러온 slug를 제목 자동 채우기가 덮어쓰지 않게 한다
    setIsSlugEdited(true);
    acceptBackup();
  };

  const handleDelete = () => {
    if (postId === null) return;

    startTransition(async () => {
      const result = await deletePost({ id: postId });

      if (result.error) {
        setError("root.serverError", { message: result.error });
        return;
      }

      clearBackup();
      // 지운 글의 편집 화면을 떠나 새 글 화면을 처음부터 불러온다 (뒤로 가기로 지운 글에 돌아오지 않게 replace)
      window.location.replace("/write");
    });
  };

  const save = (nextStatus: PostStatus) =>
    handleSubmit((values) => {
      startTransition(async () => {
        const result = await savePost({
          id: postId,
          input: {
            title: values.title,
            slug: values.slug,
            excerpt: values.excerpt,
            body: values.body,
            categoryId: values.categoryId || null,
          },
          status: nextStatus,
        });

        if (result.error !== null) {
          // 특정 필드가 아닌 서버 에러(slug 중복 등)는 root에 둔다
          setError("root.serverError", { message: result.error });
          return;
        }

        // DB에 저장했으니 브라우저 보관본은 지운다
        markSaved(result.id);

        // 출간 · 수정하면 공개된 글로 이동한다
        if (nextStatus === "published") {
          router.push(`/${result.slug}`);
          return;
        }

        // 새 글을 처음 임시저장했으면 주소만 /write?id=로 바꾼다.
        // router로 이동하면 페이지를 다시 그려서 입력 중인 화면(커서 · 스크롤)이 초기화되므로, 주소만 바꾸는 history API를 쓴다
        if (postId === null) {
          window.history.replaceState(null, "", `/write?id=${result.id}`);
        }

        setPostId(result.id);
        setStatus(nextStatus);
        setSavedAt(new Date());
      });
    });

  const statusLabel = STATUS_LABELS[status ?? "new"];

  return (
    <main className="w-full px-5 pt-8 pb-14 sm:px-14 sm:pt-14 sm:pb-25">
      {/* Enter로 폼이 제출되지 않게 막는다 — 저장은 위쪽 버튼으로만 한다 */}
      <form onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-medium tracking-label text-primary">
            {`// WRITE · ${statusLabel}`}
            {savedAt && (
              <span className="ml-3 font-normal tracking-normal text-muted">
                {savedAt.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 저장됨
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* 공개 중인 글을 draft로 저장하면 사이트에서 내려가므로, 버튼 이름으로 그걸 알린다 */}
            {uploadingCount > 0 && (
              <span className="text-sm text-muted">이미지 {uploadingCount}개 올리는 중...</span>
            )}

            <Button
              type="button"
              variant={isSaveLocked ? "disabled" : "secondary"}
              onClick={save("draft")}
            >
              {status === "published" ? "비공개로 전환" : "임시저장"}
            </Button>

            <Button
              type="button"
              variant={isSaveLocked ? "disabled" : "primary"}
              onClick={save("published")}
            >
              {status === "published" ? "수정하기" : "출간하기"}
            </Button>
          </div>
        </div>

        {errors.root?.serverError && (
          <p className="text-sm text-accent-alt">{errors.root.serverError.message}</p>
        )}

        {/* 지난번에 저장하지 않고 닫은 내용이 브라우저에 남아 있으면 알린다 */}
        {pendingBackup && (
          <div className="flex flex-wrap items-center gap-3 border border-primary px-4 py-3 text-sm">
            <span className="text-foreground">
              저장하지 않은 내용이 있어요 ({backupTimeFormat.format(new Date(pendingBackup.savedAt))}).
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" onClick={restoreBackup} className="px-3 py-1">
                불러오기
              </Button>
              <Button type="button" variant="secondary" onClick={discardBackup} className="px-3 py-1">
                버리기
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <DraftList drafts={drafts} currentPostId={postId} />

          {/* 기존 글을 고치는 중이면 새 글로 넘어가는 링크. 페이지를 새로 불러와 빈 폼으로 시작한다 (draft-list.tsx와 같은 이유로 <a>) */}
          {postId !== null && (
            // 페이지를 새로 불러오는 게 목적이라 <Link> 대신 <a>를 쓴다
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a href="/write" className="self-start text-sm text-primary underline underline-offset-2">
              + 새 글 쓰기
            </a>
          )}
        </div>

        <Field label="제목" error={errors.title?.message}>
          <Input
            type="text"
            placeholder="제목을 입력하세요"
            maxLength={TITLE_MAX_LENGTH}
            aria-invalid={!!errors.title}
            className="text-xl font-bold"
            {...register("title", {
              required: "제목을 입력해 주세요.",
              validate: notBlank("제목을 입력해 주세요."),
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                if (isSlugEdited || isSlugLocked) return;
                // 제출을 한 번 시도한 뒤에는 slug 에러 메시지도 바로 갱신되게 한다
                setValue("slug", slugify(e.target.value), { shouldValidate: isSubmitted });
              },
            })}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="slug (주소)"
            hint={isSlugLocked ? "공개한 적이 있는 글은 slug를 바꿀 수 없습니다." : undefined}
            error={errors.slug?.message}
          >
            <Input
              type="text"
              placeholder="ui-freeze-retrospective"
              maxLength={SLUG_MAX_LENGTH}
              readOnly={isSlugLocked}
              aria-invalid={!!errors.slug}
              className={isSlugLocked ? "text-muted" : undefined}
              {...register("slug", {
                required: "slug를 입력해 주세요.",
                pattern: { value: SLUG_PATTERN, message: SLUG_RULE_MESSAGE },
                validate: (value) => !RESERVED_SLUGS.has(value) || reservedSlugMessage(value),
                onChange: () => setIsSlugEdited(true),
              })}
            />
          </Field>

          <Field label="카테고리">
            <select
              {...register("categoryId")}
              className="w-full border border-border bg-transparent px-4 py-3 text-md text-foreground outline-none transition-colors focus:border-primary"
            >
              <option value="">(분류 없음)</option>
              {categoryOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="요약 (선택 · 검색엔진 · 링크 미리보기용)" error={errors.excerpt?.message}>
          <Input
            type="text"
            placeholder="글을 한두 문장으로 소개해 주세요"
            maxLength={EXCERPT_MAX_LENGTH}
            aria-invalid={!!errors.excerpt}
            {...register("excerpt")}
          />
        </Field>

        {/* 본문: 넓은 화면에서는 왼쪽 에디터 · 오른쪽 미리보기, 좁은 화면에서는 위아래로 쌓는다.
            넓은 화면에서는 두 칸 모두 화면 높이에 맞춰 고정하고 각자 안에서 스크롤한다 */}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">본문 (markdown)</span>

          <div className="grid border border-border lg:h-[75vh] lg:grid-cols-2">
            <div className="h-[60vh] min-w-0 overflow-hidden border-b border-border lg:h-auto lg:border-r lg:border-b-0">
              <Controller
                name="body"
                control={control}
                rules={{
                  maxLength: {
                    value: BODY_MAX_LENGTH,
                    message: `본문은 ${BODY_MAX_LENGTH.toLocaleString()}자 이내로 입력해 주세요.`,
                  },
                }}
                render={({ field }) => (
                  <MarkdownEditor
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    // 새로 끌어다 놓거나 붙여넣으면 지난 실패 메시지는 지운다
                    onUploadStart={() => setUploadError(null)}
                    onUploadError={setUploadError}
                    onUploadingChange={setUploadingCount}
                  />
                )}
              />
            </div>

            <div className="min-w-0 bg-surface lg:overflow-y-auto">
              <PostPreview title={title} body={body} />
            </div>
          </div>

          {errors.body && <span className="text-xs text-accent-alt">{errors.body.message}</span>}
          {uploadError && <span className="text-xs text-accent-alt">{uploadError}</span>}
        </div>

        {/* 이미 저장된 글(임시저장 · 공개)만 지울 수 있다. 한 번 더 눌러야 삭제된다 */}
        {postId !== null && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-5">
            {isConfirmingDelete ? (
              <>
                <span className="text-sm text-accent-alt">
                  {status === "published"
                    ? "글과 댓글을 모두 삭제할까요? 되돌릴 수 없습니다."
                    : "이 글을 삭제할까요? 되돌릴 수 없습니다."}
                </span>
                <Button
                  type="button"
                  variant={isPending ? "disabled" : "secondary"}
                  onClick={handleDelete}
                  className="text-accent-alt"
                >
                  {isPending ? "삭제 중..." : "삭제"}
                </Button>
                <Button
                  type="button"
                  variant="text"
                  disabled={isPending}
                  onClick={() => setIsConfirmingDelete(false)}
                >
                  취소
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="text"
                onClick={() => setIsConfirmingDelete(true)}
                className="text-muted"
              >
                이 글 삭제
              </Button>
            )}
          </div>
        )}
      </form>
    </main>
  );
};

// 입력 칸 하나 (라벨 + 입력 + 안내 · 에러 문구)
const Field = ({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) => (
  <label className="flex flex-col gap-1.5">
    <span className="text-sm text-muted">{label}</span>
    {children}
    {hint && <span className="text-xs text-muted">{hint}</span>}
    {error && <span className="text-xs text-accent-alt">{error}</span>}
  </label>
);

export default PostEditor;
