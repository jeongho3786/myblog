"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// 입력 중인 글을 브라우저(localStorage)에 보관하는 간격
const BACKUP_INTERVAL_MS = 60 * 1000;

// 글마다 따로 보관한다. 아직 한 번도 저장하지 않은 새 글은 "new"
const storageKeyFor = (postId: string | null) => `post-backup:${postId ?? "new"}`;

export type StoredBackup<Values> = { values: Values; savedAt: string };

function readBackup<Values>(key: string): StoredBackup<Values> | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as StoredBackup<Values>) : null;
  } catch {
    // 형식이 깨졌거나 localStorage를 못 쓰는 환경이면 보관본이 없는 것으로 친다
    return null;
  }
}

// 저장 버튼을 누르기 전에 창이 닫혀도 쓰던 내용을 되살릴 수 있게, 입력값을 localStorage에 보관한다.
// - 1분마다, 그리고 탭을 닫거나 다른 탭으로 넘어갈 때 보관한다 (마지막 DB 저장 뒤 바뀐 게 있을 때만)
// - 다시 열었을 때 보관본이 DB 저장본보다 최신이면 pendingBackup으로 알려준다 → 화면에서 불러오기 / 버리기
// - DB에 저장하면(markSaved) 보관본을 지운다
export function useLocalBackup<Values>({
  postId,
  getValues,
  serverUpdatedAt,
}: {
  postId: string | null;
  // react-hook-form의 getValues — 렌더링 없이 지금 입력값을 읽는다
  getValues: () => Values;
  // DB에 마지막으로 저장된 시각. 새 글이면 null
  serverUpdatedAt: string | null;
}) {
  // 마지막으로 DB에 저장된 입력값(JSON). 이것과 같으면 보관할 필요가 없다
  const baselineRef = useRef<string | null>(null);
  // 새 글을 처음 저장하면 id가 생기므로, 보관 위치를 ref로 들고 있다가 바꾼다
  const postIdRef = useRef(postId);
  const [pendingBackup, setPendingBackup] = useState<StoredBackup<Values> | null>(null);
  // 불러올지 정하기 전에는 보관하지 않는다 — 지금 화면(DB 저장본)으로 보관본을 덮어쓰지 않게
  const isDecidingRef = useRef(false);

  useEffect(() => {
    // 처음 그려졌을 때의 입력값 = DB 저장본 (새 글이면 빈 값)
    baselineRef.current = JSON.stringify(getValues());

    const key = storageKeyFor(postIdRef.current);
    const stored = readBackup<Values>(key);
    if (!stored) return;

    const isNewerThanServer =
      serverUpdatedAt === null ||
      new Date(stored.savedAt).getTime() > new Date(serverUpdatedAt).getTime();
    const isSameAsServer = JSON.stringify(stored.values) === baselineRef.current;

    // DB에 이미 더 최신 내용이 있거나 내용이 같으면 보관본은 쓸모없다
    if (!isNewerThanServer || isSameAsServer) {
      localStorage.removeItem(key);
      return;
    }

    isDecidingRef.current = true;
    // localStorage는 서버 렌더링 때 없어서 렌더 중에 읽을 수 없다 (읽으면 hydration이 어긋난다) → effect에서 읽는다
    setPendingBackup(stored);
    // 처음 그려질 때 한 번만 확인한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const writeBackup = useCallback(() => {
    if (isDecidingRef.current || baselineRef.current === null) return;

    const key = storageKeyFor(postIdRef.current);
    const values = getValues();

    try {
      if (JSON.stringify(values) === baselineRef.current) {
        localStorage.removeItem(key);
        return;
      }

      const backup: StoredBackup<Values> = { values, savedAt: new Date().toISOString() };
      localStorage.setItem(key, JSON.stringify(backup));
    } catch (error) {
      // 용량 초과 등 — 보관은 보조 기능이라 글쓰기를 막지 않는다
      console.error("[useLocalBackup] 보관 실패", error);
    }
  }, [getValues]);

  useEffect(() => {
    const timer = setInterval(writeBackup, BACKUP_INTERVAL_MS);

    // 탭을 닫거나 다른 탭으로 넘어갈 때도 보관한다 (1분 사이에 쓴 내용을 잃지 않게)
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") writeBackup();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [writeBackup]);

  // DB에 저장했을 때 부른다. 새 글을 처음 저장했으면 savedPostId로 보관 위치를 바꾼다
  const markSaved = useCallback(
    (savedPostId: string) => {
      localStorage.removeItem(storageKeyFor(postIdRef.current));
      postIdRef.current = savedPostId;
      localStorage.removeItem(storageKeyFor(savedPostId));
      baselineRef.current = JSON.stringify(getValues());
    },
    [getValues],
  );

  // 보관본을 불러오기로 했을 때. 값은 화면이 폼에 채운다
  const acceptBackup = useCallback(() => {
    isDecidingRef.current = false;
    setPendingBackup(null);
  }, []);

  // 보관본을 버릴 때
  const discardBackup = useCallback(() => {
    localStorage.removeItem(storageKeyFor(postIdRef.current));
    isDecidingRef.current = false;
    setPendingBackup(null);
  }, []);

  // 글을 삭제했을 때 — 보관본도 지우고 더 보관하지 않는다
  const clearBackup = useCallback(() => {
    localStorage.removeItem(storageKeyFor(postIdRef.current));
    baselineRef.current = null;
  }, []);

  return { pendingBackup, markSaved, acceptBackup, discardBackup, clearBackup };
}
