-- 생성 파일: node terms-site/scripts/seed.mjs 로 만든다. 직접 고치지 않는다(원본은 terms-site/manifest.json).
-- 로컬 db reset 전용 시드. 02 terms 는 W manifest 의 확정 항목과 같은 값(document_url 기준 http://127.0.0.1:8790),
-- 28 app_versions 는 시험 행. 둘 다 운영 함수(O1·O4)를 운영 실행 역할로 부른다.
-- SET 은 이 거래 안에서만 켰다 끈다(06 배포 거래의 SET 과 같은 규칙).
begin;
grant gym_op_terms, gym_op_release to postgres with inherit false, set true;
set role gym_op_terms;
select private.publish_terms('042e5d4d-51ea-4faf-9a44-51f4531efe5a'::uuid, 'service', 'test-1', 'http://127.0.0.1:8790/terms/service/042e5d4d-51ea-4faf-9a44-51f4531efe5a.html', '2026-12-17T00:00:00Z'::timestamptz, true);
select private.publish_terms('0861315f-7604-4323-be10-66da2ebb1ccb'::uuid, 'privacy', 'test-1', 'http://127.0.0.1:8790/terms/privacy/0861315f-7604-4323-be10-66da2ebb1ccb.html', '2026-12-17T00:00:00Z'::timestamptz, true);
select private.publish_terms('52b48922-f281-4510-9052-34e70f50a4b9'::uuid, 'center_share', 'test-1', 'http://127.0.0.1:8790/terms/center_share/52b48922-f281-4510-9052-34e70f50a4b9.html', '2026-12-17T00:00:00Z'::timestamptz, true);
reset role;
set role gym_op_release;
select private.release_version('ios', 10, 12, 'https://example.invalid/store/ios');
select private.release_version('android', 10, 12, 'https://example.invalid/store/android');
reset role;
grant gym_op_terms, gym_op_release to postgres with inherit false, set false;
commit;
