"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSessionClient } from "@/lib/supabase/session-client";
import { isAdmin } from "@/lib/dal";

// Google 로그인 시작. Supabase가 만들어 준 Google 로그인 주소로 보낸다.
// 로그인이 끝나면 Google → Supabase(/auth/v1/callback) → 우리 /auth/callback 순서로 돌아온다.
export async function signInWithGoogle() {
  const supabase = await createSessionClient();

  // 요청이 들어온 주소(localhost든 배포 도메인이든)로 돌아오게 해서 환경별 설정 없이 동작하게 한다.
  // 이 주소는 Supabase의 Redirect URLs 허용 목록에 있어야 한다.
  const origin = (await headers()).get("origin");

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback?next=/admin`,
    },
  });

  if (error || !data.url) {
    redirect("/admin?error=signin");
  }

  redirect(data.url);
}

// 정적 페이지(글 페이지)에서 어드민 전용 버튼을 보여줄지 브라우저가 물어볼 때 쓴다.
// 페이지가 세션을 읽으면 요청마다 렌더링되는 동적 페이지가 되므로, 페이지는 정적으로 두고 버튼만 따로 확인한다.
// 화면에서 숨기는 용도일 뿐 방어선이 아니다 — 실제 쓰기 액션은 각자 verifyAdmin()을 다시 호출한다.
// 서버 액션은 쿠키를 쓸 수 있어서, 여기서 만료된 토큰이 갱신돼도 새 쿠키가 정상적으로 저장된다 (proxy matcher 추가 불필요).
export async function checkIsAdmin(): Promise<boolean> {
  return isAdmin();
}

export async function signOut() {
  const supabase = await createSessionClient();

  await supabase.auth.signOut();
  redirect("/admin");
}
