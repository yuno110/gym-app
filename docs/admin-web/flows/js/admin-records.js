/* 앱 관리자 본인의 로그인 기록과 활동 기록(계정 메뉴). 서버의 행위 이름을 화면 이름으로 옮긴 표와 예시 기록이 있다.
   활동 기록은 요청 하나가 한 줄이다. 화면 하나가 여러 가지를 읽으면 같은 때의 줄이 이어진다. */
"use strict";
const AdminRecords = (() => {
  /* 로그인 기록 15가지. 서버 이름은 LoginEventOperation */
  const LOGIN = {
    login_password: "비밀번호 입력", otp_qr: "등록 QR 받기", otp_enroll: "인증 앱 첫 등록", login_otp: "번호 확인(로그인)", login_lock: "로그인 잠김",
    replace_start: "기기 교체 시작", replace_confirm: "기기 교체 완료", replace_cancel: "기기 교체 취소", replace_lock: "기기 교체 잠김",
    password_check: "현재 비밀번호 확인", password_check_lock: "비밀번호 확인 잠김", password_change: "비밀번호 변경", logout: "로그아웃",
    server_recover: "서버에서 비밀번호 복구", server_reset_otp: "서버에서 인증 앱 초기화"
  };
  /* 활동 기록 가운데 조회 23가지. 변경 34가지는 처리 이력과 같은 이름(Sample.OPS)을 쓴다. 서버 이름은 AppActivityOperation */
  const VIEW = {
    list_staff_centers: "전체 센터 목록 보기", get_platform_center: "센터 상세 보기", list_staff_accounts: "관리자 계정 목록 보기", get_staff_account: "관리자 계정 상세 보기",
    list_coaches: "코치 목록 보기", get_coach: "코치 상세 보기", list_staff_history: "직원 계정 이력 보기", list_activities: "센터 활동 이력 보기", get_activity: "센터 활동 상세 보기",
    list_join_requests: "등록 신청 목록 보기", count_join_requests: "승인 대기 건수 보기", list_link_candidates: "연결할 회원 후보 보기", get_approved_link: "승인한 회원 연결 보기",
    query_members: "회원 검색", get_center_member: "회원 상세 보기", list_class_types: "수업 종류 보기", list_admin_classes: "수업 일정 보기", get_class_roster: "수업 명단 보기", get_today_summary: "오늘 현황 보기",
    list_center_announcements: "공지 목록 보기", get_center_announcement: "공지 상세 보기", get_center_settings: "예약 규칙 보기", list_class_templates: "수업 템플릿 보기"
  };
  const views = Object.values(VIEW);

  /* 예시: 화면 하나가 한꺼번에 읽는 것. 앞의 셋은 센터를 고르기 전이라 센터가 없다 */
  const CENTERS = ["list_staff_centers"], ACCOUNTS = ["list_staff_accounts"], ACCOUNT = ["get_staff_account"];
  const SCREENS = [["get_platform_center"], ["get_today_summary", "count_join_requests"], ["list_admin_classes", "count_join_requests"], ["get_class_roster", "list_admin_classes"], ["query_members", "count_join_requests"], ["get_center_member"], ["get_center_member"],
    ["list_join_requests", "count_join_requests"], ["list_link_candidates"], ["list_coaches"], ["get_coach"], ["list_activities"], ["get_activity"], ["get_activity"], ["list_center_announcements"], ["get_center_announcement"], ["list_class_templates", "list_class_types"], ["get_center_settings"]];
  /* 접속한 때, 둘러본 센터, 머문 시간(분), 로그아웃했는지 */
  const VISITS = [["2026-12-14 10:02", ["c1"], 28, true], ["2026-12-21 15:30", ["c2", "c3"], 50, false], ["2027-01-04 09:12", ["c1", "c7"], 44, true], ["2027-01-05 10:16", ["c8"], 30, true],
    ["2027-01-06 13:40", ["c1", "c4"], 56, false], ["2027-01-07 10:05", ["c7", "c8"], 52, true], ["2027-01-08 15:20", ["c1", "c2"], 50, true], ["2027-01-11 09:30", ["c3", "c1"], 54, false],
    ["2027-01-11 18:38", ["c5", "c1"], 48, true], ["2027-01-12 09:01", ["c1", "c2"], 58, true], ["2027-01-12 11:05", ["c1"], 40, true], ["2027-01-12 19:02", [], 16, false]];
  const YEAR_AGO = "2026-01-12";   /* 1년이 지난 줄은 나오지 않는다 */
  const newest = list => list.map((x, i) => ({ ...x, i })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.i - a.i));

  function work() {
    const rows = [];
    const add = (at, id, center, failed) => rows.push({ at, what: VIEW[id], view: true, failed, center });
    VISITS.forEach(([start, centers, stay], n) => {
      const from = Sample.shift(start, 1);
      add(from, CENTERS[0]);
      if (!centers.length) { add(Sample.shift(start, 4), ACCOUNTS[0]); add(Sample.shift(start, 5), ACCOUNT[0]); add(Sample.shift(start, 14), CENTERS[0]); return; }
      const each = Math.floor((stay - 6) / centers.length);
      centers.forEach((c, k) => {
        if (k) add(Sample.shift(start, 2 + k * each), CENTERS[0]);
        SCREENS.forEach((ids, i) => ids.forEach(id => add(Sample.shift(start, 3 + k * each + Math.floor(i * (each - 2) / SCREENS.length)), id, c, (n === 7 && id === "list_link_candidates") || (n === 9 && k === 1 && id === "get_class_roster"))));
      });
      if (n % 3 === 0) add(Sample.shift(start, stay - 3), ACCOUNTS[0]);
    });
    /* 만들지 못한 센터는 센터가 없다 */
    rows.push({ at: "2027-01-06 14:01", what: "센터 생성", failed: true });
    Sample.adminActivities().reverse().forEach(x => rows.push({ at: x.at, what: x.op, center: x.center.id }));
    return newest(rows.filter(r => r.at.slice(0, 10) >= YEAR_AGO));
  }

  function login() {
    const rows = [];
    const add = (at, id, failed) => rows.push({ at, what: LOGIN[id], view: true, failed });
    VISITS.forEach(([start, , stay, out], n) => {
      if (n === 3) add("2027-01-05 10:15", "login_password", true);
      add(start, "login_password");
      if (n === 0) add(start, "otp_qr");
      if (n === 8) add(start, "login_otp", true);
      add(Sample.shift(start, 1), n === 0 ? "otp_enroll" : "login_otp");
      if (n === 5) [["password_check", true], ["password_check"], ["password_change"]].forEach(([id, failed], i) => add(Sample.shift(start, 40 + i), id, failed));
      if (n === 10) [["replace_start"], ["replace_cancel"]].forEach(([id], i) => add(Sample.shift(start, 33 + i * 2), id));
      if (out) add(Sample.shift(start, stay), "logout");
    });
    return newest(rows);
  }
  return { LOGIN, VIEW, views, login, work, PAGE: 200 };
})();
