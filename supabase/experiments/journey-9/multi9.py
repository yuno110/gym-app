"""로컬 회원 JWT 두 개와 관리자 SQL RPC를 사용한다. 종료 시 작업 8 실행기가 초기화한다."""
import json
from suite9 import db
from multi8 import admin, c, check, common, journey, rid, rpc, run_local

def exercise(pool):
    approved=journey(pool)
    tokens=[tok for tok,_ in approved]
    start=common.count
    lesson,kind,day=db(f"""select id,class_type_id,(starts_at at time zone 'Asia/Seoul')::date
        from app.classes where center_id='{c}' order by starts_at limit 1""").split("|")
    db(f"""begin;
      grant gym_deploy to postgres with inherit false,set true;
      set local role gym_deploy;
      grant update(capacity) on app.classes to postgres;
      reset role;
      update app.classes set capacity=1 where id='{lesson}';
      set local role gym_deploy;
      revoke update(capacity) on app.classes from postgres;
      reset role;
      grant gym_deploy to postgres with inherit false,set false;
      commit;""")
    issued=[]
    for i,tok in enumerate(tokens):
        m=approved[i][1]
        uses=3 if i==0 else 1
        request=rid()
        payload=dict(center_member_id=m,name="매트",kind="count",starts_on=day,ends_on=day,
            total_uses=uses,cancel_limit=1,hold_days_limit=0,hold_count_limit=0,class_type_ids=[kind])
        call=f"api.issue_pass('{c}','{m}','매트','count','{day}','{day}',{uses},1,0,0,array['{kind}'::uuid],'{request}')"
        lookup=f"api.get_command_result('issue_pass','{request}','{c}','{json.dumps(payload,ensure_ascii=False)}'::jsonb)"
        qs=list(pool.map(lambda _:admin(call)["data"]["command_id"],range(2)))
        first,last=db(f"""select id from private.pending_commands where center_id='{c}'
            order by received_at,arrival_vxid""").splitlines()
        check("동시 접수",set(qs)=={first,last} and first!=last)
        check("후행 대기",admin(f"api.process_command('{last}')")["data"]["state"]=="PENDING")
        check("처리 전",admin(lookup)["data"]["state"]=="PENDING" and db(
            f"select count(*) from app.passes where center_member_id='{m}'")=="0")
        check("회원 실행 거절",rpc(tok,"process_command",command_id=first)["error"]["code"]=="ACCESS_DENIED")
        if i==0:
            common.finish(first)
        else:
            check("첫 X7",admin(f"api.process_command('{first}')")["data"]["state"]=="DONE")
        p=admin(lookup)["data"]["result"]["pass_id"]
        issued.append(p)
        check("중복 효과 없음",admin(f"api.process_command('{last}')")["data"]["result"]["pass_id"]==p)
        check("독립 연결 검산",db(f"""select count(*)=1 and bool_and(p.id='{p}' and g.uses_delta={uses}
          and g.total_delta={uses} and g.cancels_delta=1 and g.holds_delta=0 and g.hold_days_delta=0
          and g.kind='issue' and p.remaining_uses={uses} and k.class_type_id='{kind}' and o.status='pending')
          from app.passes p left join app.pass_class_types k on k.pass_id=p.id
          left join app.pass_ledger g on g.pass_id=p.id left join app.notifications f on f.pass_id=p.id
          and f.event_key='pass_issued:'||g.id left join app.push_outbox o on o.notification_id=f.id
          where p.center_member_id='{m}'""")=="t")
        check("25 한 건",db(f"select count(*) from app.command_results where request_id='{request}' and result_ref='{p}'")=="1")
        card=rpc(tok,"list_classes",center_id=c,day=day)["data"][0]
        opt=rpc(tok,"get_class_options",class_id=lesson)["data"]
        check("13·14",all(opt[k]==v for k,v in card.items()) and opt["selected_pass_id"]==p and card["capacity"]==1
            and opt["action"]=="book" and not opt["cancel_closed"] and card["choices"][0]["after_booking"]==uses-1)
        base=admin(f"api.get_center_member('{c}','{m}')")["data"]["passes"][0]
        own=rpc(tok,"list_passes",center_id=c)["data"]["passes"][0]
        check("17·X5",own["pass_id"]==p and {k:v for k,v in own.items() if k!="status"}==
            {k:v for k,v in base.items() if k!="revoked_at"})
        check("16",rpc(tok,"list_my_bookings",center_id=c,from_date=day,until_date="9999-12-31")["data"]==[])
        check("18",rpc(tok,"get_pass_history",pass_id=p)["data"]==[])
        check("28",rpc(tok,"list_notifications",center_id=c)["data"][0]["pass_id"]==p)
        check("타인 거절",rpc(tokens[1-i],"get_pass_history",pass_id=p)["error"]["code"]=="ACCESS_DENIED")
    check("잔여",len(set(issued))==2 and db("select count(*) from private.pending_commands")=="0")
    print("작업 9 다중 연결",common.count-start)

if __name__=="__main__":
    run_local(exercise)
