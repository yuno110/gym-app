-- =====================================================================================
-- 8단계 여정 작업 6 후속: 독립 검증(불통과) 결함 D1 반영 — 센터 단일 FK 추가
--   04-table-specification.md:28 "C가 있으면 항상 center_id → centers(id)를 둔다. 단 26의 대상은 사본이다."
--   04:29 "FK는 별도 표시 외 ON DELETE RESTRICT, 참조 키 변경 전파 없음"
--   20261217164307 은 14~19 에 복합 FK(C,M)·(C,P)·(C,L)·(C,A) 만 두고 이 단일 FK 를 빠뜨렸다. 카탈로그 전수 조사
--   (center_id 열이 있는 우리 스키마의 모든 표)에서 작업 4 의 07 center_consents 도 같은 FK 가 없었다(04:192 의 DB 줄은
--   F(C,request_id)→06 CASCADE 와 F(term_id)→02 만 적지만 04:28 의 "항상"은 26 만 뺀다). 아래 7개를 더한다.
--     07 app.center_consents      center_consents_center_id_fkey
--     14 app.passes               passes_center_id_fkey
--     15 app.pass_class_types     pass_class_types_center_id_fkey
--     16 app.pass_holds           pass_holds_center_id_fkey
--     17 app.bookings             bookings_center_id_fkey
--     18 app.booking_events       booking_events_center_id_fkey
--     19 app.pass_ledger          pass_ledger_center_id_fkey
--   꼴은 작업 4 의 같은 FK 와 같다: (center_id) → app.centers (id) ON DELETE RESTRICT(갱신 전파 없음), 이름 <표>_center_id_fkey.
--   자식 쪽 색인은 더하지 않는다(04:33 "자식 쪽 추가 인덱스는 실제 조회와 삭제 비용을 보고 선정", 04:155 센터는 "이력 부모로
--   센터 보존"이라 센터 행 삭제 경로가 없다. 작업 4 의 단일 FK 들도 색인을 따로 두지 않았다).
--   07 은 06 삭제 때 CASCADE 로 함께 지워지고(04:192) 이 FK 는 센터 쪽 삭제만 막으므로 그 연쇄와 겹치지 않는다.
--   기존 행은 복합 FK 의 부모가 이미 센터 FK 를 가져 위반이 있을 수 없다. ADD CONSTRAINT 가 기존 행을 검사하므로 위반이
--   있으면 이 거래 전체가 실패한다(로컬 시드·개발 클라우드 모두 7개 표 0행 확인).
-- 이미 적용된 20261217110737·20261217164307 은 고치지 않는다(주석 포함).
-- 실행 기록: docs/backend/evidence/2026-12-18-journey-6.md 13절
--
-- 실행 주체: postgres. docs/backend/local-setup.md#migration-rules 를 따른다.
--   SET 켜기(이 파일에서 SET ROLE 로 쓰는 gym_deploy 만, 표 소유자) → 작업 → 끄기(같은 파일·같은 거래).
-- 새 역할·새 표·새 함수·새 권한·새 정책 없음.
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- [SET 켜기] 이 파일에서 SET ROLE 로 쓰는 역할만. 끝에서 끈다.
grant gym_deploy to postgres with inherit false, set true;

set role gym_deploy;
alter table app.center_consents
  add constraint center_consents_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict;
alter table app.passes
  add constraint passes_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict;
alter table app.pass_class_types
  add constraint pass_class_types_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict;
alter table app.pass_holds
  add constraint pass_holds_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict;
alter table app.bookings
  add constraint bookings_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict;
alter table app.booking_events
  add constraint booking_events_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict;
alter table app.pass_ledger
  add constraint pass_ledger_center_id_fkey foreign key (center_id) references app.centers (id) on delete restrict;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy to postgres with inherit false, set false;
