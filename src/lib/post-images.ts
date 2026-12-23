// 글 본문 이미지 업로드 규칙. 글쓰기 화면(업로드 전 검사)과 서버 액션(src/lib/actions/post-images.ts)이 같이 쓴다.
// Storage 버킷 설정(supabase/migrations/0012_post_images_bucket.sql)과 같은 값으로 맞춘다 —
// 버킷도 같은 규칙으로 한 번 더 막으므로, 여기 검사는 알아보기 쉬운 메시지를 먼저 보여주기 위한 것이다.

export const POST_IMAGES_BUCKET = "post-images";

// 파일 하나당 10MB
export const IMAGE_MAX_SIZE = 10 * 1024 * 1024;

// 허용하는 형식 → 저장할 확장자. SVG는 스크립트를 담을 수 있어서 넣지 않는다 (0012 참고)
export const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

export const IMAGE_TYPE_MESSAGE = "이미지는 png, jpg, gif, webp만 올릴 수 있습니다.";
export const IMAGE_SIZE_MESSAGE = `이미지는 ${IMAGE_MAX_SIZE / 1024 / 1024}MB 이하만 올릴 수 있습니다.`;

// 본문(markdown)에서 이 버킷에 올린 이미지의 저장 경로를 뽑는다 (예: "2026/12/3f2a….png").
// 글을 삭제할 때 함께 지울 이미지를 찾는 데 쓴다. 다른 사이트 이미지 주소는 건드리지 않도록 이 버킷의 공개 URL만 찾는다.
// 공개 URL 형식: <SUPABASE_URL>/storage/v1/object/public/post-images/<경로>
export function extractImagePaths(body: string, supabaseUrl: string): string[] {
  const prefix = `${supabaseUrl}/storage/v1/object/public/${POST_IMAGES_BUCKET}/`;
  // 정규식 특수문자(. / 등)를 글자 그대로 찾게 이스케이프한다
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // 경로는 업로드 때 만든 형식(연/월/무작위 id.확장자)이라 영문 · 숫자 · / . - 만 들어 있다
  const pattern = new RegExp(`${escapedPrefix}([A-Za-z0-9/._-]+)`, "g");

  const paths = Array.from(body.matchAll(pattern), (match) => match[1]);
  // 같은 이미지를 본문에 여러 번 넣었어도 한 번만
  return [...new Set(paths)];
}

// 업로드 전 검사. 문제가 없으면 null
export function validateImage({ type, size }: { type: string; size: number }): string | null {
  if (!(type in IMAGE_EXTENSIONS)) return IMAGE_TYPE_MESSAGE;
  if (size > IMAGE_MAX_SIZE) return IMAGE_SIZE_MESSAGE;
  return null;
}
