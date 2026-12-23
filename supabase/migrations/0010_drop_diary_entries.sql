-- 짧은 일기 기능 삭제 (2026-12-23 블로그 개편).
-- 배경: 글을 홈페이지에서 직접 쓰는 방식으로 개편하면서 짧은 일기 페이지(/diary)와 관련 코드를 없앴다.
-- 0009_diary_entries.sql은 히스토리로 남겨두고, 이 파일에서 테이블을 지운다.

-- 테이블을 지우면 거기에 딸린 인덱스(diary_entries_created_at_id_idx), RLS 정책, GRANT도 함께 사라진다.
-- if exists를 쓰지 않는다: 테이블이 없으면 에러가 나서, 잘못된 프로젝트에 실행했거나 이미 실행했다는 걸 바로 알 수 있다.
-- 되돌릴 수 없다 — 남길 데이터는 실행 전에 Table Editor에서 CSV로 받아둔다.
drop table public.diary_entries;
