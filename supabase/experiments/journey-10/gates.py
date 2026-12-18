"""로컬 T21. 다른 센터와 취소 접수의 커밋을 각각 지연한다."""
from multi10 import fixture,c,db,common,check,rid,run_local

def gate(pool,commit):
    l,_,p,call,submit,execute,enter=fixture(pool)
    start=common.count
    a=enter(0,"book_class")
    b=enter(1,"join_waitlist")
    u,s=db(f"""select m.auth_user_id,s.id from app.members m join auth.sessions s on s.user_id=m.auth_user_id
      join app.center_members cm on cm.member_id=m.id join app.bookings b on b.center_member_id=cm.id
      where b.id='{a}' order by s.id limit 1""").split("|")
    key=rid()
    # C2의 실제 마감 접수도 같은 기간에 미커밋 상태로 유지한다.
    other=pool.submit(db,f"""begin;
      grant gym_op_center_jobs to postgres with inherit false,set true;
      set local role gym_op_center_jobs;
      select private.expire_waits('{common.ids["C2"]}')->>'state';
      select pg_advisory_xact_lock(75071,18);
      select pg_sleep(5);
      rollback;""")
    common.wait("select exists(select from pg_locks where classid=75071 and objid=18 and granted)")
    db(f"update app.classes set cancel_closes_at=clock_timestamp()+interval '1.5 seconds' where id='{l}'")
    cancel=pool.submit(db,f"""begin;
      set local request.jwt.claims='{{"role":"authenticated","sub":"{u}","session_id":"{s}"}}';
      set local role authenticated;
      select api.cancel_booking('{a}','{key}')#>>'{{data,command_id}}';
      select pg_advisory_xact_lock(75071,19);
      select pg_sleep(3.5);
      {"commit" if commit else "rollback"};""")
    common.wait("select exists(select from pg_locks where classid=75071 and objid=19 and granted)")
    common.wait(f"select clock_timestamp()>=cancel_closes_at from app.classes where id='{l}'")
    later=submit(1,"cancel_wait",booking_id=b)
    check("커밋 전 관찰",execute(1,later)["data"]["state"]=="PENDING")
    q=cancel.result()
    check("타 센터 실제 접수",other.result()=="ACCEPTED")
    check("커밋 분기",bool(q) and db(f"select exists(select from private.pending_commands where id='{q}')")==("t" if commit else "f"))
    if commit:
        check("뒤 요청 차단",execute(1,later)["data"]["state"]=="PENDING")
        common.finish(q)
    check("옛 대기 취소 거절",execute(1,later)["error"]["code"]=="STATE_CHANGED")
    if not commit:
        expiry=common.op("center_jobs",f"private.expire_waits('{c}')->>'command_id'")
        common.finish(expiry)
    target="confirmed" if commit else "expired"
    check("승격 또는 마감",db(f"select status='{target}' from app.bookings where id='{b}'")=="t")
    check("차감·복구",db(f"""select count(*)={2 if commit else 0} from app.pass_ledger
      where (booking_id='{a}' and kind='refund') or (booking_id='{b}' and kind='debit')""")=="t")
    print("커밋" if commit else "접수 롤백",common.count-start)

if __name__=="__main__":
    for commit in (True,False):
        run_local(lambda pool:gate(pool,commit))
