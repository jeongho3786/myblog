import { supabase } from "@/lib/supabase/client";
import { createImageUploadUrl } from "@/lib/actions/post-images";
import { POST_IMAGES_BUCKET, validateImage } from "@/lib/post-images";

// 이미지 하나를 Storage에 올리고 공개 URL을 돌려준다 (글쓰기 화면의 드래그앤드롭 · 붙여넣기).
// 1) 형식 · 크기를 먼저 검사하고  2) 서버 액션에서 서명된 업로드 토큰을 받아  3) 브라우저가 Storage에 직접 올린다.
// 3)은 공개 키(anon) 클라이언트로 하지만, 서버가 발급한 토큰이 있어야만 올라간다 (버킷에 업로드 정책이 없음, 0012 참고)
export async function uploadImage(file: File): Promise<{ url: string; error: null } | { error: string }> {
  const imageError = validateImage({ type: file.type, size: file.size });
  if (imageError) return { error: imageError };

  const issued = await createImageUploadUrl({ type: file.type, size: file.size });
  if (issued.error !== null) return { error: issued.error };

  const { error } = await supabase.storage
    .from(POST_IMAGES_BUCKET)
    .uploadToSignedUrl(issued.path, issued.token, file, { contentType: file.type });

  if (error) {
    console.error("[uploadImage] 업로드 실패", error);
    return { error: "이미지를 올리지 못했습니다." };
  }

  return { url: issued.publicUrl, error: null };
}

// markdown 이미지 설명(alt)으로 쓸 이름: 파일명에서 확장자를 빼고, markdown 문법을 깨는 글자([ ] ( ) \)는 없앤다.
// 캡처를 붙여넣으면 브라우저가 "image.png"로 넘겨줘서 "image"가 된다
export function imageAltFrom(file: File): string {
  const name = file.name.replace(/\.[^.]+$/, "").replace(/[[\]()\\]/g, "").trim();
  return name || "image";
}
