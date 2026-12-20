#!/bin/sh
# 로컬·시험 DB의 첫 기동(빈 데이터 디렉터리)에서만 실행된다(postgres 이미지의 docker-entrypoint-initdb.d).
# 앱 접속 역할 gym_app(LOGIN·NOINHERIT·NOBYPASSRLS)을 만든다. 표·함수 권한은 Flyway V1이 정한다.
# 로그인 역할과 암호는 환경 준비 단계의 일이라 마이그레이션에 두지 않는다(암호가 Flyway 파일·이력에 남지 않게).
# 관리형 DB(D6)에서는 같은 역할을 공급자의 관리 역할로 만드는 절차를 따로 정한다(재검증 필요, D6 뒤).
: "${GYM_APP_DB_PASSWORD:?GYM_APP_DB_PASSWORD 가 필요함}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$GYM_APP_DB_PASSWORD" <<'EOSQL'
create role gym_app login noinherit nobypassrls nocreaterole nocreatedb password :'app_password';
EOSQL
