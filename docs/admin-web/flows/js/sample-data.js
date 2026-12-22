/* 가상 예시 자료. 사람·센터·번호는 모두 지어낸 것이다. 시안의 서버 조회 시각은 2027-01-12 (화) 19:20으로 고정한다. */
"use strict";
const Sample = (() => {
  const TODAY = "2027-01-12";
  const NOW = 19 * 60 + 20;
  const center = { id: "c2", name: "가상 바디밸런스 필라테스 앤 요가 스튜디오 중앙역점" };

  const dayName = iso => "일월화수목금토"[new Date(iso + "T00:00:00Z").getUTCDay()];
  const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const dayLabel = iso => `${iso} (${dayName(iso)})`;
  const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const clock = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

  /* 센터: 이름, 주소, 정지, 최고 관리자 발급 */
  const centers = [
    ["c1", "가상 강변 필라테스", "가상시 강변구 예시로 1", false, true],
    ["c2", center.name, "가상시 중앙구 예시대로 123, 예시빌딩 4층 401호", false, true],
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
    headId: id === "c2" ? "example-head" : "example-head-" + id
  }));

  /* 회원: 이름순. status는 active(등록됨)·disconnected(연결 끊김)·withdrawn(탈퇴 회원) */
  const members = [
    ["m1", "강예시", "010-0000-0101", "1990-01-15", "여", "active"],
    ["m2", "김가상", "010-0000-0102", "1988-03-12", "남", "active"],
    ["m3", "김가상", "010-0000-0103", "1995-07-02", "여", "active"],
    ["m4", "노샘플", "010-0000-0104", "1994-11-30", "남", "disconnected"],
    ["m5", "서보기", "010-0000-0105", "1985-05-21", "여", "active"],
    ["m6", "알렉산드라 마리아 가상로바", "010-0000-0106", "1993-09-08", "여", "active"],
    ["m7", "이샘플", "010-0000-0107", "1997-02-14", "여", "active"],
    ["m8", "정보기", "010-0000-0108", "1989-12-03", "남", "withdrawn"],
    ["m9", "최가상", "010-0000-0109", "2000-06-25", "남", "active"],
    ["m10", "한예제", "010-0000-0110", "1991-08-17", "여", "active"],
    ["m11", "허보기", "010-0000-0111", "1986-04-09", "남", "active"],
    ["m12", "황보샘플", "010-0000-0112", "1998-10-28", "여", "active"]
  ].map(([id, name, phone, birth, sex, status]) => ({ id, name, phone, birth, sex, status }));
  const statusName = { active: "등록됨", disconnected: "연결 끊김", withdrawn: "탈퇴 회원" };

  /* 예약은 그 수강권의 기간 안에 있고 홀딩 기간에는 없다. 남은 횟수는 전체에서 아래 수업의 예약 수를 뺀 값이다 */
  const group10 = { id: "p1", name: "그룹 10회권", kind: "횟수제", from: "2027-01-04", to: "2027-04-03", total: 10 };
  const passes = {
    m4: [{ id: "p3", name: "그룹 10회권", kind: "횟수제", from: "2026-09-01", to: "2026-11-30", left: 2, total: 10, mark: "회수됨" }],
    m5: [{ ...group10, mark: "홀딩 중" }],
    m6: [group10, { id: "p2", name: "요가 1개월권", kind: "기간제", from: "2026-12-01", to: "2026-12-31", mark: "만료" }],
    m8: [{ id: "p4", name: "요가 1개월권", kind: "기간제", from: "2026-08-01", to: "2026-08-31", mark: "만료" }],
    m11: [{ id: "p5", name: "그룹 10회권", kind: "횟수제", from: "2026-10-20", to: "2027-01-19", left: 1, total: 10 }, { id: "p6", name: "그룹 10회권", kind: "횟수제", from: "2027-01-20", to: "2027-04-19", left: 10, total: 10, mark: "시작 전" }],
    m12: []
  };
  const passesOf = id => (passes[id] || [group10]).map(p => p.id === "p1" ? { ...p, left: p.total - bookingsOf(id).filter(b => b.status === "예약").length } : p);

  /* 수업: 한 주(월~일). count는 확정 인원, wait는 대기 인원 */
  const classes = [
    ["k1", "2027-01-11", "10:00", "매트 베이직", "그룹 필라테스", "박샘플", 6, 10, 0, 0],
    ["k2", "2027-01-11", "19:00", "리커버리 요가", "요가", "최보기", 9, 10, 0, 3],
    ["k3", "2027-01-12", "07:00", "모닝 리포머", "그룹 필라테스", "이예시", 8, 8, 0, 0],
    ["k4", "2027-01-12", "10:00", "매트 베이직", "그룹 필라테스", "박샘플", 5, 10, 0, 0],
    ["k5", "2027-01-12", "12:00", "점심 스트레칭", "요가", "최보기", 0, 10, 0, 0, "closed"],
    ["k6", "2027-01-12", "17:00", "강사 연습 수업", "요가", "최보기", 0, 10, 0, 0, "hidden"],
    ["k7", "2027-01-12", "19:00", "저녁 리포머 밸런스", "그룹 필라테스", "이예시", 8, 8, 0, 3],
    ["k8", "2027-01-12", "20:00", "체형 교정을 위한 소도구 필라테스 집중 클래스", "그룹 필라테스", "박샘플", 7, 8, 0, 0],
    ["k9", "2027-01-12", "21:00", "리커버리 요가", "요가", "최보기", 8, 8, 2, 3],
    ["k10", "2027-01-13", "10:00", "매트 베이직", "그룹 필라테스", "박샘플", 4, 10, 0, 0],
    ["k13", "2027-01-14", "10:00", "강사 연습 수업", "요가", "최보기", 0, 10, 0, 0, "hidden"],
    ["k11", "2027-01-14", "19:00", "저녁 리포머 밸런스", "그룹 필라테스", "이예시", 6, 8, 0, 3],
    ["k12", "2027-01-16", "10:00", "주말 매트 베이직", "그룹 필라테스", "박샘플", 6, 6, 1, 3]
  ].map(([id, date, start, title, type, coach, count, cap, wait, waitCap, flag]) => {
    const end = clock(minutes(start) + 50);
    const done = date < TODAY || (date === TODAY && minutes(end) <= NOW);
    const begun = date < TODAY || (date === TODAY && minutes(start) <= NOW);
    return {
      id, date, start, end, title, type, coach, count, cap, wait, waitCap, closed: flag === "closed", hidden: flag === "hidden",
      phase: done ? "ended" : begun ? "live" : "before",
      opens: `${dayLabel(addDays(date, -7))} 09:00`, bookBy: `${dayLabel(date)} ${clock(minutes(start) - 30)}`,
      cancelBy: `${dayLabel(date)} ${clock(minutes(start) - 60)}`, remind: `${dayLabel(date)} ${clock(minutes(start) - 60)}`,
      cancelClosed: date < TODAY || (date === TODAY && minutes(start) - 60 <= NOW),
      text: title.includes("리포머") ? "리포머로 균형과 코어를 다지는 수업이에요." : "처음 오신 분도 따라 하기 쉬운 수업이에요."
    };
  });
  /* 수업의 상태에 맞는 흐름 4의 상태 id */
  const viewOf = c => c.closed ? "closed" : c.hidden ? "hidden" : c.phase === "before" ? (c.count >= c.cap ? "full" : "before") : c.phase;
  const classOf = id => classes.find(c => c.id === id);

  /* 명단: 서버가 준 순서(예약 순) 그대로. 출석 값은 present·absent·null(확인 전) */
  const order = ["m7", "m2", "m1", "m9", "m6", "m3", "m10", "m5", "m11"];
  const HOLD_FROM = TODAY;   /* m5(서보기)의 홀딩 시작일. 이날부터 예약이 없다 */
  const checked = { k7: ["present", "present", "absent", "present"], k3: ["present", "present", "present", "absent", "present", "present", "present", null], k4: ["present", "present", "present", "present", "absent"], k1: ["present", "present", "present", "present", "present", "absent"], k2: ["present", "present", "present", "present", "present", "present", "present", "present", "absent"] };
  function rosterOf(cls) {
    if (!cls || cls.closed) return { confirmed: [], waiting: [] };
    const seat = order.filter(id => !(id === "m5" && cls.date >= HOLD_FROM) && !(id === "m6" && cls.id === "k12"));
    const confirmed = seat.slice(0, cls.count).map((id, i) => ({
      id: cls.id + "-" + id, member: members.find(m => m.id === id), mark: (checked[cls.id] || [])[i] || null, fromWait: cls.id === "k7" && i === 3
    }));
    const waitNames = cls.id === "k12" ? ["알렉산드라 마리아 가상로바"] : ["윤가상", "조예시"].slice(0, cls.wait);
    return { confirmed, waiting: waitNames.map((name, i) => ({ no: i + 1, name })) };
  }

  /* 회원의 예약 */
  function bookingsOf(id) {
    const rows = [];
    classes.forEach(cls => {
      const at = rosterOf(cls).confirmed.find(r => r.member.id === id);
      if (at) rows.push({ id: at.id, cls, status: "예약", mark: at.mark });
      if (cls.id === "k12" && id === "m6") rows.push({ id: "k12-w", cls, status: "대기" });
    });
    return id === "m4" || id === "m8" ? [] : rows;
  }

  return { TODAY, center, centers, members, statusName, passesOf, classes, classOf, viewOf, rosterOf, bookingsOf, dayLabel, addDays, dayName };
})();
