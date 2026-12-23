"use server";

import { verifyAdmin } from "@/lib/dal";
import { supabaseAdmin } from "@/lib/supabase/server-client";
import { IMAGE_EXTENSIONS, POST_IMAGES_BUCKET, validateImage } from "@/lib/post-images";

type UploadUrlResult =
  | { error: string; path?: undefined; token?: undefined; publicUrl?: undefined }
  | { error: null; path: string; token: string; publicUrl: string };

// 글 본문 이미지를 올릴 서명된 업로드 URL을 발급한다.
// 흐름: 브라우저가 파일 형식 · 크기를 보내면 → 여기서 어드민 확인 · 검사 후 업로드 토큰을 발급 →
//       브라우저가 그 토큰으로 Supabase Storage에 직접 올리고, 본문에는 publicUrl을 넣는다.
// 파일 자체를 서버 액션으로 받지 않는 이유: 서버 액션 본문은 기본 1MB, Vercel 함수는 4.5MB까지라 스크린샷도 걸릴 수 있다.
// 버킷에는 업로드 정책이 없어서(0012 참고) 이 토큰 없이는 아무도 올릴 수 없다.
export async function createImageUploadUrl({
  type,
  size,
}: {
  type: string;
  size: number;
}): Promise<UploadUrlResult> {
  await verifyAdmin();

  // 버킷도 형식 · 크기를 다시 막지만, 알아보기 쉬운 메시지를 먼저 돌려준다
  const imageError = validateImage({ type, size });
  if (imageError) return { error: imageError };

  // 저장 경로: 연/월 폴더 + 무작위 이름 (예: 2026/12/3f2a….png).
  // 새 글은 처음 저장하기 전까지 글 id가 없어서 글 id 대신 날짜로 나눈다. 이름이 무작위라 같은 파일명이어도 덮어쓰지 않는다
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const path = `${now.getUTCFullYear()}/${month}/${crypto.randomUUID()}.${IMAGE_EXTENSIONS[type]}`;

  const bucket = supabaseAdmin.storage.from(POST_IMAGES_BUCKET);
  const { data, error } = await bucket.createSignedUploadUrl(path);

  if (error) {
    console.error("[createImageUploadUrl] 업로드 URL 발급 실패", error);
    return { error: "이미지를 올릴 준비를 하지 못했습니다." };
  }

  // public 버킷이라 공개 URL은 경로로 바로 만들어진다 (요청 없이 문자열만 조립)
  const { data: urlData } = bucket.getPublicUrl(path);

  return { error: null, path: data.path, token: data.token, publicUrl: urlData.publicUrl };
}
