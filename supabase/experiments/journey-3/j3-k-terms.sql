-- K 절 가입 거래가 쓸 현행 약관 id 를 :tsvc·:tprv 로 정한다(\ir 로 열린 거래 안에서 부른다).
-- TXT=1(클라우드: 02 행이 없음)이면 이 거래 안에서만 O1 으로 시험 약관 두 개를 게시하고(롤백 전제) 그 id 를 쓴다.
-- TXT=0(로컬)이면 시드의 현행 행을 쓴다(동시 가입 성공 시험은 두 거래가 커밋된 같은 약관을 봐야 한다).
\if :TXT
  set local role gym_op_terms;
  select private.publish_terms('00000000-0000-4000-8000-000000394002', 'service', 'gtj3-k-cur',
           'http://127.0.0.1:8790/terms/service/00000000-0000-4000-8000-000000394002.html', now() - interval '1 minute', true) \g /dev/null
  select private.publish_terms('00000000-0000-4000-8000-000000394011', 'privacy', 'gtj3-k-cur',
           'http://127.0.0.1:8790/terms/privacy/00000000-0000-4000-8000-000000394011.html', now() - interval '1 minute', true) \g /dev/null
  reset role;
\endif
select (select id from app.terms where kind = 'service' and effective_at <= clock_timestamp() order by effective_at desc limit 1) as tsvc,
       (select id from app.terms where kind = 'privacy' and effective_at <= clock_timestamp() order by effective_at desc limit 1) as tprv \gset
