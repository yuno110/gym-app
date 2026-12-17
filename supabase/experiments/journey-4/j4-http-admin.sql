-- (로컬 HTTP 시험) 운영 실행 역할로 O3 를 부른다(-v GRANT=1|0 C= U= A=). 각 호출은 독립 거래(05:117)로 커밋된다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set role gym_op_admin;
\if :GRANT
select 'ADMIN|' || private.grant_admin(:'C', :'U', :'A');
\else
select 'ADMIN|' || private.revoke_admin(:'C', :'A');
\endif
reset role;
