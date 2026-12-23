# 블로그 렌더링 아키텍처 정리

`force-dynamic` 제거부터 Server Action, DB 글 · 글쓰기 화면까지, 논의한 내용을 작은 단위로 쪼개서 정리한 문서입니다.

> 2026-12-23 개편: 글을 MDX 파일(`src/content/posts/*.mdx`)이 아니라 Supabase `posts` 테이블에 저장하고, `/write` 화면에서 직접 쓰는 방식으로 바꿨다. 아래 내용은 모두 개편 후 기준이다. MDX 시절의 결정 과정은 [`design-concept.md`](./design-concept.md) 로그와 git 기록 참고.

---

## 1. 문제였던 부분: `force-dynamic`

`export const dynamic = "force-dynamic"`이 있으면 **요청이 올 때마다** 페이지가 처음부터 다시 렌더링됩니다.

```mermaid
flowchart LR
    subgraph before["force-dynamic 있을 때"]
        A1["사용자 요청"] --> A2["본문 렌더링"]
        A2 --> A3["getAdjacentPosts 재실행"]
        A3 --> A4["Supabase 댓글 조회"]
        A4 --> A5["다 끝나야 응답"]
    end
```

```mermaid
flowchart LR
    subgraph after["force-dynamic 제거 후"]
        B1["사용자 요청"] --> B2["미리 만든<br/>정적 HTML 응답"]
    end
```

**원래 이걸 넣은 이유**: 댓글이 새로고침해도 안 보이는 문제를 페이지 전체를 동적으로 돌려서 억지로 해결한 것 (git blame상 댓글 기능과 같은 커밋에서 추가됨). → 부작용으로 본문/이전글다음글까지 매번 재실행되어 느려짐.

---

## 2. 라우트 세그먼트 설정 옵션

| 옵션 | 역할 |
|---|---|
| `generateStaticParams` | "이 슬러그들만큼 정적 페이지를 미리 만들어라"고 Next에 알려줌 |
| `dynamicParams` (기본값 `true` 사용) | 목록에 없는 슬러그는 첫 요청 때 렌더링해서 캐시. 빌드 뒤에 공개한 글이 여기에 해당 |
| ~~`dynamicParams = false`~~ | (MDX 시절) 목록에 없는 슬러그는 즉시 404. 글이 DB로 옮겨져 빌드 뒤에도 늘어나므로 제거 |
| ~~`dynamic = "force-dynamic"`~~ | (제거됨) 매 요청마다 동적 렌더링 강제 |

없는 글 · 임시저장 글은 `getPublishedPost()`가 `null`을 돌려주고 페이지가 `notFound()`로 404를 낸다.

---

## 3. 빌드 타임: 정적 페이지가 만들어지는 순서

```mermaid
flowchart TD
    A["next build"] --> B["generateStaticParams 실행<br/>(딱 1번)"]
    B --> C["getPublishedPosts()<br/>공개 글 목록 (DB)"]
    C --> D["슬러그 배열 확정"]
    D --> E["Next가 슬러그 개수만큼<br/>PostPage를 각각 호출"]
```

- `PostPage`는 "청사진"이고, `generateStaticParams`가 준 슬러그 배열의 개수만큼 **서로 독립적으로 호출**됨
- 각 호출은 자기가 받은 슬러그 하나만 가지고 동작 (다른 슬러그와 무관)

```mermaid
flowchart LR
    P1["PostPage(slug=ui-freeze-retrospective)"] --> R1["/ui-freeze-retrospective HTML"]
    P2["PostPage(slug=두번째-글)"] --> R2["/두번째-글 HTML"]
    P3["PostPage(slug=...)"] --> R3["... HTML"]
```

- 슬러그는 `posts.slug` 컬럼 값이다. 소문자 · 숫자 · 한글 · 하이픈만 쓸 수 있다 (`0011_posts.sql`의 check, `src/lib/post-rules.ts`의 `SLUG_PATTERN`). 예시의 `두번째-글`은 가상의 글.
- 한글 슬러그는 주소에서 `%EB%91%90…`처럼 인코딩되어 올 수 있어서 페이지가 `decodeURIComponent`로 되돌린다.
- MDX 시절의 "글이 0개면 빌드 실패" 제약은 없어졌다. 변수가 들어간 `import()`를 더 이상 쓰지 않기 때문.

---

## 4. `posts.ts` 함수들의 관계

```mermaid
flowchart TD
    DB[("posts 테이블<br/>status = published")] --> getList["getPublishedPosts()<br/>목록 (본문 제외) + 캐시"]
    DB --> getOne["getPublishedPost(slug)<br/>글 하나 (본문 포함) + 캐시"]

    getList --> genParams["generateStaticParams<br/>(page.tsx)"]
    getList --> orEmpty["getPublishedPostsOrEmpty()<br/>실패 시 빈 배열"]
    orEmpty --> Sidebar["Sidebar<br/>카테고리 폴더에 글 배치 (11번)"]
    getList --> getAdjacent["getAdjacentPosts(slug)<br/>prev/next 계산"]

    getOne --> PostPage["/[slug] 페이지"]
    getAdjacent --> PostPage
```

| 함수 (`src/lib/posts.ts`) | 반환하는 것 | 비고 |
|---|---|---|
| `getPublishedPosts` | id + slug + title + categoryId + publishedAt, 공개 시각 최신순 | 본문은 무거워서 빼고 가져온다 |
| `getPublishedPostsOrEmpty` | 위와 같음, 실패하면 빈 배열 | 루트 레이아웃의 사이드바용. 여기서 에러가 나면 모든 페이지가 깨지므로 |
| `getPublishedPost` | 위 + excerpt + body | 없거나 임시저장 글이면 `null` |
| `getAdjacentPosts` | 현재 글의 prev/next | 정렬은 `getPublishedPosts`에 위임 |
| `getReadingTimeMinutes` | 500자당 1분, 최소 1분 | 메타 줄의 `N MIN READ` |
| `formatPostDate` | `published_at` → 한국 날짜 `YYYY-MM-DD` | 서버(Vercel)가 UTC라 `Asia/Seoul`을 직접 지정 |

- 읽기는 anon 클라이언트로 한다. RLS 정책이 공개(published) 글만 보여주므로 임시저장 글은 쿼리를 잘못 짜도 새지 않는다.
- 어드민 전용 조회(임시저장 글 포함)는 `src/lib/posts-admin.ts`에 따로 있다 (12번).

---

## 5. 글 조회 캐싱 (`unstable_cache`)

```mermaid
flowchart LR
    subgraph without["캐시 없을 때"]
        W1["페이지 N개 생성"] --> W2["각 생성마다<br/>글 목록 DB 조회"]
        W2 --> W3["N번 조회"]
    end
```

```mermaid
flowchart LR
    subgraph with["캐시 있을 때"]
        C1["최초 1회 호출"] --> C2["실제 조회 + 캐시 저장"]
        C3["이후 모든 호출"] --> C4["캐시된 값 재사용"]
        C2 -.-> C4
    end
```

| 함수 | 캐시 키 | 태그 |
|---|---|---|
| `getPublishedPosts` | `["published-posts"]` | `posts` |
| `getPublishedPost(slug)` | `["published-post"]` + 인자(slug) | `posts` |

- `revalidate` 생략 → 무기한 캐싱. 글을 저장 · 공개 · 비공개 전환 · 삭제하는 서버 액션이 `updateTag("posts")`로 한 번에 만료시킨다 (12번).
- 조회에 실패하면 예외를 던진다 → 실패한 결과는 캐시되지 않는다.
- ⚠️ **로컬 빌드 캐시**: `next dev`에서 글을 바꾸면 dev 쪽 캐시만 만료되고, `pnpm build`가 쓰는 `.next/cache`(fetch-cache)는 그대로 남는다. 로컬 빌드 결과에 지운 글이 나오거나 새 글이 빠지면 `.next`를 지우고 다시 빌드한다. 배포(Vercel)와는 무관하다.

---

## 6. 라우트 세그먼트 트리 (레이아웃 vs 페이지)

```mermaid
flowchart TD
    Root["RootLayout (layout.tsx)"] --> SB["Sidebar"]
    Root --> Slot["{children} 슬롯"]
    Slot --> Home["Home (/)<br/>아스키 배너 + 연락처"]
    Slot --> Post["PostPage (/[slug])"]
    Slot --> Write["/write (어드민)"]
    Slot --> Admin["/admin (어드민)"]
    Post --> Body["본문 (renderMarkdown)"]
    Post --> Actions["PostAdminActions<br/>(client, 어드민만 보임)"]
    Post --> CL["CommentList"]
    Post --> CF["CommentForm"]
```

- `Sidebar`는 `RootLayout`이 직접 렌더링하는 형제 컴포넌트, `{children}`(페이지)엔 props를 못 꽂음
- 글 페이지와 홈은 동적 API(`cookies()`, `headers()` 등)를 안 쓰기 때문에 **정적으로 굳음**
- 예외: `/admin`, `/write`는 세션(`verifyAdmin()`)을 읽어서 요청마다 렌더링된다. 정적 경로라 `/[slug]`보다 먼저 매칭되므로 이 이름들은 글 slug로 쓸 수 없다 (`RESERVED_SLUGS`: `admin`, `auth`, `write`).
- **글 페이지의 [수정] [삭제] 버튼**은 페이지를 정적으로 두기 위해 서버가 아니라 **브라우저에서** 판단한다. `PostAdminActions`가 Supabase 세션 쿠키가 있을 때만 `checkIsAdmin()` 서버 액션을 불러 어드민인지 확인하고, 방문자에게는 아무것도 그리지 않는다. 버튼은 화면 표시일 뿐이고, 실제 삭제 권한은 `deletePost`의 `verifyAdmin()`이 막는다.

---

## 7. 댓글 등록 시퀀스

```mermaid
sequenceDiagram
    participant U as 사용자
    participant F as CommentForm (client)
    participant A as createComment (Server Action)
    participant DB as Supabase
    participant P as PostPage (서버)

    U->>F: 댓글 작성 후 제출
    F->>A: createComment({postSlug, authorName, body, honeypot})
    A->>A: honeypot · 입력 검증
    A->>DB: rate limit 조회
    A->>DB: insert comment
    DB-->>A: 성공/실패
    alt 실패
        A-->>F: { error: "..." }
        F-->>U: 에러 메시지 표시
    else 성공
        A->>A: revalidatePath(/slug)
        A->>P: PostPage 세그먼트 재실행
        P->>P: getPublishedPost · getAdjacentPosts (캐시 재사용)
        P->>DB: CommentList 재조회 (최신 20개, 새 댓글 포함)
        P-->>A: 갱신된 RSC 결과
        A-->>F: 결과 + 갱신 UI (단일 왕복)
        F-->>U: 화면 일부 patch (새 댓글 반영)
    end
```

검증 · rate limit · honeypot의 세부 규칙은 [`comments-architecture.md` §5](./comments-architecture.md) 참고.

---

## 8. `revalidatePath`의 영향 범위 판단법

**규칙**: `path`(+`type`)가 가리키는 **파일 하나**가 다시 실행되고, 그 파일이 JSX로 렌더링하는 모든 것(중첩 포함)이 같이 실행됨. 위(부모 레이아웃)나 옆(다른 라우트)으로는 안 퍼짐.

```mermaid
flowchart TD
    subgraph affected["다시 실행됨"]
        PP["PostPage (page.tsx)"] --> B["본문"]
        PP --> C["CommentList"]
        PP --> D["prev/next 링크"]
    end
    subgraph untouched["영향 없음"]
        RL["RootLayout"]
        SB2["Sidebar"]
        HM["Home 페이지"]
    end
```

| 호출 | 무효화 범위 |
|---|---|
| `revalidatePath('/hello-world')` | 그 페이지 하나만 |
| `revalidatePath('/[slug]', 'page')` | 패턴에 맞는 모든 페이지 |
| `revalidatePath('/[slug]', 'layout')` | 그 세그먼트의 layout + 하위 전부 |

글 자체가 바뀔 때는 경로가 아니라 태그(`updateTag("posts")`)로 만료시킨다. 글 하나가 바뀌어도 사이드바 · 이전/다음 글 링크가 걸린 다른 페이지까지 영향을 받기 때문.

---

## 9. markdown 렌더링 — `renderMarkdown`

글 본문은 DB에 markdown 텍스트로 저장하고, `src/lib/markdown.tsx`의 `renderMarkdown(markdown)`이 React 요소로 바꾼다. **글 페이지(서버)와 글쓰기 화면의 미리보기(브라우저)가 같은 함수를 쓴다** — 미리보기에서 본 모습 그대로 글이 올라간다.

```mermaid
flowchart LR
    MD["markdown 텍스트"] --> Remark["remark-parse<br/>+ remark-gfm (표 · 체크리스트)"]
    Remark --> Rehype["remark-rehype<br/>(raw HTML 버림)"]
    Rehype --> Unwrap["rehype-unwrap-images"]
    Unwrap --> Pretty["rehype-pretty-code<br/>(one-dark-pro)"]
    Pretty --> JSX["hast-util-to-jsx-runtime<br/>+ markdown-components.tsx"]
```

| 실행 위치 | 언제 |
|---|---|
| 글 페이지 (서버) | 정적 페이지를 만들 때 한 번 (빌드, 첫 요청, 캐시 만료 뒤 재생성). 방문할 때마다 다시 파싱하지 않음 |
| 미리보기 (브라우저) | 입력이 300ms 멈출 때마다. 렌더러는 미리보기를 처음 그릴 때 `import()`로 불러온다 |

- **raw HTML은 렌더링하지 않는다.** `remark-rehype` 기본값이 본문 속 `<script>`, `<br />` 같은 태그를 버린다. 글쓴이가 어드민 한 명이라도 저장된 문자열을 그대로 HTML로 내보내지 않는 쪽을 택했다.
- 요소별 스타일(h1, p, 표, 코드블록 등)은 `src/lib/markdown-components.tsx`에 있다 ([`css-architecture.md` §5](./css-architecture.md)).
- 이미지(`![alt](url)`)는 `next/image` 대신 일반 `<img>`로 그린다. 업로드한 이미지의 가로 · 세로 크기를 미리 알 수 없어서. 주소가 빈 이미지(업로드 중 표시)는 설명 글자만 보여준다.

---

## 10. 검토했던 최적화 아이디어와 결론

| 아이디어 | 채택 | 이유 |
|---|---|---|
| 글 목록 조회에 `unstable_cache` 적용 | ✅ | 빌드 때 페이지마다 DB를 다시 조회하지 않음 (5번) |
| Server Action + `revalidatePath`로 댓글 처리 | ✅ | 정적 렌더링 유지하면서 댓글만 최신화 |
| 카테고리를 폴더 구조로 관리 | ❌ (보류) | 성능과 무관, 콘텐츠 구조 취향의 문제 |
| 카테고리를 DB(Supabase `categories`)로 관리 + `/admin` 관리 페이지 | ✅ | 중첩 폴더 지원, 이름 변경 · 이동 시 글 수정 불필요 (11번, [`category-admin-plan.md`](./category-admin-plan.md)) |
| 카테고리를 `const`로 하드코딩 | ❌ | 글 추가 때마다 수동 동기화 필요 → 유지보수 부담 |
| prev/next를 링크드리스트로 관리 | ❌ | 글 순서 바뀔 때마다 수동으로 체인 재연결 필요, 지금 정렬 방식이 이미 충분히 저렴 |
| 댓글 섹션 전체를 CSR로 전환 | ❌ | 정적 페이지의 초기 렌더링(SEO 포함) 이점을 잃음, 이미 단일 왕복으로 충분히 빠름 |
| (대안) `useOptimistic`으로 내 댓글만 즉시 반영 | ❌ (폐기) | 검토 후 계획에서 제외 (2026-09-18) |
| 글을 MDX 파일 대신 DB(`posts`)에 저장 + `/write` 글쓰기 화면 | ✅ | 배포 없이 사이트에서 바로 쓰고 고침, 임시저장 · 이미지 업로드 (2026-12-23, 12번) |
| 글 페이지의 어드민 버튼을 서버에서 판단 | ❌ | 쿠키를 읽으면 글 페이지가 동적으로 바뀜 → 브라우저에서 판단 (6번) |
| 이미지를 서버 액션으로 받아서 업로드 | ❌ | 서버 액션 본문 크기 제한 · 서버 경유 비용 → 서명된 업로드 URL로 브라우저가 Storage에 직접 올림 (12번) |
| 본문에서 빠진 이미지를 저장할 때마다 Storage에서 삭제 | ❌ | 실수로 지웠다 되돌리면 이미지가 사라짐 → 글을 삭제할 때만 정리 (12번) |

---

## 11. 카테고리 데이터 흐름

사이드바 폴더와 글 상세의 카테고리 경로는 Supabase `categories` 테이블에서 온다. 결정 사항과 작업 내역은 [`category-admin-plan.md`](./category-admin-plan.md), 어드민 로그인 구조는 [`auth-architecture.md`](./auth-architecture.md) 참고.

### 글과 폴더를 잇는 방법

- 글(`posts.category_id`)에는 **글이 바로 속한 폴더의 id 하나만** 저장한다. 글쓰기 화면에서 폴더를 고르며, 어느 깊이의 폴더든 고를 수 있다. 안 고르면 `null`.
- 상위 경로(`dev / frontend / react`)는 DB의 `parent_id`를 따라 올라가며 계산한다 → 폴더 이름 변경 · 이동 시 글은 그대로.
- 글이 들어 있는 폴더는 삭제할 수 없다 (`posts.category_id`의 `on delete restrict`, 임시저장 글 포함). `/admin`이 미리 확인해서 삭제 버튼을 숨긴다.
- 폴더의 slug는 만든 뒤 수정 불가인 영문 식별자다. MDX 시절에는 글과 폴더를 잇는 값이었지만, 지금은 글이 id로 이어지므로 연결에는 쓰이지 않는다. 화면에 보이는 건 `name`.
- 폴더를 안 고른 글, 또는 순환 등으로 트리에서 빠진 폴더에 속한 글은 **uncategorized** — 사이드바 최상위에 파일로, 메타 줄에는 카테고리 없이 표시.

### 읽기

```mermaid
flowchart TD
    DB[("categories 테이블")] --> getAll["getAllCategories()<br/>unstable_cache, 태그 categories"]
    getAll --> orEmpty["getAllCategoriesOrEmpty()<br/>실패 시 빈 배열"]
    getAll --> Admin["/admin 트리"]

    orEmpty --> build["buildCategoryTree()"]
    build --> Sidebar["Sidebar<br/>폴더 + 글 재귀 트리"]
    getPosts["getPublishedPostsOrEmpty()<br/>categoryId"] --> Sidebar

    orEmpty --> path["getCategoryPath(categoryId)"]
    path --> PostPage["/[slug] 메타 줄<br/>DEV / FRONTEND / REACT"]

    orEmpty --> options["toCategoryOptions()"]
    options --> Write["/write 카테고리 선택"]
```

| 함수 (`src/lib/categories.ts`) | 역할 |
|---|---|
| `getAllCategories` | 전체 조회 (anon 클라이언트, 읽기 공개). 태그 `categories`로 캐시, 실패하면 예외 → 캐시 안 됨 |
| `getAllCategoriesOrEmpty` | 사이드바 · 글 페이지용. 조회 실패 시 로그만 남기고 빈 배열 → 모든 글이 uncategorized로 보일 뿐 페이지는 안 깨짐 |
| `buildCategoryTree` | 평평한 배열 → 트리 (`depth` 최상위 1, 같은 부모 안은 `sort_order` → `name`). 순환에 걸린 폴더는 최상위에 닿지 않아 빠짐 |
| `getCategoryPath` | 글의 categoryId → 최상위부터의 경로. 없는 id · 순환이면 빈 배열 |
| `toCategoryOptions` | 트리 → 글쓰기 화면 select용 목록 (`상위 / 하위`처럼 경로가 붙은 이름, 트리 순서) |

- 사이드바는 루트 레이아웃에 있으므로 카테고리 조회도 **정적으로** 굳는다 (블로그 페이지는 여전히 정적).
- 같은 단계에서는 폴더 먼저, 글 나중. 글이 없는 빈 폴더도 표시한다.

### 쓰기 (`/admin`)

```mermaid
sequenceDiagram
    participant R as CategoryRow / 추가 폼 (client)
    participant A as 서버 액션 (actions/categories.ts)
    participant DB as Supabase (service role)
    participant P as /admin 페이지 (서버)

    R->>A: createCategory / renameCategory / moveCategory / reorderCategory / deleteCategory
    A->>A: verifyAdmin() — 어드민 아니면 403
    A->>DB: 최신 데이터로 검사 후 쓰기
    A->>A: updateTag("categories") — 캐시 즉시 만료
    A->>P: 현재 경로(/admin) 다시 렌더링
    P->>DB: getAllCategories() 재조회
    A-->>R: { error } + 새 트리 (단일 왕복)
```

- 모든 쓰기 액션은 맨 앞에서 `verifyAdmin()`, 쓰기는 `supabaseAdmin`(service role)으로만.
- 깊이(최대 3단계) · 순환 검사는 캐시가 아니라 **DB 최신 상태**로 한다. 자기 자신을 부모로 두는 것만 DB check 제약, 하위 폴더나 글이 있는 폴더 삭제는 `on delete restrict`가 마지막 안전장치.
- `updateTag`를 서버 액션에서 호출하면 현재 경로가 같은 응답 안에서 다시 렌더링된다. `revalidateTag(tag, "max")`는 다시 렌더링하지 않아서(stale-while-revalidate) 어드민에는 쓰지 않는다.
- 이미 만들어진 다른 페이지(글 상세 등)는 미리 다시 만들지 않고, **다음 방문 때** 새 카테고리 데이터로 다시 만들어진다.
- 실패 원인은 화면에 그대로 보여주지 않고 `console.error("[액션 이름] …")`로 서버 로그에 남긴다.

---

## 12. 글쓰기 · 저장 흐름 (`/write`)

어드민만 들어갈 수 있는 글쓰기 화면. 로그인하지 않았으면 `/admin`(로그인 화면)으로 보내고, 어드민이 아니면 403. `proxy.ts` matcher에 `/write`가 들어 있어 세션 토큰이 갱신된다 ([`auth-architecture.md`](./auth-architecture.md)).

### 화면 구성

| 부분 | 파일 | 역할 |
|---|---|---|
| 페이지 | `src/app/write/page.tsx` | `?id=`가 있으면 그 글을 불러와 수정, 없으면 새 글. 카테고리 목록 · 임시저장 글 목록을 같이 조회 |
| 폼 | `src/components/write/post-editor.tsx` | 제목 · slug · 카테고리 · 요약 · 본문 (react-hook-form). 저장 · 삭제 버튼 |
| 에디터 | `src/components/write/markdown-editor.tsx` | CodeMirror 6. 이미지 붙여넣기 · 끌어다 놓기 업로드 |
| 미리보기 | `src/components/write/post-preview.tsx` | `renderMarkdown`으로 본문을 그대로 그림 (9번) |
| 임시저장 목록 | `src/components/write/draft-list.tsx` | 임시저장 글로 이동 |
| 자동 백업 | `src/components/write/use-local-backup.ts` | 1분마다 · 탭을 벗어날 때 localStorage(`post-backup:<글 id 또는 new>`)에 백업. 다음에 열 때 [불러오기] [버리기] |

- slug는 제목을 따라 자동으로 채워지다가, 직접 고치면 멈춘다. **한 번 공개된 글은 slug를 바꿀 수 없다** (주소와 댓글이 slug로 이어지므로). 서버(`savePost`)도 같은 규칙으로 막는다.
- 처음 임시저장하면 `history.replaceState`로 주소를 `/write?id=…`로 바꾼다. 페이지를 다시 그리지 않아서 입력 중인 에디터가 그대로 남는다.

### 저장 · 삭제 (`src/lib/actions/posts.ts`)

| 액션 | 하는 일 |
|---|---|
| `savePost({ id, input, status })` | `status`가 `draft`면 임시저장, `published`면 출간 · 수정. 공개된 글을 `draft`로 저장하면 다시 비공개. `published_at`은 처음 공개할 때만 정하고 이후 유지 (다시 공개해도 원래 날짜) |
| `deletePost({ id })` | 글 → 그 글의 댓글(`post_slug`) → 다른 글에서 쓰지 않는 본문 이미지 순서로 지운다 |

- 둘 다 맨 앞에서 `verifyAdmin()`, 쓰기는 `supabaseAdmin`으로. 끝나면 `updateTag("posts")`.
- 글을 먼저 지운다: 댓글을 먼저 지웠는데 글 삭제가 실패하면 글은 남고 댓글만 사라지기 때문. 댓글 삭제가 실패하면 직접 지울 수 있게 slug를 알려주는 에러를 돌려준다.
- 이미지 정리는 실패해도 화면에 에러를 띄우지 않고 로그만 남긴다. 남은 파일은 사이트에 영향이 없다. "다른 글에서 쓰는지" 확인하는 조회가 실패하면 지우지 않는다.

### 이미지 업로드

```mermaid
sequenceDiagram
    participant E as MarkdownEditor (client)
    participant A as createImageUploadUrl (Server Action)
    participant S as Supabase Storage (post-images)

    E->>E: 붙여넣기 / 끌어다 놓기 → 검사 (png · jpg · gif · webp, 10MB)
    E->>E: 커서 위치에 ![업로드 중... 이름 #id]() 삽입
    E->>A: createImageUploadUrl({ type, size })
    A->>A: verifyAdmin() · 같은 검사
    A->>S: createSignedUploadUrl(연/월/uuid.확장자)
    A-->>E: { path, token, publicUrl }
    E->>S: uploadToSignedUrl(path, token, file) — 브라우저가 직접
    alt 성공
        E->>E: 표시를 ![이름](publicUrl)로 교체
    else 실패
        E->>E: 표시 줄 삭제 + 에러 메시지
    end
```

- 버킷 `post-images`는 공개 읽기(`0012_post_images_bucket.sql`). Storage 정책이 없어서 anon · authenticated는 직접 올리거나 목록을 볼 수 없고, 서버가 발급한 서명 토큰으로만 올릴 수 있다.
- 업로드 중에는 저장 버튼을 잠근다. 업로드 중 표시가 본문에 저장되지 않게.
- 붙여넣기 · 드롭은 에디터를 감싼 요소에서 캡처 단계로 받는다. 파일이 있을 때만 가로채고, 일반 텍스트 붙여넣기 · 텍스트 끌어 옮기기는 CodeMirror에 그대로 넘긴다.
- 본문에서 이미지를 지워도 Storage 파일은 남는다. 글을 삭제할 때만 정리한다 (10번).
