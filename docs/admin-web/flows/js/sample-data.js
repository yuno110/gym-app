/* 가상 예시 자료. 사람·센터·번호는 모두 지어낸 것이다. 시안의 서버 조회 시각은 2027-01-12 (화) 19:20으로 고정한다. */
"use strict";
const Sample = (() => {
  const TODAY = "2027-01-12";
  const HOME = "c2";   /* 최고 관리자와 코치가 일하는 센터 */

  /* log: 이번에 둘러보며 바꾼 일(승인, 등록, 회수, 취소, 개설, 폐강, 예약 규칙, 코치, 센터 등). 주소의 log를 조작 도구가 넣어 준다. 아래 자료는 이것을 반영해 돌려준다.
     한 건 = {t: 종류, …바뀐 값, by: 한 사람의 역할, cn: 그때 있던 센터, why: 앱 관리자가 적은 사유}
     here: 지금 보는 센터. 센터 업무는 그 센터에서 바꾼 것만 반영한다 */
  const state = { log: [], here: HOME };
  let own = {};
  const mine = () => (own.log === state.log && own.here === state.here ? own.list : (own = { log: state.log, here: state.here, list: state.log.filter(x => !x.cn || x.cn === state.here) }).list);
  const NOW_TEXT = `${TODAY} 19:20`;

  const dayName = iso => "일월화수목금토"[new Date(iso + "T00:00:00Z").getUTCDay()];
  /* 9999년을 넘으면 빈 값 */
  const addDays = (iso, n) => { const d = new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5); return d.getUTCFullYear() > 9999 ? "" : d.toISOString().slice(0, 10); };
  const dayLabel = iso => `${iso} (${dayName(iso)})`;
  const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

  /* 센터: 이름, 주소, 정지, 최고 관리자 발급 */
  const baseCenters = [
    ["c1", "가상 강변 필라테스", "가상시 강변구 예시로 1", false, true],
    ["c2", "가상 바디밸런스 필라테스 앤 요가 스튜디오 중앙역점", "가상시 중앙구 예시대로 123, 예시빌딩 4층 401호", false, true],
    ["c3", "가상 새벽 요가", "가상시 북구 예시로 20", false, true],
    ["c4", "가상 새벽 요가", "가상시 남구 예시로 35, 2층", false, true],
    ["c5", "가상 온 필라테스", "가상시 동구 예시로 48", true, true],
    ["c6", "가상 움직임 연구소", "가상시 서구 예시로 7, 3층", false, false],
    ["c7", "가상 하루 요가", "가상시 중앙구 예시로 66", false, true],
    ["c8", "가상 힐링 스트레칭", "가상시 북구 예시로 90, 지하 1층", false, true]
  ].map(([id, name, address, suspended, issued]) => ({
    id, name, address, suspended, issued, phone: "02-0000-0000",
    hours: "평일 07:00~22:00, 토요일 09:00~14:00",
    intro: "소규모 그룹 수업과 개인 수업을 함께 운영하는 가상 센터예요.",
    headId: !issued ? null : id === HOME ? "example-head" : "example-head-" + id
  }));
  /* 센터 생성·수정·정지·복구와 최고 관리자 계정 생성을 반영한 센터 목록 */
  function centersNow() {
    const made = state.log.filter(x => x.t === "centerNew").map(x => ({ id: x.c, suspended: false, issued: false, headId: null, ...x.v }));
    const apply = { suspend: () => ({ suspended: true }), resume: () => ({ suspended: false }), centerEdit: x => x.v, headIssue: x => ({ issued: true, headId: x.a }) };
    return baseCenters.concat(made).map(c => state.log.reduce((now, x) => (apply[x.t] && x.c === c.id ? { ...now, ...apply[x.t](x) } : now), c));
  }
  const hereCenter = () => centersNow().find(c => c.id === state.here) || centersNow().find(c => c.id === HOME);
  /* 최고 관리자가 아직 없던 센터와 새로 만든 센터에는 회원·수업·코치가 없다 */
  const fresh = () => !baseCenters.some(c => c.id === state.here && c.issued);
  const kept = list => (fresh() ? [] : list);

  /* 회원: 이름순. status는 active(등록됨)·disconnected(연결 끊김)·withdrawn(탈퇴 회원) */
  const members = [
    ["m1", "강예시", "010-0000-0101", "1990-01-15", "여", "active"],
    ["m2", "김가상", "010-0000-0102", "1988-03-12", "남", "active"],
    ["m3", "김가상", "010-0000-0103", "1995-07-02", "여", "active"],
    ["m4", "노샘플", "010-0000-0104", "1994-11-30", "남", "disconnected"],
    ["m13", "문예제", "010-0000-0108", "1979-05-19", "여", "withdrawn"],
    ["m5", "서보기", "010-0000-0105", "1985-05-21", "여", "active"],
    ["m6", "알렉산드라 마리아 가상로바", "010-0000-0106", "1993-09-08", "여", "active"],
    ["m7", "이샘플", "010-0000-0107", "1997-02-14", "여", "active"],
    ["m8", "정보기", "010-0000-0108", "1989-12-03", "남", "withdrawn"],
    ["m9", "최가상", "010-0000-0109", "2000-06-25", "남", "active"],
    ["m10", "한예제", "010-0000-0110", "1991-08-17", "여", "active"],
    ["m11", "허보기", "010-0000-0111", "1986-04-09", "남", "active"],
    ["m12", "황보샘플", "010-0000-0112", "1998-10-28", "여", "active"]
  ].map(([id, name, phone, birth, sex, status]) => ({ id, name, phone, birth, sex, status }));
  /* 승인 대기 신청: 신청 시각순. mode는 서버가 정한 승인 경로다
     new 새 회원 · reconnect 연결이 끊긴 같은 회원 · restore 번호가 같은 탈퇴 회원 기록이 있음 */
  const joinRequests = [
    { id: "j1", name: "노샘플", phone: "010-0000-0104", birth: "1994-11-30", sex: "남", at: "2027-01-10 (일) 18:02", mode: "reconnect", candidates: ["m4"] },
    { id: "j2", name: "오예시", phone: "010-0000-0201", birth: "2001-03-08", sex: "여", at: "2027-01-11 (월) 21:14", mode: "new", candidates: [] },
    { id: "j3", name: "정보기", phone: "010-0000-0108", birth: "1989-12-03", sex: "남", at: "2027-01-12 (화) 08:37", mode: "restore", candidates: ["m8", "m13"] }
  ];
  const requests = () => kept(joinRequests).filter(j => !mine().some(x => (x.t === "approve" || x.t === "reject") && x.j === j.id));
  const requestOf = id => kept(joinRequests).find(j => j.id === id);
  /* 승인한 신청의 회원. 새 회원이면 목록에 한 명이 늘고, 다시 잇거나 이어 쓰면 예전 회원이 등록됨으로 바뀐다 */
  function membersNow() {
    const list = kept(members).map(m => { const x = mine().find(y => y.t === "approve" && y.m === m.id); const j = x && requestOf(x.j); return j ? { ...m, name: j.name, phone: j.phone, birth: j.birth, sex: j.sex, status: "active" } : m; });
    mine().filter(x => x.t === "approve" && !members.some(m => m.id === x.m)).forEach(x => { const j = requestOf(x.j); list.push({ id: x.m, name: j.name, phone: j.phone, birth: j.birth, sex: j.sex, status: "active" }); });
    return list.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }
  const memberOf = id => membersNow().find(m => m.id === id);
  const statusName = { active: "등록됨", disconnected: "연결 끊김", withdrawn: "탈퇴 회원" };

  /* 예약은 그 수강권의 기간 안에 있고 홀딩 기간에는 없다. 남은 횟수는 전체에서 아래 수업의 예약 수를 뺀 값이다 */
  const group10 = { id: "p1", name: "그룹 10회권", kind: "횟수제", from: "2027-01-04", to: "2027-04-03", total: 10, cancelLimit: 5, holdDays: 14, holdCount: 2, types: ["t2", "t3"] };
  const month = { name: "요가 1개월권", kind: "기간제", cancelLimit: null, holdDays: 7, holdCount: 1, types: ["t3"] };
  /* past = 이 주보다 앞선 사용 기록의 [첫 수업일, 횟수]. 한 주에 한 번씩 쓴 것으로 채운다 */
  const passes = {
    m4: [{ ...group10, id: "p3", from: "2026-09-01", to: "2026-12-07", past: ["2026-09-03", 9], adjust: 1, revoked: "2026-11-12 14:20", mark: "회수됨", holds: [{ from: "2026-10-30", to: "2026-11-05", end: "2026-11-05", status: "끝남" }] }],
    m5: [{ ...group10, to: "2027-04-10", holds: [{ from: TODAY, to: "2027-01-18", end: "2027-01-18", status: "진행 중" }] }],
    m6: [group10, { ...month, id: "p2", from: "2026-12-01", to: "2026-12-31" }],
    m8: [{ ...month, id: "p4", from: "2026-08-01", to: "2026-08-31" }],
    m11: [{ ...group10, id: "p5", from: "2026-10-20", to: "2027-01-19", past: ["2026-10-22", 5] }, { ...group10, id: "p6", from: "2027-01-20", to: "2027-04-19" }],
    m12: [], m13: [{ ...group10, id: "p7", from: "2025-03-03", to: "2025-05-31", past: ["2025-03-06", 10] }]
  };
  const daysOf = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  const changes = (t, m, p) => mine().filter(x => x.t === t && x.m === m && (!p || x.p === p));
  /* 회원의 수강권과 그 상태·한도·이력. 남은 횟수는 전체에서 사용 이력을 더하고 뺀 값이다 */
  function passesOf(id) {
    const base = passes[id] || (members.some(m => m.id === id) ? [group10] : []);
    return base.concat(changes("issue", id).map(x => x.pass)).map((p, at) => {
      const holds = (p.holds || []).concat(changes("hold", id, p.id).map(x => ({ from: x.from, to: x.to, end: x.to, status: x.from <= TODAY ? "진행 중" : "예정" })));
      const revoked = changes("revoke", id, p.id).length ? NOW_TEXT : p.revoked;
      if (revoked === NOW_TEXT) holds.forEach(h => { if (h.status === "예정") h.status = "취소됨"; if (h.status === "진행 중") { h.status = "조기 종료"; h.end = TODAY; } });
      const live = holds.filter(h => h.status !== "취소됨");
      const to = changes("hold", id, p.id).reduce((d, x) => addDays(d, daysOf(x.from, x.to)), p.to);
      const history = [];
      if (p.past) for (let i = 0; i < p.past[1]; i++) { const d = addDays(p.past[0], i * 7); history.push({ kind: "차감", at: `${addDays(d, -3)} 09:05`, delta: -1, title: "매트 베이직", when: `${dayLabel(d)} 10:00` }); }
      if (p.adjust) history.push({ kind: "센터 조정", at: "2026-11-10 11:30", delta: p.adjust });
      if (at === 0) allBookings(id).filter(b => b.status !== "대기" && !b.waited).forEach(b => {
        const use = { title: b.cls.title, when: `${dayLabel(b.cls.date)} ${b.cls.start}` };
        history.push({ kind: "차감", at: `${addDays(b.cls.date, -6)} 09:${String(10 + minutes(b.cls.start) % 47).padStart(2, "0")}`, delta: -1, ...use });
        if (b.status === "취소됨") history.push({ kind: "복구", at: NOW_TEXT, delta: 1, ...use });
      });
      const counted = p.kind === "횟수제";
      const left = counted ? p.total + history.reduce((n, h) => n + h.delta, 0) : null;
      const used = live.reduce((n, h) => n + daysOf(h.from, h.end), 0);
      return { ...p, to, left, holds, revoked, history: counted ? history.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)) : [], holdDaysLeft: p.holdDays - used, holdsLeft: p.holdCount - live.length, cancelsLeft: p.cancelLimit,
        mark: revoked ? "회수됨" : to < TODAY ? "만료" : p.from > TODAY ? "시작 전" : holds.some(h => h.status === "진행 중") ? "홀딩 중" : null };
    });
  }
  const passOf = (m, p) => passesOf(m).find(x => x.id === p);

  /* 수업 종류. createdAt은 이름이 같을 때 구별하려고 보인다 */
  const baseTypes = [{ id: "t1", name: "개인 레슨", at: "2025-02-24 13:05" }, { id: "t2", name: "그룹 필라테스", at: "2025-02-24 13:06" }, { id: "t3", name: "요가", at: "2025-09-01 10:20" }];
  const classTypes = () => kept(baseTypes).concat(mine().filter(x => x.t === "type").map(x => ({ id: x.id, name: x.name, at: NOW_TEXT })));
  const typeName = id => (classTypes().find(t => t.id === id) || {}).name || "";

  /* 예약 규칙(센터 설정). 시각은 모두 수업 시작 몇 분 전인지다. 바꾼 규칙은 그 뒤에 개설한 수업부터 쓴다 */
  const baseRules = { open: 7 * 1440, book: 30, cancel: 60, remind: 60, wait: 3 };
  const rulesIn = log => log.reduce((now, x) => (x.t === "rules" ? { ...now, ...x.v } : x.t === "centerNew" && x.c === state.here ? x.rules : now), baseRules);
  const rules = () => rulesIn(state.log.filter(x => x.t === "centerNew").concat(mine()));
  /* 때는 "2027-01-12 19:20"처럼 적는다 */
  const at = v => Date.parse(v.replace(" ", "T") + ":00Z");
  const shift = (v, min) => { const d = new Date(at(v) + min * 6e4); return isNaN(d) || d.getUTCFullYear() > 9999 ? "" : d.toISOString().slice(0, 16).replace("T", " "); };
  const gap = (from, to) => (at(to) - at(from)) / 6e4;
  const atLabel = v => `${dayLabel(v.slice(0, 10))} ${v.slice(11)}`;
  const clocksOf = (startAt, r = baseRules) => ({ opensAt: shift(startAt, -r.open), bookByAt: shift(startAt, -r.book), cancelByAt: shift(startAt, -r.cancel), remindAt: shift(startAt, -r.remind) });
  const lengthText = min => [Math.floor(min / 60) && `${Math.floor(min / 60)}시간`, (min % 60 || !min) && `${min % 60}분`].filter(Boolean).join(" ");
  /* 끝나는 때. 자정을 넘으면 날짜를 함께 적는다 */
  const endText = c => (c.endAt.slice(0, 10) === c.startAt.slice(0, 10) ? "" : c.endAt.slice(0, 10) === addDays(c.startAt.slice(0, 10), 1) ? "다음 날 " : c.endAt.slice(0, 10) + " ") + c.endAt.slice(11);

  /* 수업: 한 주(월~일). count는 확정 인원, wait는 대기 인원 */
  const baseClasses = [
    ["k1", "2027-01-11", "10:00", "매트 베이직", "t2", "박샘플", 6, 10, 0, 0],
    ["k2", "2027-01-11", "19:00", "리커버리 요가", "t3", "최보기", 9, 10, 0, 3],
    ["k3", "2027-01-12", "07:00", "모닝 리포머", "t2", "이예시", 8, 8, 0, 0],
    ["k4", "2027-01-12", "10:00", "매트 베이직", "t2", "박샘플", 5, 10, 0, 0],
    ["k5", "2027-01-12", "12:00", "점심 스트레칭", "t3", "최보기", 0, 10, 0, 0, "closed"],
    ["k6", "2027-01-12", "17:00", "강사 연습 수업", "t3", "최보기", 0, 10, 0, 0, "hidden"],
    ["k7", "2027-01-12", "19:00", "저녁 리포머 밸런스", "t2", "이예시", 8, 8, 0, 3],
    ["k8", "2027-01-12", "20:00", "체형 교정을 위한 소도구 필라테스 집중 클래스", "t2", "박샘플", 7, 8, 0, 0],
    ["k9", "2027-01-12", "21:00", "리커버리 요가", "t3", "최보기", 8, 8, 2, 3],
    ["k10", "2027-01-13", "10:00", "매트 베이직", "t2", "박샘플", 4, 10, 0, 0],
    ["k13", "2027-01-14", "10:00", "강사 연습 수업", "t3", "최보기", 0, 10, 0, 0, "hidden"],
    ["k11", "2027-01-14", "19:00", "저녁 리포머 밸런스", "t2", "이예시", 6, 8, 0, 3],
    ["k12", "2027-01-16", "10:00", "주말 매트 베이직", "t2", "박샘플", 6, 6, 1, 3]
  ].map(([id, date, start, title, typeId, coach, count, cap, wait, waitCap, flag]) => {
    const startAt = `${date} ${start}`;
    return { id, startAt, endAt: shift(startAt, 50), title, typeId, coach, count, cap, wait, waitCap, closed: flag === "closed", hidden: flag === "hidden", ...clocksOf(startAt),
      text: title.includes("리포머") ? "리포머로 균형과 코어를 다지는 수업이에요." : "처음 오신 분도 따라 하기 쉬운 수업이에요." };
  });
  /* 화면에 보일 값을 붙인다. closedNow는 이번에 둘러보며 폐강한 수업이다(예약이 취소됨으로 남는다) */
  function dress(c) {
    const closedNow = mine().some(x => x.t === "close" && x.c === c.id);
    return {
      ...c, date: c.startAt.slice(0, 10), start: c.startAt.slice(11), end: endText(c), type: typeName(c.typeId), coachLabel: c.coach ? `${c.coach} 강사` : "강사 미입력",
      closed: c.closed || closedNow, closedNow, phase: c.endAt <= NOW_TEXT ? "ended" : c.startAt <= NOW_TEXT ? "live" : "before",
      opens: atLabel(c.opensAt), bookBy: atLabel(c.bookByAt), cancelBy: atLabel(c.cancelByAt), remind: atLabel(c.remindAt), cancelClosed: c.cancelByAt <= NOW_TEXT
    };
  }
  /* 지금의 수업 목록. 개설·수정·폐강한 것을 반영하고 시작 시각순으로 돌려준다 */
  let dressed = {};
  function classes() {
    if (dressed.log !== mine()) {
      const made = state.log.filter(x => x.t === "centerNew");
      const opened = mine().map((x, i) => {
        if (x.t !== "open") return null;
        const r = rulesIn(made.concat(mine().slice(0, i)));
        return { count: 0, wait: 0, closed: false, ...clocksOf(x.c.startAt, r), ...x.c, waitCap: x.c.waitCap == null ? r.wait : x.c.waitCap };
      }).filter(Boolean);
      const list = kept(baseClasses).concat(opened).map(c => dress(mine().filter(x => x.t === "edit" && x.c === c.id).reduce((now, x) => ({ ...now, ...x.patch }), c)));
      dressed = { log: mine(), list: list.sort((a, b) => (a.startAt < b.startAt ? -1 : a.startAt > b.startAt ? 1 : 0)) };
    }
    return dressed.list;
  }
  /* 수업의 상태에 맞는 흐름 4의 상태 id */
  const viewOf = c => c.closed ? "closed" : c.hidden ? "hidden" : c.phase === "before" ? (c.count >= c.cap ? "full" : "before") : c.phase;
  const classOf = id => classes().find(c => c.id === id);

  /* 수업 템플릿. minutes는 소요 시간, waitCap이 null이면 개설할 때의 센터 설정을 쓴다. 이름순으로 돌려준다 */
  const baseTemplates = [
    { id: "g1", name: "모닝 리포머 50분", typeId: "t2", title: "모닝 리포머", text: "리포머로 균형과 코어를 다지는 수업이에요.", coach: "이예시", minutes: 50, cap: 8, waitCap: null, hidden: false },
    { id: "g2", name: "저녁 리포머 밸런스", typeId: "t2", title: "저녁 리포머 밸런스", text: "리포머로 균형과 코어를 다지는 수업이에요.", coach: "이예시", minutes: 50, cap: 8, waitCap: 3, hidden: false },
    { id: "g3", name: "저녁 요가 60분", typeId: "t3", title: "리커버리 요가", text: "처음 오신 분도 따라 하기 쉬운 수업이에요.", coach: "", minutes: 60, cap: 10, waitCap: 3, hidden: false },
    { id: "g4", name: "강사 연습", typeId: "t3", title: "강사 연습 수업", text: "", coach: "최보기", minutes: 50, cap: 10, waitCap: 0, hidden: true },
    { id: "g5", name: "체형 교정 소도구 집중 클래스 80분", typeId: "t2", title: "체형 교정을 위한 소도구 필라테스 집중 클래스", text: "소도구로 어깨와 골반의 균형을 잡는 수업이에요.\n편한 옷과 미끄럼 방지 양말을 준비해 주세요.", coach: "박샘플", minutes: 80, cap: 8, waitCap: null, hidden: false }
  ];
  function templates() {
    const gone = id => mine().some(x => x.t === "tplDel" && x.id === id);
    const latest = p => (mine().filter(x => x.t === "tplEdit" && x.id === p.id).pop() || { v: p }).v;
    return kept(baseTemplates).concat(mine().filter(x => x.t === "tplNew").map(x => ({ id: x.id, ...x.v }))).filter(p => !gone(p.id)).map(p => ({ ...latest(p), id: p.id })).map(p => ({ ...p, type: typeName(p.typeId) })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1));
  }
  const templateOf = id => templates().find(p => p.id === id);

  /* 공지: 고정 공지가 먼저, 그 안에서 최신순 */
  const baseNotices = [
    { id: "n1", pinned: true, at: "2026-12-01 10:00", title: "센터 이용 안내", body: "수업 시작 10분 전까지 와 주세요.\n\n- 탈의실과 물품 보관함은 입구 왼쪽에 있어요.\n- 미끄럼 방지 양말을 꼭 신어 주세요.\n- 휴대폰은 무음으로 바꿔 주세요.\n\n궁금한 점은 안내 데스크에 물어봐 주세요." },
    { id: "n2", pinned: false, at: "2027-01-11 11:30", title: "설 연휴 휴무 안내", body: "2027-02-06 (토)부터 2027-02-09 (화)까지 쉬어요.\n2027-02-10 (수)부터 평소처럼 운영해요.\n\n즐거운 명절 보내세요." },
    { id: "n3", pinned: false, at: "2027-01-08 15:10", title: "토요일 오전 매트 수업이 새로 열려요", body: "토요일 오전 10시에 주말 매트 베이직 수업을 시작해요.\n처음 오신 분도 따라 하기 쉬운 수업이에요." },
    { id: "n4", pinned: false, at: "2027-01-04 09:00", title: "새해를 맞아 물품 보관함을 정리해요. 두고 가신 물건이 있으면 1월 31일까지 찾아가 주세요", body: "이름이 적혀 있지 않은 물건은 안내 데스크에 모아 두었어요.\n2027-01-31 (일)까지 찾아가 주세요." }
  ];
  const noticeGone = id => mine().some(x => x.t === "noticeDel" && x.id === id);
  function notices() {
    const latest = n => ({ ...n, ...(mine().filter(x => x.t === "noticeEdit" && x.id === n.id).pop() || {}).v });
    return kept(baseNotices).concat(mine().filter(x => x.t === "notice").map(x => x.n)).filter(n => !noticeGone(n.id)).map(latest).sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }
  const noticeOf = id => notices().find(n => n.id === id);

  /* 명단: 서버가 준 순서(예약 순) 그대로. 출석 값은 present·absent·null(확인 전) */
  const order = ["m7", "m2", "m1", "m9", "m6", "m3", "m10", "m5", "m11"];
  const HOLD_FROM = TODAY;   /* m5(서보기)의 홀딩 시작일. 이날부터 예약이 없다 */
  const checked = { k7: ["present", "present", "absent", "present"], k3: ["present", "present", "present", "absent", "present", "present", "present", null], k4: ["present", "present", "present", "present", "absent"], k1: ["present", "present", "present", "present", "present", "absent"], k2: ["present", "present", "present", "present", "present", "present", "present", "present", "absent"] };
  /* 대리 취소했거나, 회수한 수강권으로 한 시작 전 예약이면 취소된 것이다 */
  const cancelledBy = (id, cls) => mine().some(x => (x.t === "cancel" && x.b === `${cls.id}-${id}`) || (x.t === "revoke" && x.m === id && cls.phase === "before" && x.p === ((passes[id] || [group10])[0] || {}).id));
  const seatOf = cls => order.filter(id => !(id === "m5" && cls.date >= HOLD_FROM) && !(id === "m6" && cls.id === "k12"));
  const markOf = (cls, id) => { const now = mine().filter(x => x.t === "mark" && x.b === `${cls.id}-${id}`).pop(); return now ? now.v : (checked[cls.id] || [])[seatOf(cls).indexOf(id)] || null; };
  function rosterOf(cls) {
    if (!cls || cls.closed) return { confirmed: [], waiting: [] };
    const seat = seatOf(cls);
    const confirmed = seat.slice(0, cls.count).filter(id => !cancelledBy(id, cls)).map(id => ({
      id: cls.id + "-" + id, member: members.find(m => m.id === id), mark: markOf(cls, id), fromWait: cls.id === "k7" && seat.indexOf(id) === 3
    }));
    const waitNames = cls.id === "k12" ? cancelledBy("m6", cls) ? [] : ["알렉산드라 마리아 가상로바"] : ["윤가상", "조예시"].slice(0, cls.wait);
    /* 취소 마감이 지난 대기는 끝난 것으로 본다 */
    return { confirmed, waiting: (cls.cancelClosed ? [] : waitNames).map((name, i) => ({ no: i + 1, name })) };
  }

  /* 회원의 예약. 취소한 것은 취소됨으로 남는다. 모두 첫 번째 수강권으로 예약했다 */
  function allBookings(id) {
    const rows = [];
    if (id === "m4" || id === "m8" || id === "m13") return rows;
    classes().forEach(cls => {
      if ((cls.closed && !cls.closedNow) || cls.hidden) return;
      const seat = seatOf(cls).slice(0, cls.count);
      const at = seat.indexOf(id);
      const gone = cls.closedNow || cancelledBy(id, cls);
      if (at >= 0) rows.push({ id: `${cls.id}-${id}`, cls, status: gone ? "취소됨" : "예약", mark: gone ? null : markOf(cls, id) });
      if (cls.id === "k12" && id === "m6") rows.push({ id: "k12-w", cls, status: cls.closedNow ? "대기 종료" : gone ? "취소됨" : "대기", waited: true });
    });
    return rows;
  }
  const bookingsOf = allBookings;

  /* 오늘 현황: 폐강을 뺀 오늘 수업의 예약(연인원)과, 이미 시작한 수업의 출석 */
  function today() {
    const list = classes().filter(k => k.date === TODAY && !k.closed);
    const seats = list.map(k => ({ k, people: rosterOf(k).confirmed }));
    const begun = seats.filter(x => x.k.phase !== "before").flatMap(x => x.people);
    const count = v => begun.filter(p => p.mark === v).length;
    return { classes: { total: list.length, hidden: list.filter(k => k.hidden).length, cancelled: classes().filter(k => k.date === TODAY && k.closed).length },
      bookings: { confirmed: seats.reduce((n, x) => n + x.people.length, 0), waiting: list.filter(k => !k.cancelClosed).reduce((n, k) => n + rosterOf(k).waiting.length, 0) },
      attendance: { target: begun.length, present: count("present"), absent: count("absent"), unchecked: count(null) } };
  }

  /* 코치에게 줄 수 있는 업무 12개(명세의 차례)와 선행 권한. start는 새 계정에 처음 골라 두는 것 */
  const PERMS = [
    { id: "schedule", name: "수업 일정 조회", group: "수업", start: true }, { id: "roster", name: "수업 참석자 명단 조회", group: "수업", start: true, needs: ["schedule"] }, { id: "attendance", name: "출석 체크", group: "수업", start: true, needs: ["schedule", "roster"] },
    { id: "classManage", name: "수업 관리", group: "수업", needs: ["schedule"] },
    { id: "member", name: "회원 조회", group: "회원과 예약" }, { id: "join", name: "회원 등록 신청 관리", group: "회원과 예약", needs: ["member"] }, { id: "booking", name: "예약 관리", group: "회원과 예약", needs: ["member"] },
    { id: "pass", name: "수강권 조회", group: "수강권과 이력", needs: ["member"] }, { id: "passManage", name: "수강권 관리", group: "수강권과 이력", needs: ["member", "pass"] }, { id: "history", name: "관리자 활동 이력 조회", group: "수강권과 이력", needs: ["member", "pass"] },
    { id: "notice", name: "공지 조회", group: "공지", start: true }, { id: "noticeManage", name: "공지 관리", group: "공지", needs: ["notice"] }
  ];
  const START = PERMS.filter(p => p.start).map(p => p.id);
  const inOrder = ids => PERMS.map(p => p.id).filter(id => ids.includes(id));
  const permNames = ids => inOrder(ids).map(id => PERMS.find(p => p.id === id).name);

  /* 코치: 아이디순. example-coach가 조작판의 코치 역할이다 */
  const baseCoaches = [
    { id: "example-coach", active: true, perms: inOrder([...START, "member"]) },
    { id: "example-coach-2", active: true, perms: inOrder([...START, "classManage"]) },
    { id: "example-coach-3", active: false, perms: START },
    { id: "example-coach-4", active: true, perms: inOrder([...START, "member", "join", "pass", "passManage", "booking", "history"]) }
  ];
  function coaches() {
    const made = mine().filter(x => x.t === "coachNew").map(x => ({ id: x.a, active: true, perms: x.perms }));
    const apply = { coachPerms: x => ({ perms: x.perms }), coachOff: () => ({ active: false }), coachOn: x => ({ active: true, perms: x.perms }) };
    return kept(baseCoaches).concat(made).map(c => mine().reduce((now, x) => (apply[x.t] && x.a === c.id ? { ...now, ...apply[x.t](x) } : now), c)).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  const coachOf = id => coaches().find(c => c.id === id);
  /* 최고 관리자와 앱 관리자 계정: 아이디순 */
  const accounts = () => centersNow().filter(c => c.issued).map(c => ({ id: c.headId, role: "head", center: c })).concat(["example-admin", "example-admin-2"].map(id => ({ id, role: "app" }))).sort((a, b) => (a.id < b.id ? -1 : 1));
  /* 아이디는 모든 센터를 통틀어 하나뿐이다 */
  const loginTaken = id => accounts().some(a => a.id === id) || baseCoaches.some(c => c.id === id) || state.log.some(x => x.t === "coachNew" && x.a === id);

  /* 처리 이력에서 고를 수 있는 행위 36개. 이름은 서버 계약의 행위표와 같다 */
  const OPS = [
    ["센터", ["센터 생성", "센터 기본 정보 수정", "센터 정지", "센터 복구", "예약 규칙 변경"]],
    ["직원 계정", ["최고 관리자 최초 발급", "최고 관리자 비밀번호 초기화", "코치 계정 발급", "코치 권한 변경", "코치 비밀번호 초기화", "코치 비활성화", "코치 재활성화"]],
    ["신청·회원", ["등록 신청 승인", "등록 신청 거절", "회원 센터 연결 해제"]],
    ["수업", ["수업 종류 등록", "수업 개설", "수업 수정", "수업 정원 변경", "수업 폐강"]],
    ["수강권·홀딩", ["수강권 등록", "수강권 회수", "수강권 종료일 변경", "수강권 횟수 조정", "대신 홀딩 신청", "홀딩 대리 취소"]],
    ["예약·출석", ["대리 예약", "예약 대리 취소", "대기 대리 취소", "출석 입력·정정"]],
    ["공지", ["공지 등록", "공지 수정", "공지 삭제"]],
    ["수업 템플릿", ["수업 템플릿 등록", "수업 템플릿 수정", "수업 템플릿 삭제"]]
  ];
  const TEMP_OPS = ["공지 수정", "공지 삭제"];   /* 화면에서 확인받기 전인 이름 */
  const TARGET = { center: "센터", account: "직원 계정", application: "등록 신청", member: "회원", pass: "수강권", hold: "홀딩", classType: "수업 종류", class: "수업", booking: "예약", announcement: "공지", classTemplate: "수업 템플릿" };
  const MARK_NAME = { present: "출석", absent: "결석" };
  const toCenter = c => ({ type: "center", label: c.name });
  const toAccount = id => ({ type: "account", label: id, id });
  const toClass = id => { const c = classOf(id); return { type: "class", id, label: `${c.title}, ${dayLabel(c.date)} ${c.start}` }; };
  /* 이름은 처리할 때가 아니라 지금의 것이다. 지운 공지와 템플릿은 등록·수정·삭제한 기록 모두에 이름과 식별자가 없다 */
  const toNotice = id => { const n = noticeOf(id); return { type: "announcement", ...(n ? { id, label: n.title } : {}) }; };
  const toTemplate = id => { const t = templateOf(id); return { type: "classTemplate", ...(t ? { id, label: t.name } : {}) }; };
  const toBooking = b => { const at = b.lastIndexOf("-"); return { type: "booking", member: b.slice(at + 1), target: { ...toClass(b.slice(0, at)), type: "booking" } }; };
  const toPass = (m, p) => ({ type: "pass", id: p, label: (passOf(m, p) || {}).name });
  /* 앱 관리자가 사유를 적은 처리의 전후 값: [이름, 바꾸기 전, 바꾼 뒤] */
  const RESET = [["다음 로그인 때 비밀번호 변경", "필요 없음", "필요"]];
  const permChange = (before, after) => [["권한", permNames(before).join(", ") || "없음", permNames(after).join(", ") || "없음"]];

  /* 그 센터에서 전부터 있던 처리 */
  function oldActivities(c) {
    const list = [];
    const add = (at, role, by, op, target, more) => list.push({ at, role, by, op, target, ...more });
    const app = (at, op, target, more) => add(at, "app", null, op, target, more);
    if (baseCenters.some(b => b.id === c.id)) app(c.id === "c6" ? "2027-01-06 14:03" : "2025-02-24 10:30", "센터 생성", toCenter(c));
    if (fresh()) return list;
    app("2025-02-24 11:00", "최고 관리자 최초 발급", toAccount(c.headId));
    if (c.id === "c5") app("2027-01-11 18:45", "센터 정지", toCenter(c), { reason: "시설 점검", changes: [["상태", "운영 중", "정지"]] });
    const head = (at, op, target, more) => add(at, "head", c.headId, op, target, more);
    baseTypes.forEach(t => head(t.at, "수업 종류 등록", { type: "classType", label: t.name }));
    ["m1", "m2", "m3", "m5", "m6", "m7", "m9", "m10"].forEach((m, i) => head(`2027-01-04 08:1${i}`, "수강권 등록", toPass(m, "p1"), { member: m }));
    [["m4", "p3", "2026-09-01 10:02"], ["m11", "p5", "2026-10-20 08:30"], ["m6", "p2", "2026-12-01 09:00"], ["m11", "p6", "2027-01-10 14:10"]].forEach(([m, p, when]) => head(when, "수강권 등록", toPass(m, p), { member: m }));
    head("2026-11-10 11:30", "수강권 횟수 조정", toPass("m4", "p3"), { member: "m4" });
    head("2026-11-12 14:20", "수강권 회수", toPass("m4", "p3"), { member: "m4" });
    baseClasses.forEach((k, i) => head(k.id === "k12" ? "2027-01-08 15:02" : k.id === "k13" ? "2027-01-06 17:20" : `2027-01-02 11:${String(10 + i)}`, "수업 개설", toClass(k.id)));
    head("2026-12-28 09:40", "예약 규칙 변경", toCenter(c));
    baseNotices.forEach(n => head(n.at, "공지 등록", toNotice(n.id)));
    app("2027-01-12 09:51", "공지 수정", toNotice("n2"));
    [["2027-01-07 10:20", "공지 등록"], ["2027-01-07 10:42", "공지 수정"]].forEach(([when, op]) => head(when, op, { type: "announcement" }));   /* 아래에서 지운 공지 */
    app("2027-01-12 09:53", "공지 삭제", { type: "announcement" });
    baseTemplates.forEach((t, i) => head(`2025-09-02 14:0${i}`, "수업 템플릿 등록", toTemplate(t.id)));
    head("2027-01-09 17:05", "수업 템플릿 삭제", { type: "classTemplate" });
    add("2027-01-10 21:30", "coach", "example-coach-2", "수업 템플릿 수정", toTemplate("g5"));
    head("2027-01-10 20:12", "수업 수정", toClass("k8"));
    head("2027-01-11 16:30", "수업 폐강", toClass("k5"));
    head("2026-12-31 18:00", "코치 비활성화", toAccount("example-coach-3"));
    head("2027-01-07 13:30", "코치 계정 발급", toAccount("example-coach-4"));
    app("2027-01-08 15:40", "코치 권한 변경", toAccount("example-coach-2"), { reason: "수업 개설 담당으로 바뀜", changes: permChange(START, inOrder([...START, "classManage"])) });
    app("2027-01-12 11:20", "코치 비밀번호 초기화", toAccount("example-coach-2"), { reason: "비밀번호를 잊었다고 전화로 요청함", changes: RESET });
    add("2027-01-12 10:05", "coach", "example-coach-4", "등록 신청 승인", { type: "application" });
    add("2027-01-09 12:11", "coach", "example-coach-4", "등록 신청 거절", { type: "application" });
    Object.entries(checked).forEach(([k, marks]) => {
      const cls = classOf(k);
      marks.forEach((v, i) => { if (v) add(shift(`${baseClasses.find(b => b.id === k).startAt}`, 2 + i), "coach", k === "k3" || k === "k7" ? "example-coach" : "example-coach-2", "출석 입력·정정", { ...toClass(cls.id), type: "booking" }, { member: seatOf(cls)[i] }); });
    });
    return list;
  }

  /* 둘러보며 바꾼 일 한 건을 이력으로. 전후 값은 그 앞뒤의 자료를 다시 읽어 만든다 */
  function newActivity(x, i, c) {
    const during = (n, fn) => { const all = state.log; state.log = all.slice(0, n); try { return fn(); } finally { state.log = all; } };
    const around = (name, fn) => [name, during(i, fn), during(i + 1, fn)];
    const uses = (m, p) => around("남은 횟수", () => { const v = passOf(m, p); return v.left == null ? "무제한" : v.left + "회"; });
    const why = (name, target, changes, more) => [name, target, { ...more, ...(x.by === "app" && x.why && !x.other ? { reason: x.why, changes } : {}) }];
    const made = {
      centerNew: () => ["센터 생성", toCenter(c)], centerEdit: () => ["센터 기본 정보 수정", toCenter(c)],
      suspend: () => why("센터 정지", toCenter(c), [["상태", "운영 중", "정지"]]), resume: () => why("센터 복구", toCenter(c), [["상태", "정지", "운영 중"]]),
      headIssue: () => ["최고 관리자 최초 발급", toAccount(x.a)], headReset: () => why("최고 관리자 비밀번호 초기화", toAccount(x.a), RESET),
      coachNew: () => ["코치 계정 발급", toAccount(x.a)], coachReset: () => why("코치 비밀번호 초기화", toAccount(x.a), RESET), coachOff: () => why("코치 비활성화", toAccount(x.a), [["상태", "활성", "비활성"]]),
      coachPerms: () => why("코치 권한 변경", toAccount(x.a), permChange(during(i, () => coachOf(x.a).perms), x.perms)), coachOn: () => why("코치 재활성화", toAccount(x.a), permChange(during(i, () => coachOf(x.a).perms), x.perms)),
      approve: () => ["등록 신청 승인", { type: "application" }], reject: () => ["등록 신청 거절", { type: "application" }],
      type: () => ["수업 종류 등록", { type: "classType", label: x.name }], open: () => ["수업 개설", toClass(x.c.id)], edit: () => ["수업 수정", toClass(x.c)],
      close: () => why("수업 폐강", toClass(x.c), [["상태", "개설됨", "폐강"], around("확정 예약", () => rosterOf(classOf(x.c)).confirmed.length + "명"), around("대기", () => rosterOf(classOf(x.c)).waiting.length + "명")]),
      issue: () => ["수강권 등록", toPass(x.m, x.pass.id), { member: x.m }], revoke: () => why("수강권 회수", toPass(x.m, x.p), [around("회수 시각", () => passOf(x.m, x.p).revoked || "없음"), uses(x.m, x.p)], { member: x.m }),
      rules: () => ["예약 규칙 변경", toCenter(c)], notice: () => ["공지 등록", toNotice(x.n.id)], noticeEdit: () => ["공지 수정", toNotice(x.id)], noticeDel: () => ["공지 삭제", toNotice(x.id)],
      tplNew: () => ["수업 템플릿 등록", toTemplate(x.id)], tplEdit: () => ["수업 템플릿 수정", toTemplate(x.id)], tplDel: () => ["수업 템플릿 삭제", toTemplate(x.id)],
      hold: () => ["대신 홀딩 신청", { ...toPass(x.m, x.p), type: "hold" }, { member: x.m }],
      cancel: () => { const b = toBooking(x.b); const first = passesOf(b.member)[0]; return why("예약 대리 취소", b.target, [["상태", "예약", "취소됨"]].concat(first && first.total ? [uses(b.member, first.id)] : []), { member: b.member }); },
      mark: () => { const b = toBooking(x.b); const before = during(i, () => markOf(classOf(b.target.id), b.member)); return before ? why("출석 입력·정정", b.target, [["출석", MARK_NAME[before], MARK_NAME[x.v]]], { member: b.member }) : ["출석 입력·정정", b.target, { member: b.member }]; }
    }[x.t];
    if (!made || x.own) return null;   /* own: 회원이 앱에서 직접 한 일은 처리 이력에 없다 */
    const [op, target, more] = made();
    /* other: 그사이 다른 사람이 한 일. app이면 앱 관리자가 한 것이다. 최고 관리자가 보고 있었으면 그 코치가, 아니면 최고 관리자가 한 것으로 적는다 */
    const role = x.other === "app" ? "app" : x.other ? (x.by === "head" ? "coach" : "head") : x.by || "head";
    return { at: NOW_TEXT, role, by: role === "app" ? null : role === "head" ? c.headId : x.other || "example-coach", op, target, ...more };
  }
  const CENTER_WIDE = ["centerNew", "centerEdit", "suspend", "resume", "headIssue", "headReset"];
  /* 지금 보는 센터의 처리 이력. 최신순 */
  function activities(old = true) {
    const c = hereCenter();
    const news = state.log.map((x, i) => ((CENTER_WIDE.includes(x.t) ? x.c === c.id : !x.cn || x.cn === c.id) ? { id: "n" + i, ...newActivity(x, i, c) } : {})).filter(x => x.op).reverse();
    return news.concat((old ? oldActivities(c) : []).map((x, i) => ({ id: "o" + i, ...x })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)))
      .map(x => ({ ...x, center: c, memberName: x.member ? (memberOf(x.member) || {}).name : null }));
  }
  /* 앱 관리자가 모든 센터에서 한 일. 센터마다 같은 예시(코치 등)는 한 번만 센다 */
  function adminActivities() {
    const { here } = state;
    try { return centersNow().flatMap(c => { state.here = c.id; return activities().filter(x => x.role === "app" && (c.id === HOME || x.id[0] === "n" || x.target.type === "center" || x.op.startsWith("최고"))); }).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)); } finally { state.here = here; }
  }

  return {
    get log() { return state.log; }, set log(v) { state.log = v; }, get mine() { return mine(); }, get here() { return state.here; }, set here(id) { state.here = id || HOME; },
    get center() { return hereCenter(); }, get centers() { return centersNow(); }, get rules() { return rules(); }, get coaches() { return coaches(); }, get accounts() { return accounts(); }, get activities() { return activities(); }, adminActivities,
    PERMS, START, OPS, TEMP_OPS, TARGET, inOrder, permNames, coachOf, loginTaken,
    get members() { return membersNow(); }, get classTypes() { return classTypes(); }, get classes() { return classes(); }, get templates() { return templates(); }, get notices() { return notices(); },
    TODAY, NOW_TEXT, memberOf, statusName, requests, requestOf, passesOf, passOf, daysOf, typeName, classOf, templateOf, noticeOf, noticeGone, shift, gap, atLabel, lengthText, viewOf, rosterOf, bookingsOf, today, dayLabel, addDays, dayName
  };
})();
