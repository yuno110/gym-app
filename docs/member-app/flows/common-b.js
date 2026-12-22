/* ===== common-b.js 시작 =====
   흐름 시안 공통 스크립트 · B 카드형. HTML 안의 같은 구간과 글자 그대로 같다.
   순서: 이 구간 → 흐름 정의(const FLOW) → App.init(). 이동·초점·조작판 동작은 이전 공통 스크립트와 같고 마크업과 색상 테마만 다르다. */
"use strict";
const FLOWS = [["flow-1-start.html","1 시작·로그인"],["flow-2-signup.html","2 가입"],["flow-3-reset.html","3 비밀번호 찾기"],["flow-4-center.html","4 센터 없음·신청"],["flow-5-home.html","5 첫 승인 홈·전환"],["flow-6-alerts.html","6 알림 권한·내역"],["flow-7-settings.html","7 설정·회원 정보"],["flow-8-centers.html","8 센터 관리·연결 끊기"],["flow-9-exit.html","9 로그아웃·탈퇴"],["flow-10-passes.html","10 수강권 상세·홀딩"],["flow-11-notices.html","11 공지·알림 이동"],["flow-12-my.html","12 마이페이지·수업 시트"],["flow-13-booking.html","13 수업예약"],["flow-14-suspended.html","14 정지한 센터"]];
/* 색상 테마 [주소 값, 이름]. 첫 줄이 기본. 색 값은 tokens-b.css의 html[data-color] 블록에만 있고 색 동그라미도 거기서 읽는다(applyEnv의 --swatch-이름) */
const COLORS = [["teal", "청록"], ["denim", "데님"], ["pink", "핑크"]];
/* 글자 크기 [주소 값, 이름]. 앱은 휴대폰 글자 크기 설정을 120%까지만 따른다. 예전 큰 글자(text=large)는 모르는 값이라 무시한다 */
const TEXTS = [["100", "기본"], ["120", "120%"]];
/* 문구 원문은 원문 다섯 문서와 docs/member-app/copy.md다. 원문에 없는 새 시안 글은 T()로 감싼다(점선 밑줄, 조작판 목록에 모임). */
function T(s) { return '<span class="tmp">' + s + '</span>'; }
function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
let _uid = 0;
function uid(p) { _uid += 1; return (p || "u") + _uid; }

const ICON = {
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9 M19 7h1 M4 17h1 M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>',
  right: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 6l6 6-6 6"/></svg>',
  building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8a2 2 0 0 0 0 4v4a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-4a2 2 0 0 0 0-4V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" transform="translate(0 2)"/></svg>',
  bellbig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  cloudoff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 2l20 20M5.8 8.2A6 6 0 0 0 7 20h10M20.6 17.6A4.5 4.5 0 0 0 17.5 10h-1.3A6 6 0 0 0 9.6 5.3"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7.6 12.3l3 3 5.8-6.2" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tabPass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z M14 6v2 M14 11v2 M14 16v2"/></svg>',
  tabClass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M4 10h16 M8 3v4 M16 3v4"/></svg>',
  tabNotice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l6 4V6l-6 4z M17.5 9.5a4 4 0 0 1 0 5"/></svg>',
  tabMy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>'
};
const XICON = {
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
  dn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 6l6 6-6 6"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6M9 18h4"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>'
};

/* ----- 부품 도우미(디자인 시스템 7절) ----- */
function nav(o) {
  if (!o) return "";
  const e = o.esc ? " data-esc" : "";
  if (o.go) return ' data-go="' + o.go + '"' + e;
  if (o.href) return ' data-href="' + o.href + '"' + e;
  return e;
}
/* 버튼: kind primary|secondary|danger, disabled에는 사유 글, busy는 처리 중 */
function btn(label, o) {
  o = o || {};
  const kind = o.kind || "primary";
  const cls = "btn " + kind + (o.block === false ? "" : " block");
  if (o.busy) {
    return '<button type="button" class="' + cls + '" aria-disabled="true" aria-busy="true"><span class="spin" aria-hidden="true"></span>' + (o.busyLabel || "처리 중…") + '</button>';
  }
  if (o.disabled) {
    const rid = uid("r");
    return '<p class="reason" id="' + rid + '">' + o.disabled + '</p><button type="button" class="' + cls + '" aria-disabled="true" aria-describedby="' + rid + '">' + label + '</button>';
  }
  return '<button type="button" class="' + cls + '"' + nav(o) + (o.id ? ' id="' + o.id + '"' : "") + '>' + label + '</button>';
}
function textBtn(label, o) { return '<button type="button" class="textbtn"' + nav(o) + '>' + label + '</button>'; }
function iconBtn(icon, name, o) { return '<button type="button" class="icon-btn" aria-label="' + esc(name) + '"' + nav(o) + '>' + ICON[icon] + '</button>'; }
/* 버튼 둘을 반씩 나란히 */
function btnPair(a, b) { return '<div class="btn-pair">' + a + b + '</div>'; }
/* 입력 필드: label·value·type·help·error·pw(비밀번호 보기)·pick(오른쪽 버튼)·disabled·icon(왼쪽 장식 그림, 예: search) */
function field(o) {
  const id = uid("f");
  const hid = uid("h");
  const desc = [];
  let below = "";
  if (o.error) { below += '<p class="err" id="' + hid + 'e">⚠ ' + o.error + '</p>'; desc.push(hid + "e"); }
  if (o.help) { below += '<p class="help" id="' + hid + '">' + o.help + '</p>'; desc.push(hid); }
  const type = o.type || "text";
  const input = '<input class="input' + (o.cls ? " " + o.cls : "") + '" id="' + id + '" type="' + type + '"' +
    (o.value != null ? ' value="' + esc(o.value) + '"' : "") +
    (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : "") +
    (o.inputmode ? ' inputmode="' + o.inputmode + '"' : "") +
    (o.disabled ? " disabled" : "") +
    (o.error ? ' aria-invalid="true"' : "") +
    (desc.length ? ' aria-describedby="' + desc.join(" ") + '"' : "") + '>';
  let extra = "";
  if (o.pw) extra = '<button type="button" class="pick" data-pw="' + id + '" aria-pressed="false">비밀번호 보기</button>';
  if (o.pick) extra = '<button type="button" class="pick"' + nav(o.pick) + '>' + o.pick.label + '</button>';
  return '<div class="field' + (o.error ? " error" : "") + '"><label for="' + id + '">' + o.label + '</label>' +
    '<div class="input-wrap">' + (o.icon ? ICON[o.icon] : "") + input + extra + '</div>' + below + '</div>';
}
function notice(kind, title, desc) {
  const sym = kind === "warn" ? "⚠" : kind === "ok" ? "✓" : "ⓘ";
  return '<div class="notice ' + kind + '" role="status"><span class="nt"><span class="sym" aria-hidden="true">' + sym + '</span> ' +
    '<span><span class="sr">' + (kind === "warn" ? "경고: " : kind === "ok" ? "완료: " : "안내: ") + '</span>' + title + '</span></span>' + (desc ? '<span class="nd">' + desc + '</span>' : "") + '</div>';
}
/* 설명 글(제목 바로 아래) */
function lead(text) { return '<p class="lead">' + text + '</p>'; }
/* 빈 화면·조회 실패. invite는 다음 행동을 권하는 자리(강조색 그림) */
function empty(icon, title, desc, actions, invite) {
  return '<div class="empty' + (invite ? " invite" : "") + '">' + (ICON[icon] || "") + '<p class="et">' + title + '</p>' + (desc ? '<p>' + desc + '</p>' : "") + (actions ? '<div class="row-actions">' + actions + '</div>' : "") + '</div>';
}
/* 첫 조회 진행 표시. sub는 이어지는 보조 글 */
function loading(text, sub) { return '<div class="loading" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span><span>' + text + '</span>' + (sub ? '<span class="ls">' + sub + '</span>' : "") + '</div>'; }
function refreshing(text) { return '<p class="refreshing" role="status"><span class="spin" aria-hidden="true"></span>' + text + '</p>'; }
/* 동의 체크 행: on, go(바꿀 때 갈 상태), all(전체), disabled(사유) */
function check(label, o) {
  o = o || {};
  const id = uid("c");
  if (o.disabled) {
    return '<label class="check' + (o.all ? " all" : "") + '" aria-disabled="true" for="' + id + '"><input type="checkbox" id="' + id + '"' + (o.on ? " checked" : "") + ' disabled><span>' + label + '</span></label>';
  }
  return '<label class="check' + (o.on ? " on" : "") + (o.all ? " all" : "") + '" for="' + id + '"><input type="checkbox" id="' + id + '"' + (o.on ? " checked" : "") + nav(o) + '><span>' + label + '</span></label>';
}
/* 원문이 있는 필수 동의 한 줄: check와 같은 옵션에 docName(낭독 이름)·doc(원문 보기 이동). 동의 카드 card(..., "consent") 안에 둔다 */
function consentRow(label, o) {
  return '<div class="consent-row">' + check('<span class="req">필수</span> ' + label, o) +
    '<button type="button" class="pick"' + (o.disabled ? ' aria-disabled="true"' : nav(o.doc)) + ' aria-label="' + esc(o.docName) + ' 원문 보기">원문 보기</button></div>';
}
/* 비밀번호 조건. idle은 아직 아무것도 입력하지 않은 때(✕는 그대로, 경고색은 쓰지 않는다) */
function checklist(items, label, idle) {
  return '<ul class="checklist' + (idle ? " idle" : "") + '" aria-label="' + esc(label || "비밀번호 조건") + '">' + items.map(function (x) {
    return x[1] ? '<li class="ok"><span class="mk" aria-hidden="true">✓</span> ' + x[0] + '<span class="sr"> 충족</span></li>'
                : '<li class="no"><span aria-hidden="true">✕</span> ' + x[0] + '<span class="sr"> 미충족</span></li>';
  }).join("") + '</ul>';
}
function kv(pairs) { return '<dl class="kv">' + pairs.map(function (p) { return '<dt>' + p[0] + '</dt><dd>' + p[1] + '</dd>'; }).join("") + '</dl>'; }
function item(main, sub, o) {
  o = o || {};
  return '<li><button type="button" class="item"' + nav(o) + '><span class="grow"><span class="bold">' + main + '</span>' +
    (sub ? '<br><span class="muted">' + sub + '</span>' : "") + (o.extra || "") + '</span>' + (o.chip || "") + ICON.right + '</button></li>';
}
/* 단일 선택. off면 고른 값만 보이고 바꿀 수 없다(처리 중) */
function choice(name, opts, onIdx, off) {
  return '<div class="choice" role="radiogroup" aria-label="' + esc(name) + '">' + opts.map(function (t, i) {
    const id = uid("o");
    return '<label class="' + (i === onIdx ? "on" : "") + '"' + (off ? ' aria-disabled="true"' : "") + ' for="' + id + '"><input type="radio" name="' + esc(name) + '" id="' + id + '"' + (i === onIdx ? " checked" : "") + (off ? " disabled" : "") + '>' + t + '</label>';
  }).join("") + '</div>';
}

/* 인증번호 입력(가입·비밀번호 찾기·번호 변경). phone 받은 번호, code·error·lock, resend(지금 다시 받을 수 있음), go(다시 받기 이동), top(맨 위 안내), change(번호 바꾸기 이동) */
function otpForm(o) {
  return (o.top || "") + lead(o.phone + "로 보낸 인증번호 6자리를 입력해 주세요.") +
    card(field({ label: "인증번호", type: "text", inputmode: "numeric", value: o.code || "", placeholder: "000000", cls: "otp", disabled: o.lock, error: o.error || null }) +
      (o.resend ? btn("다시 받기", { kind: "secondary", go: o.go }) : '<div class="resend">' + btn("다시 받기", { kind: "secondary", block: false, disabled: '다시 받기까지 <span class="num">42</span>초' }) + '</div>'), "form") +
    (o.change ? '<div class="row-actions">' + textBtn("번호 바꾸기", o.change) + '</div>' : "");
}
/* 신청 카드: kind pending|rejected, actions 버튼 */
function requestCard(name, kind, actions) {
  return '<div class="req-head"><p class="bold">' + name + '</p>' + (kind === "pending" ? chip("승인 대기 중") : chip('<span aria-hidden="true">✕</span> 거절됨', "warn")) + '</div>' +
    (kind === "pending" ? '<p class="muted">센터에서 승인하면 이용할 수 있어요.</p>' : "") + actions;
}
/* 알림 한 줄(li): title·body·time, read, busy(읽음 처리 중), 이동(go·href). 이동도 처리도 없으면 누를 수 없는 줄 */
function alertItem(a) {
  const text = '<span class="grow"><span class="bold">' + a.title + '</span><span class="a-body">' + a.body + '</span><span class="a-meta"><span class="muted num">' + a.time + '</span>' +
    (a.busy && !a.keepMark ? "" : a.read ? '<span class="read-mark">읽음</span>' : '<span class="unread-mark">읽지 않음</span>') + '</span></span>';
  if (a.busy) return '<li><button type="button" class="item alert" aria-disabled="true" aria-busy="true">' + text + '<span class="spin" aria-hidden="true"></span><span class="sr">처리 중</span></button></li>';
  if (a.still) return '<li><div class="item alert still">' + text + '</div></li>';
  return '<li><button type="button" class="item alert"' + nav(a) + '>' + text + ICON.right + '</button></li>';
}
/* 목록 위 줄: 왼쪽 설명(없어도 됨)과 오른쪽 글자 버튼 */
function listHead(text, action) { return '<div class="list-head">' + (text ? '<p class="muted">' + text + '</p>' : "") + action + '</div>'; }

/* ----- 수강권·홀딩·설정에서 함께 쓰는 도우미 -----
   가상 정보: 오늘은 서버 한국 날짜 2027-01-10(일)·17:00. 값과 가상 응답은 docs/member-app/copy.md 7절. */
/* 같은 파일 안 상태는 data-go, 다른 흐름 파일은 data-href */
function L(file, id) { return file === FLOW.id + ".html" ? { go: id } : { href: file + "?s=" + id }; }
function xIconBtn(icon, name, o) {
  if (o && o.disabled) return '<button type="button" class="icon-btn" aria-label="' + esc(name) + '" aria-disabled="true">' + XICON[icon] + '</button>';
  return '<button type="button" class="icon-btn" aria-label="' + esc(name) + '"' + nav(o) + '>' + XICON[icon] + '</button>';
}
/* 스위치 행: on, go(바꾼 뒤 상태), disabled(사유 글 id), busy, all(전체 스위치), sub(보조 글) */
function sw(label, o) {
  o = o || {};
  const id = uid("s");
  const off = o.disabled || o.busy;
  return '<label class="switchrow' + (o.all ? " all" : "") + '" for="' + id + '"' + (o.disabled ? ' aria-disabled="true"' : "") + (o.busy ? ' aria-busy="true"' : "") + '>' +
    '<span class="grow">' + label + (o.sub ? '<br><span class="muted">' + o.sub + '</span>' : "") + '</span>' +
    (o.busy ? '<span class="spin" aria-hidden="true"></span><span class="sr">처리 중</span>' : "") +
    '<span class="swstate" aria-hidden="true">' + (o.on ? "켬" : "끔") + '</span>' +
    '<input type="checkbox" role="switch" class="sw" id="' + id + '"' + (o.on ? " checked" : "") + (off ? " disabled" : "") +
    (o.disabled ? ' aria-describedby="' + o.disabled + '"' : "") + (!off && o.go ? ' data-go="' + o.go + '"' : "") + '></label>';
}
/* 단일 선택 목록(화면 테마). 고르면 그 상태로 가고 시안 테마도 바뀐다(아래 클릭 처리) */
function themeChoice(cur) {
  const opts = [["system", "시스템 설정 따름"], ["light", "라이트"], ["dark", "다크"]];
  return '<div class="choice stack" role="radiogroup" aria-label="화면 테마">' + opts.map(function (t) {
    const id = uid("o");
    return '<label class="' + (t[0] === cur ? "on" : "") + '" for="' + id + '" data-go="theme-' + t[0] + '" data-theme-pick="' + t[0] + '"><input type="radio" name="theme-pick" id="' + id + '"' + (t[0] === cur ? " checked" : "") + '>' + t[1] + '</label>';
  }).join("") + '</div>';
}
/* 색상 고르기(화면 설정). 지금 색상은 시안의 색상 설정을 따르고, 고르면 바로 바뀐다. 색 동그라미와 이름을 함께 보인다 */
function swatch(color) { return '<span class="swatch" style="background:var(--swatch-' + color + ')" aria-hidden="true"></span>'; }
function colorChoice() {
  const cur = document.documentElement.dataset.color;
  return '<div class="choice stack" role="radiogroup" aria-label="' + "색상" + '">' + COLORS.map(function (c) {
    const id = uid("o"), on = c[0] === cur;
    return '<label class="' + (on ? "on" : "") + '" for="' + id + '" data-color-pick="' + c[0] + '"><input type="radio" name="color-pick" id="' + id + '"' + (on ? " checked" : "") + '>' + swatch(c[0]) + T(c[1]) + '</label>';
  }).join("") + '</div>';
}
/* 캡처 단계에서 잡는다(휴대폰 안 조작이 화면을 다시 그리면 누른 요소가 문서에서 빠지기 때문) */
document.addEventListener("click", function (e) {
  const t = e.target.closest ? e.target.closest("#phone [data-theme-pick], #phone [data-color-pick]") : null;
  if (!t) return;
  const k = t.dataset.themePick ? "theme" : "color", v = t.dataset.themePick || t.dataset.colorPick, o = {};
  setTimeout(function () {
    o[k] = v; o.s = document.getElementById("phone").dataset.state;
    App.set(o);
    Array.prototype.forEach.call(document.querySelectorAll('#panel input[name="' + k + '"]'), function (el) { el.checked = el.value === v; });
    const now = document.querySelector("#phone .choice [data-" + k + '-pick="' + v + '"] input');
    if (now) now.focus({ preventScroll: true });
  }, 0);
}, true);
/* 달력(2027년 1월, 1일은 금요일). day(d) → { off: true } | { sel: true } | { inrange: true } | {} 와 go */
const WD = ["일", "월", "화", "수", "목", "금", "토"];
function cal(title, day) {
  let h = '<div class="cal-head"><h3 class="h2">' + title + '</h3>' + xIconBtn("prev", "이전 달", { disabled: true }) + xIconBtn("next", "다음 달", {}) + '</div>' +
    '<div class="cal" role="group" aria-label="' + esc(title) + '">' + WD.map(function (w) { return '<span class="wd" aria-hidden="true">' + w + '</span>'; }).join("");
  for (let i = 0; i < 5; i++) h += '<span class="pad" aria-hidden="true"></span>';
  for (let d = 1; d <= 31; d++) {
    const s = day(d) || {};
    const wd = WD[(d + 4) % 7];
    const name = "1월 " + d + "일 (" + wd + ")" + (d === 10 ? ", 오늘" : "") + (s.off ? ", 고를 수 없음" : "");
    const cls = "day" + (d === 10 ? " today" : "") + (s.sel ? " sel" : "") + (s.inrange ? " inrange" : "");
    if (s.off) h += '<button type="button" class="' + cls + '" aria-label="' + esc(name) + '" aria-disabled="true">' + d + '</button>';
    else h += '<button type="button" class="' + cls + '" aria-label="' + esc(name) + '"' + (s.sel ? ' aria-pressed="true"' : "") + nav(s.go ? { go: s.go } : null) + '>' + d + '</button>';
  }
  return h + '</div>';
}
/* 횟수 링(장식). ratio는 남은 횟수 ÷ 전체 횟수 */
function ringArc(ratio) {
  return '<svg viewBox="0 0 112 112" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round" aria-hidden="true"><circle cx="56" cy="56" r="44" opacity="0.22"/>' +
    (ratio ? '<circle cx="56" cy="56" r="44" stroke-dasharray="' + (ratio * 276.46).toFixed(1) + ' 277" transform="rotate(-90 56 56)"/>' : "") + '</svg>';
}
/* 종료일까지 남은 날수(오늘 2027년 1월 10일 다음 날부터 종료일 당일까지). period는 "1월 1일 ~ 3월 31일" */
function daysLeft(period) {
  const m = period.split(" ~ ")[1].match(/(\d+)월 (\d+)일/);
  return Math.round((Date.UTC(2027, m[1] - 1, +m[2]) - Date.UTC(2027, 0, 10)) / 864e5);
}
/* 수강권 카드의 틀. p: name, status, left(남은 횟수 "4회" 또는 "무제한"), total(전체 횟수 "10회", 기간제는 없음), period.
   전체 횟수가 없으면 링을 그리지 않고 "남았어요" 자리는 빈 줄로 둔다(이름·큰 글자·날짜 줄과 카드 높이가 횟수제와 같다). 시작 전이면 남은 날수 대신 기간만 보인다. full이면 끝나는 날 대신 기간 전체를 보인다.
   종료일 당일이면 "0일 남음" 대신 "오늘까지"로 잇는다(예: "3월 31일 · 오늘까지") */
function passFace(p, full) {
  const days = p.status !== "시작 전", left = daysLeft(p.period), end = p.period.split(" ~ ")[1];
  return '<span class="hero-top"><span class="hero-main"><span class="hero-label">' + p.name + ' · ' + p.status + '</span> <span class="hero-num">' + p.left + '</span>' + ' <span class="hero-unit"' + (p.total ? '>' + T("남았어요") : ' aria-hidden="true">&nbsp;') + '</span></span>' +
    (p.total ? ' <span class="ring">' + ringArc(parseInt(p.left, 10) / parseInt(p.total, 10)) + '<span class="rl">' + T("전체") + '</span> <span class="rv">' + p.total + '</span></span>' : "") + '</span>' +
    ' <span class="hero-end">' + XICON.cal + '<span>' + (full || !days ? p.period : left ? T(end + "까지") : end) + (days ? " · " + T(left ? left + "일 남음" : "오늘까지") : "") + '</span></span>';
}
/* 수강권 카드 한 장(PASS-01·07). 카드 전체가 버튼 하나 */
function passCard(p, o) { return '<button type="button" class="hero"' + nav(o) + '>' + passFace(p) + '</button>'; }
/* 수강권 상세 머리(PASS-02·03): 카드와 같은 틀에 기간 전체와 more의 [라벨, 값] 줄을 더한다 */
function passHero(p, more) {
  return '<div class="hero">' + passFace(p, true) + '<dl class="hero-more">' + more.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + x[1] + '</dd></div>'; }).join("") + '</dl></div>';
}
function pager(pos, prev, next) {
  return '<div class="pager">' + xIconBtn("prev", "이전 수강권", prev ? prev : { disabled: true }) + '<span class="pos">' + pos + '</span>' + xIconBtn("next", "다음 수강권", next ? next : { disabled: true }) + '</div>';
}
function card(inner, cls) { return '<section class="card' + (cls ? " " + cls : "") + '">' + inner + '</section>'; }
function chip(text, kind) { return '<span class="chip' + (kind ? " " + kind : "") + '">' + text + '</span>'; }
function summary(head, pairs, tail) { return '<div class="summary"><p class="card-title">' + head + '</p>' + kv(pairs) + (tail ? '<p class="muted">' + tail + '</p>' : "") + '</div>'; }
/* 기록 줄: [본문, 오른쪽 값, 값 아래 작은 글]. 늘어난 값(+)은 강조 글자색 */
function rows(list, label) {
  return '<ul class="list"' + (label ? ' aria-label="' + esc(label) + '"' : "") + '>' + list.map(function (x) {
    return '<li class="row"><span class="grow">' + x[0] + '</span>' + (x[1] ? '<span class="delta' + (x[1].charAt(0) === "+" ? " plus" : "") + '">' + x[1] + (x[2] ? ' <span class="at">' + x[2] + '</span>' : "") + '</span>' : "") + '</li>';
  }).join("") + '</ul>';
}
/* 사용 내역 한 줄: { name 수업 이름, kind 종류, when 그 수업의 일시, delta, at 처리 시각 }. 왼쪽은 수업 이름(크게) 아래 종류와 수업 일시, 오른쪽은 증감 아래 처리 시각.
   두 날짜를 양 끝으로 떼어 놓는다. 수업 정보가 없으면(센터 조정, 미노출 수업) 왼쪽은 종류 한 줄이다. rows()에 넣는다 */
function useRow(u) {
  return ['<span class="use-name">' + (u.name || u.kind) + '</span>' + (u.name ? ' <span class="use-sub"><span class="use-kind">' + u.kind + '</span> <span class="num">' + u.when + '</span></span>' : ""), u.delta, u.at];
}
/* 항목 목록. 항목이 { alert: 글 }이면 경고 상자로 보인다. two면 짧은 항목을 두 열로 */
function bullets(list, two) { return '<ul class="bullets' + (two ? " two" : "") + '">' + list.map(function (x) { return x.alert ? '<li class="alert">' + x.alert + '</li>' : '<li>' + x + '</li>'; }).join("") + '</ul>'; }
/* ----- 수업예약·마이페이지 부품(B 원본). 글과 이동은 부르는 쪽이 준다 ----- */
/* 묶음 제목과 오른쪽 짧은 글 */
function secHead(title, right) { return '<div class="sec-head"><h2 class="h2">' + title + '</h2>' + (right ? '<span class="muted num">' + right + '</span>' : "") + '</div>'; }
/* 둘 중 하나 고르기: opts [[글, 이동]], cur 고른 번호 */
function segment(name, opts, cur) {
  return '<div class="segment" role="group" aria-label="' + esc(name) + '">' + opts.map(function (x, i) { return '<button type="button" aria-pressed="' + (i === cur) + '"' + nav(x[1]) + '>' + x[0] + '</button>'; }).join("") + '</div>';
}
const MARKS = { present: ["●", "출석"], absent: ["×", "결석"], booked: ["○", "예약"], wait: ["—", "대기"] };
/* 수업예약 달력. title 달 이름, name(d) 낭독 이름의 날짜, days [{ d, sel, past, today, off, mark(MARKS 이름. 하루에 여럿이면 배열, 최대 셋), go }], blanks 첫 줄 앞 빈칸 수, view 0 주·1 월,
   views [주 이동, 월 이동], prev·next [낭독 이름, 이동](이동이 { disabled: true }면 비활성) */
function bookCal(o) {
  return '<section class="card bcal"><div class="bcal-head"><h2 class="h2">' + o.title + '</h2>' + (o.prev ? xIconBtn("prev", o.prev[0], o.prev[1]) + xIconBtn("next", o.next[0], o.next[1]) : "") + segment("달력 보기", [["주", o.views[0]], ["월", o.views[1]]], o.view) + '</div>' +
    '<div class="bcal-grid" role="group" aria-label="' + esc(o.title) + '">' + WD.map(function (w) { return '<span class="wd" aria-hidden="true">' + w + '</span>'; }).join("") + new Array((o.blanks || 0) + 1).join('<span aria-hidden="true"></span>') +
    o.days.map(function (x) {
      const ms = [].concat(x.mark || []), m = ms.length === 1;
      return '<button type="button" class="bday' + (x.past ? " past" : "") + (x.today ? " today" : "") + '" aria-label="' + esc(o.name(x.d) + (x.today ? ", 오늘" : "") + ms.map(function (k) { return ", " + MARKS[k][1]; }).join("")) + '" aria-pressed="' + !!x.sel + '"' + (x.off ? ' aria-disabled="true"' : nav(x)) + '>' + x.d +
        '<span class="mark' + (m ? " mark-" + ms[0] : "") + '" aria-hidden="true">' + (m ? MARKS[ms[0]][0] : ms.map(function (k) { return '<b class="mark-' + k + '">' + MARKS[k][0] + '</b>'; }).join("")) + '</span></button>';
    }).join("") + '</div><p class="legend">' + Object.keys(MARKS).map(function (k) { return '<span><b class="mark-' + k + '" aria-hidden="true">' + MARKS[k][0] + '</b> ' + MARKS[k][1] + '</span>'; }).join("") + '</p></section>';
}
/* 수업 카드(li): time·name·coach, note 강사 아래 한 줄(없어도 됨), seats 자리 글, ratio 찬 비율(0~1), full 만석, go·href 상세, act { label, kind: book|wait|booked|waiting|closed|att, go·href }. book·wait만 따로 눌리고 나머지는 상태 글이다 */
function classCard(c) {
  const a = c.act, live = a.kind === "book" || a.kind === "wait";
  return '<li class="card class-card' + (a.kind === "closed" ? " closed" : "") + '"><div class="class-top"><button type="button" class="class-main"' + nav(c) + '><span class="class-time">' + c.time + '</span> <span class="class-name">' + c.name + '</span> <span class="class-coach">' + c.coach + (c.note ? ' <span class="class-note num">' + c.note + '</span>' : "") + '</span></button>' +
    (live ? '<button type="button" class="class-act ' + a.kind + '" aria-label="' + esc(c.name + " " + a.label) + '"' + nav(a) + '>' + a.label + '</button>' : '<span class="class-act ' + a.kind + '">' + a.label + '</span>') + '</div>' +
    '<div class="seats' + (c.full ? " full" : "") + '"><span class="bar" aria-hidden="true"><span style="width:' + Math.round(c.ratio * 100) + '%"></span></span><span>' + c.seats + '</span></div></li>';
}
/* 다음 수업 강조 카드: label·name·when·sub */
function nextClass(n, o) {
  return '<button type="button" class="hero next"' + nav(o) + '><span class="n-label">' + n.label + '</span><span class="hero-name">' + n.name + '</span><span class="n-when">' + n.when + '</span><span class="n-sub">' + n.sub + '</span></button>';
}
/* 일정 한 줄(li): month·day 날짜 칸, name, sub, chip */
function schedItem(s, o) {
  return '<li><button type="button" class="item sched"' + nav(o) + '><span class="date-tile"><span>' + s.month + '</span> <b>' + s.day + '</b></span><span class="grow"><span class="bold">' + s.name + '</span><br><span class="muted num">' + s.sub + '</span></span>' + (s.chip || "") + '</button></li>';
}
/* 순서 바꾸기 한 줄(li): n 번호, up·down 이동(첫 줄·끝 줄·처리 중은 { disabled: true }), moved 방금 옮김 */
function reorderItem(n, name, o) {
  return '<li class="reorder' + (o.moved ? " moved" : "") + '"><span class="grow">' + n + '. ' + name + '</span>' + xIconBtn("up", name + " 위로", o.up) + xIconBtn("dn", name + " 아래로", o.down) + '</li>';
}
/* ----- 수업 시트(14 상세, 흐름 12·13). 가상 정보는 docs/member-app/copy.md 7절 ----- */
/* c 수업: title, when 일시, close 취소 마감(읽기 전용이면 없음), teacher, count "7/8명" 꼴, desc.
   o: top 제목 바로 뒤 안내(만석·승격), warn 취소 마감 뒤 안내(취소 불가), side 강사 오른쪽 상태, extra 인원 아래 글, pass 수강권 카드, sum 예상 결과, foot, close 닫기 이동, lock 처리 중(닫기 없음) */
function classSheet(c, o) {
  const seats = c.count.match(/(\d+)\/(\d+)/), ratio = seats[1] / seats[2];
  return { title: c.title, close: o.lock ? null : o.close, foot: o.foot, body: (o.top || "") +
    '<div class="cs-when"><p class="cs-date">' + c.when + '</p>' + (c.close ? '<p class="cs-close">취소 마감 ' + c.close + '</p>' : "") + '</div>' + (o.warn || "") +
    card('<div class="cs-who"><span>' + c.teacher + '</span>' + (o.side || "") + '</div><div class="seats' + (ratio >= 1 ? " full" : "") + '"><span class="bar" aria-hidden="true"><span style="width:' + Math.round(ratio * 100) + '%"></span></span><span>' + c.count + '</span></div>' +
      (o.extra ? '<p class="cs-extra">' + o.extra + '</p>' : "")) +
    (o.pass || "") + (o.sum || "") + card('<p>' + c.desc + '</p>') };
}
/* 이 예약에 쓴 수강권. 회수된 지난 권처럼 값이 없으면 이름만 */
function usedPass(name, pairs, tail) {
  return card('<h3 class="card-title">이 예약에 쓴 수강권</h3><div class="cs-pass"><p class="cs-pass-name">' + name + '</p>' + (pairs ? kv(pairs) : "") + '</div>' + (tail ? '<p class="cs-tail">' + tail + '</p>' : ""));
}
const ZERO = '<span class="cs-zero">⚠ 0회</span>';
const DESC = { yoga: "호흡과 기본 자세를 익혀요", pila: "코어 근육을 기르는 기구 없는 수업이에요", eve: "하루를 마치며 몸을 풀어요" };
const LEFT4 = [["남은 횟수", V("4회")], ["취소 가능 횟수", V("2회")]];
/* 내 일정의 네 수업(16 upcoming). 모두 그룹 10회권으로 예약·대기 */
const CB0 = { title: "저녁 요가", when: "1월 10일 (일) 19:00~20:00", close: "1월 10일 (일) 16:00", teacher: "김하늘 강사", count: "8/8명", desc: DESC.eve, pairs: LEFT4 };
const CB1 = { title: "기초 요가", when: "1월 12일 (화) 19:00~20:00", close: "1월 12일 (화) 16:00", teacher: "김하늘 강사", count: "7/8명", desc: DESC.yoga, pairs: LEFT4 };
const CB2 = { title: "필라테스", when: "1월 14일 (목) 19:00~20:00", close: "1월 14일 (목) 16:00", teacher: "이수민 강사", count: "8/8명 · 대기 2", rank: "내 대기 1번", desc: DESC.pila,
  pairs: [["남은 횟수", V("4회")], ["자동 예약되면 남는 횟수", V("3회")], ["취소 가능 횟수", V("2회")]], tail: "예상 값이며 자동 예약을 보장하지 않아요." };
const CB3 = { title: "기초 요가", when: "1월 19일 (화) 19:00~20:00", close: "1월 19일 (화) 16:00", teacher: "김하늘 강사", count: "6/8명", desc: DESC.yoga, pairs: LEFT4 };
/* 예약중·대기중 시트: 고르는 칸 대신 쓴 수강권을 보인다 */
function mineSheet(c, o) {
  return classSheet(c, Object.assign({ side: c.rank ? chip(c.rank, "wait") : "", pass: usedPass("그룹 10회권", c.pairs, c.tail) }, o));
}
const NO_CANCEL = "이 예약은 앱에서 취소할 수 없어요";
const WARN_CLOSED = notice("warn", NO_CANCEL, "취소 마감이 지났어요. 수업에 오지 않으면 결석으로 기록돼요.");
/* 예약 취소 확인창(23). last는 예약 마감이 지난 수업의 재예약 불가 줄 */
function cancelDialog(name, o) {
  return { title: name + " 예약을 취소할까요?", body: bullets(['횟수 1회가 복구돼요 <span class="num">(4회 → 5회)</span>', '취소 가능 횟수가 1회 줄어요 <span class="num">(2회 → 1회)</span>'].concat(o.last || [])),
    buttons: o.busy ? disBtn("돌아가기", "secondary") + btn("예약취소", { kind: "danger", block: false, busy: true }) : btn("돌아가기", { kind: "secondary", block: false, go: o.back, esc: true }) + btn("예약취소", { kind: "danger", block: false, go: o.go }) };
}
/* 대기 취소 확인창(25) */
function waitCancelDialog(name, o) {
  return { title: name + " 대기를 취소할까요?", body: bullets(["대기 순번이 없어져요", "횟수와 취소 가능 횟수는 바뀌지 않아요"]),
    buttons: o.busy ? disBtn("돌아가기", "secondary") + btn("대기 취소", { kind: "danger", block: false, busy: true }) : btn("돌아가기", { kind: "secondary", block: false, go: o.back, esc: true }) + btn("대기 취소", { kind: "danger", block: false, go: o.go }) };
}
const ATT = { p: '<span class="att-present"><span aria-hidden="true">● </span>출석</span>', a: '<span class="att-absent"><span aria-hidden="true">× </span>결석</span>', u: '<span class="att-unchecked"><span aria-hidden="true">○ </span>확인 전</span>' };
/* 홀딩 신청 화면(흐름 10). 흐름 12에서 홀딩 충돌의 겹치는 수업 시트를 열면 이 화면이 시트 뒤 배경이다(시트는 연 화면 위에 열린다) */
const F10X = "flow-10-passes.html", F12X = "flow-12-my.html";
function V(s) { return '<span class="num">' + s + '</span>'; }
/* 홀딩 신청 화면 본문: s 시작일, e 종료일 글, 각 칸의 달력 이동 */
function holdForm(o) {
  o = o || {};
  return (o.top || "") + card('<p class="card-title">그룹 10회권</p>' + kv([["남은 홀딩 일수", '<span class="num">' + (o.days || "10일") + '</span>'], ["남은 홀딩 횟수", '<span class="num">' + (o.count || "2회") + '</span>']])) +
    card(field({ label: "시작일", value: o.s || "", placeholder: "날짜를 골라 주세요", disabled: o.lock, pick: o.lock ? null : Object.assign({ label: "달력" }, L(F10X, o.sGo || "hold-cal-start")) }) +
    field({ label: "종료일", value: o.e || "", placeholder: "날짜를 골라 주세요", disabled: o.lock || !o.s, pick: o.lock || !o.s ? null : Object.assign({ label: "달력" }, L(F10X, o.eGo)) })) +
    (o.sum ? summary("홀딩하면", o.sum, "홀딩 기간에는 이 수강권으로 예약할 수 없어요.") : "");
}
/* 홀딩 충돌(HOLD_CONFLICT) 화면: 17 → 16(신청 기간) → L별 14로 같은 P1의 겹치는 일정. today: 1월 10일~14일(취소할 수 없는 1월 10일 포함), 18: 1월 18일~22일 */
function holdConflictScreen(kind) {
  const today = kind === "today";
  const list = today
    ? [["1월 10일 (일) 19:00", "저녁 요가", "예약중", "sheet-b0-hold"], ["1월 12일 (화) 19:00", "기초 요가", "예약중", "sheet-b1-hold"], ["1월 14일 (목) 19:00", "필라테스", "대기중", "sheet-b2-hold"]]
    : [["1월 19일 (화) 19:00", "기초 요가", "예약중", "sheet-b3"]];
  const top = notice("warn", "이 기간에 예약한 수업이 있어요", "아래 수업을 먼저 취소한 뒤 다시 신청해 주세요.") + '<ul class="list" aria-label="겹치는 수업">' + list.map(function (x) {
    return item('<span class="when num">' + x[0] + '</span> ' + x[1], "", Object.assign({ chip: chip(x[2], x[2] === "대기중" ? "wait" : "") }, L(F12X, x[3])));
  }).join("") + '</ul>';
  return { title: "홀딩 신청", close: back(L(F10X, "pass-detail")),
    body: holdForm(today ? { s: "1월 10일 (일)", e: "1월 14일 (목)", eGo: "hold-cal-end", top: top } : { s: "1월 18일 (월)", e: "1월 22일 (금)", eGo: "hold-cal-end18", top: top }),
    foot: today ? btn("신청", { disabled: "겹치는 수업을 취소하면 신청할 수 있어요" }) : btn("신청", L(F10X, "hold-dialog18")) };
}
/* 고정 상단 바와 네 탭(흐름 7~13의 가상센터 홈). 가상센터에 읽지 않은 일반 알림 두 건(공지 등록·새 수강권, 흐름 11)이 있어 종에 점(has_unread=true) */
function xhome(r, tab) {
  r.bar = "app"; r.center = "가상센터"; r.unread = true; r.tab = tab;
  r.bellNav = L("flow-11-notices.html", "inbox-notice");
  r.gearNav = L("flow-7-settings.html", "set-home");
  r.tabNav = { pass: L("flow-10-passes.html", "pass-tab"), "class": L("flow-13-booking.html", "book-today"), notice: L("flow-11-notices.html", "notice-loading"), my: L("flow-12-my.html", "my-loading") };
  return r;
}
/* 막힌 줄(li): 이름 아래에 사유 */
function offItem(main, why) { return '<li><button type="button" class="item" aria-disabled="true"><span class="grow"><span class="bold">' + main + '</span><br><span class="reason">' + why + '</span></span></button></li>'; }
/* 설정 목록(02 3.5 메뉴 순서). o.offline이면 로그아웃·탈퇴를 막고 사유를 보인다 */
function settingsList(o) {
  o = o || {};
  const f7 = "flow-7-settings.html", f8 = "flow-8-centers.html", f9 = "flow-9-exit.html";
  const exitRows = o.offline
    ? offItem("로그아웃", "연결되면 로그아웃할 수 있어요") + offItem("서비스 탈퇴", "연결되면 탈퇴할 수 있어요")
    : item("로그아웃", "", L(f9, "logout-dialog")) + item("서비스 탈퇴", "", L(f9, "wd-detail"));
  return '<ul class="list group" aria-label="설정 메뉴">' + item("로그인 정보", "", L(f7, "account-loading")) + item("알림", "", L(f7, "noti-loading")) + item("화면", "", L(f7, "theme-system")) +
    item("센터 관리", "", L(f8, o.none ? "mgmt-none" : "mgmt-loading")) + item("앱 정보", "", L(f7, "app-info-loading")) + exitRows + '</ul>';
}
const SETTINGS_CLOSE = { label: "닫기", href: "flow-10-passes.html?s=pass-tab" };
/* 처리 중·확인 중에 막아 둔 버튼(사유는 확인창 본문의 진행 표시가 알린다) */
function disBtn(label, kind) { return '<button type="button" class="btn ' + kind + '" aria-disabled="true">' + label + '</button>'; }
/* 하위 화면 닫기(뒤로) */
function back(to) { return { icon: "back", label: "뒤로", go: to.go, href: to.href }; }

/* ----- 화면 조립 ----- */
const App = (function () {
  const html = document.documentElement;
  const params = new URLSearchParams(location.search);
  const st = {
    s: params.get("s"),
    theme: params.get("theme") || "system",
    color: pickEnv(COLORS, "flow-color", params.has("color") && !COLORS.some(function (c) { return c[0] === params.get("color"); }) ? COLORS[0][0] : params.get("color")), /* 없어진 색상의 주소는 기본색으로 연다 */
    text: pickEnv(TEXTS, "flow-text", params.get("text")),
    tmp: params.get("tmp") !== "0"
  };
  if (params.get("shot") === "1") html.dataset.shot = "1";
  const byId = {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");

  /* 색상 테마·글자 크기: 주소 값 → 같은 창에서 마지막에 고른 값 → 목록의 첫 값. 모르는 값은 무시한다 */
  function pickEnv(list, key, v) {
    let saved = null;
    try { saved = sessionStorage.getItem(key); } catch (e) { /* 저장소를 막은 브라우저 */ }
    const known = function (k) { return list.some(function (c) { return c[0] === k; }); };
    return known(v) ? v : known(saved) ? saved : list[0][0];
  }
  function saveEnv(key, v) { try { sessionStorage.setItem(key, v); } catch (e) { /* 저장소를 막은 브라우저 */ } }
  function applyEnv() {
    html.dataset.color = st.color;
    html.dataset.text = st.text;
    saveEnv("flow-color", st.color);
    saveEnv("flow-text", st.text);
    html.dataset.theme = st.theme;
    html.dataset.effTheme = st.theme === "system" ? (mq.matches ? "dark" : "light") : st.theme;
    html.dataset.tmp = st.tmp ? "1" : "0";
    /* 색 동그라미는 지금 밝기에서 그 색상의 accent다 */
    COLORS.forEach(function (c) { html.style.setProperty("--swatch-" + c[0], accentOf(c[0])); });
  }
  function accentOf(color) {
    html.dataset.color = color;
    const v = getComputedStyle(html).getPropertyValue("--accent").trim();
    html.dataset.color = st.color;
    return v;
  }
  function query(extra) {
    const q = new URLSearchParams();
    if (extra) q.set("s", extra);
    if (st.theme !== "system") q.set("theme", st.theme);
    if (st.color !== COLORS[0][0]) q.set("color", st.color);
    if (st.text !== TEXTS[0][0]) q.set("text", st.text);
    if (!st.tmp) q.set("tmp", "0");
    return q;
  }
  function syncUrl() {
    const q = query(st.s);
    if (html.dataset.shot === "1") q.set("shot", "1");
    history.replaceState(null, "", "?" + q.toString());
  }
  function withEnv(href) {
    const parts = href.split("?");
    const q = new URLSearchParams(parts[1] || "");
    const env = query();
    env.forEach(function (v, k) { q.set(k, v); });
    return parts[0] + "?" + q.toString();
  }

  function appbar(r) {
    if (r.bar === "app") {
      return '<header class="appbar">' +
        '<button type="button" class="center-btn" aria-haspopup="true" aria-expanded="' + (r.menu ? "true" : "false") + '" aria-label="센터 선택, 현재 ' + esc(r.center) + '"' + nav(r.centerNav) + '>' + r.center + ICON.down + '</button>' +
        '<button type="button" class="icon-btn" aria-label="알림' + (r.unread ? ", 읽지 않은 알림 있음" : "") + '"' + nav(r.bellNav) + '>' + ICON.bell + (r.unread ? '<span class="unread-dot" aria-hidden="true"></span>' : "") + '</button>' +
        '<button type="button" class="icon-btn" aria-label="설정"' + nav(r.gearNav) + '>' + ICON.gear + '</button></header>';
    }
    /* 로그인: 앱 이름만(장식). 화면 제목이 따로 있다 */
    if (r.bar === "brand") return '<header class="appbar"><span class="brand" aria-hidden="true">gym-app</span></header>';
    if (r.bar === "nocenter") {
      return '<header class="appbar"><span class="brand">gym-app</span>' +
        '<button type="button" class="icon-btn" aria-label="알림' + (r.unread ? ", 읽지 않은 알림 있음" : "") + '"' + nav(r.bellNav) + '>' + ICON.bell + (r.unread ? '<span class="unread-dot" aria-hidden="true"></span>' : "") + '</button>' +
        '<button type="button" class="icon-btn" aria-label="설정"' + nav(r.gearNav) + '>' + ICON.gear + '</button></header>';
    }
    /* 하위 화면: 뒤로는 왼쪽, 닫기는 오른쪽. 막힌 화면(처리 중 등)은 자리만 비워 제목이 움직이지 않게 한다 */
    const c = r.close;
    return '<header class="appbar">' + (c ? iconBtn(c.icon || "close", c.label, c).replace('class="icon-btn"', 'class="icon-btn ' + (c.icon || "close") + '"') : "") + '</header>';
  }
  function tabbar(r) {
    if (!r.tab) return "";
    const tabs = [["pass", "수강권", "tabPass"], ["class", "수업예약", "tabClass"], ["notice", "공지사항", "tabNotice"], ["my", "마이페이지", "tabMy"]];
    return '<nav class="tabbar" aria-label="하단 탭">' + tabs.map(function (t) {
      const cur = t[0] === r.tab;
      return '<button type="button" class="tab"' + (cur ? ' aria-current="page"' : "") + nav(r.tabNav && r.tabNav[t[0]]) + '>' + ICON[t[2]] + '<span>' + t[1] + '</span>' + (cur ? '<span class="sr">, 현재 페이지</span>' : "") + '</button>';
    }).join("") + '</nav>';
  }
  function screen(r) {
    const head = '<h1 class="screen-title' + (r.titleSr ? " sr" : "") + '" id="scr-title" tabindex="-1">' + r.title + '</h1>';
    return '<main class="screen" aria-labelledby="scr-title"><div class="content' + (r.splash ? " splash" : "") + '">' + head + (r.step ? '<p class="step">' + r.step + '</p>' : "") + (r.body || "") + '</div>' +
      (r.foot ? '<div class="foot">' + r.foot + '</div>' : "") + '</main>';
  }
  function overlays(r) {
    let o = "";
    if (r.menu) o += '<div class="scrim"' + nav(r.menuClose) + '></div><section class="menu" role="dialog" aria-modal="true" aria-labelledby="menu-title">' + r.menu + '</section>';
    if (r.sheet) {
      const s = r.sheet;
      o += '<div class="scrim"></div><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">' +
        '<div class="sheet-head"><h2 class="h2" id="sheet-title" tabindex="-1">' + s.title + '</h2>' +
        (s.close ? iconBtn("close", "닫기", s.close) : "") + '</div>' +
        '<div class="sheet-body">' + s.body + '</div>' + (s.foot ? '<div class="foot">' + s.foot + '</div>' : "") + '</section>';
    }
    if (r.dialog) {
      const d = r.dialog;
      o += '<div class="scrim dialog-scrim"></div><section class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby="dlg-body">' +
        '<h2 class="h2" id="dlg-title">' + d.title + '</h2><div id="dlg-body">' + d.body + '</div><div class="dbtns">' + d.buttons + '</div></section>';
    }
    if (r.os) o += '<div class="scrim dialog-scrim"></div><section class="os-dialog" role="alertdialog" aria-modal="true" aria-labelledby="os-title">' + r.os + '</section>';
    if (r.toast) o += '<div class="toast" role="status" aria-live="polite">' + ICON.check + '<span>' + r.toast + '</span></div>';
    return o;
  }

  /* 결과 알림과 하단 버튼 영역의 실제 높이를 재서 알림 위치, 본문 아래 여백, 덮개에 쓴다 */
  function measure() {
    const phone = document.getElementById("phone");
    [["--toast-height", ".toast"], ["--foot-height", ".screen > .foot"]].forEach(function (x) {
      const el = phone.querySelector(x[1]);
      if (el) phone.style.setProperty(x[0], el.offsetHeight + "px"); else phone.style.removeProperty(x[0]);
    });
  }
  /* 스크롤 위치: 같은 화면(제목·단계·센터·탭이 같음)에서 상태만 바뀌면 유지하고 다른 화면은 맨 위에서 시작한다. 시트도 제목이 같으면 유지한다.
     새로 생긴 안내나 입력 오류가 보이는 범위 밖이면 그 자리로 옮긴다 */
  const SCROLLERS = [[".content", function (r) { return [r.bar, r.center, r.tab, r.title, r.step].join("|"); }], [".sheet-body", function (r) { return r.sheet ? r.sheet.title : null; }]];
  function alertsIn(box) { return Array.prototype.slice.call(box.querySelectorAll(".notice, .field.error")); }
  function readScroll(phone, r) {
    return SCROLLERS.map(function (x) {
      const box = phone.querySelector(x[0]);
      return box && st.shown && x[1](r) === x[1](st.shown) ? { top: box.scrollTop, alerts: alertsIn(box).map(function (el) { return el.textContent; }) } : null;
    });
  }
  function restoreScroll(phone, saved) {
    SCROLLERS.forEach(function (x, i) {
      const box = phone.querySelector(x[0]), old = saved[i];
      if (!box || !old) return;
      box.scrollTop = old.top;
      const fresh = alertsIn(box).filter(function (el) { return old.alerts.indexOf(el.textContent) < 0; })[0];
      if (!fresh) return;
      const a = fresh.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - 12;
    });
  }
  function render() {
    _uid = 0;
    const s = byId[st.s];
    const r = s.render();
    const phone = document.getElementById("phone");
    const modal = !!(r.sheet || r.dialog || r.menu || r.os);
    const scroll = readScroll(phone, r);
    st.shown = r;
    phone.innerHTML = '<div class="safe-top"></div>' + appbar(r) + screen(r) + tabbar(r) + overlays(r);
    phone.classList.toggle("has-tab", !!r.tab);
    phone.classList.toggle("has-foot", !!r.foot);
    phone.classList.toggle("has-toast", !!r.toast);
    measure();
    restoreScroll(phone, scroll);
    if (modal) {
      Array.prototype.forEach.call(phone.querySelectorAll(":scope > .appbar, :scope > .screen, :scope > .tabbar"), function (el) { el.inert = true; el.setAttribute("aria-hidden", "true"); });
      if (r.sheet && (r.dialog || r.os)) phone.querySelector(".sheet").inert = true;
    }
    phone.dataset.state = s.id;
    renderPanelInfo(s);
    syncUrl();
    /* 초점(design-system.md 8절 2): 확인창은 돌아가기(첫 버튼), 시트·목록은 제목, 화면은 제목. 휴대폰 안 조작으로 바뀐 때만 옮긴다 */
    if (html.dataset.shot !== "1" && st.focus) {
      st.focus = false;
      const order = [".dialog .btn", ".os-dialog .btn", "#sheet-title", "#menu-title", "#scr-title"];
      for (let i = 0; i < order.length; i++) { const t = phone.querySelector(order[i]); if (t) { if (t.id) t.setAttribute("tabindex", "-1"); t.focus({ preventScroll: true }); break; } }
    }
  }
  function go(id, fromPhone) { if (byId[id]) { st.s = id; st.focus = !!fromPhone; render(); } }

  /* ----- 조작판 ----- */
  function buildPanel() {
    const p = document.getElementById("panel");
    const groups = [];
    FLOW.states.forEach(function (x) { if (groups.indexOf(x.group) < 0) groups.push(x.group); });
    const opts = groups.map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + FLOW.states.filter(function (x) { return x.group === g; }).map(function (x) {
        return '<option value="' + x.id + '">' + esc(x.name) + '</option>';
      }).join("") + '</optgroup>';
    }).join("");
    p.innerHTML = '<h1>' + esc(FLOW.title) + '</h1><p>회원 앱 9단계 P0 흐름 시안 · 정적 HTML(서버 호출 없음)</p>' +
      '<nav aria-label="흐름">' + FLOWS.map(function (f) { return '<a href="' + f[0] + '"' + (f[0].indexOf(FLOW.id) === 0 ? ' aria-current="page"' : "") + ' data-flow>' + esc(f[1]) + '</a>'; }).join("") + '</nav>' +
      '<fieldset><legend>상태</legend><select id="pick-state" aria-label="상태">' + opts + '</select>' +
      '<p style="margin-top:6px"><button type="button" id="reset">처음 상태로</button> <button type="button" id="prev">이전 상태</button> <button type="button" id="next">다음 상태</button></p></fieldset>' +
      '<fieldset><legend>밝기</legend>' + ["system:시스템 설정 따름", "light:라이트", "dark:다크"].map(function (t) { const k = t.split(":"); return '<label><input type="radio" name="theme" value="' + k[0] + '">' + k[1] + '</label>'; }).join("") + '</fieldset>' +
      '<fieldset><legend>색상 테마</legend>' + COLORS.map(function (c) { return '<label><input type="radio" name="color" value="' + c[0] + '">' + swatch(c[0]) + c[1] + '</label>'; }).join("") + '</fieldset>' +
      '<fieldset><legend>글자 크기</legend>' + TEXTS.map(function (t) { return '<label><input type="radio" name="text" value="' + t[0] + '">' + t[1] + '</label>'; }).join("") + '</fieldset>' +
      '<fieldset><legend>표시</legend><label><input type="checkbox" id="tmp">임시 문구 점선 밑줄</label></fieldset>' +
      '<div class="meta" id="meta" aria-live="polite"></div>';
    p.querySelector("#pick-state").addEventListener("change", function (e) { go(e.target.value); });
    p.querySelector("#reset").addEventListener("click", function () { go(FLOW.start); });
    function step(d) { const i = FLOW.states.findIndex(function (x) { return x.id === st.s; }); const n = FLOW.states[i + d]; if (n) go(n.id); }
    p.querySelector("#prev").addEventListener("click", function () { step(-1); });
    p.querySelector("#next").addEventListener("click", function () { step(1); });
    ["theme", "color", "text"].forEach(function (k) {
      Array.prototype.forEach.call(p.querySelectorAll('input[name="' + k + '"]'), function (el) {
        el.checked = el.value === st[k];
        el.addEventListener("change", function () { st[k] = el.value; applyEnv(); if (k === "color") render(); else { syncUrl(); measure(); } });
      });
    });
    const tmp = p.querySelector("#tmp");
    tmp.checked = st.tmp;
    tmp.addEventListener("change", function () { st.tmp = tmp.checked; applyEnv(); syncUrl(); });
    p.addEventListener("click", function (e) {
      const a = e.target.closest("a[data-flow]");
      if (a) { e.preventDefault(); location.href = withEnv(a.getAttribute("href")); return; }
      const n = e.target.closest("[data-next]");
      if (n) { go(n.dataset.next); return; }
      const f = e.target.closest("[data-flowhref]");
      if (f) location.href = withEnv(f.dataset.flowhref);
    });
  }
  function renderPanelInfo(s) {
    document.getElementById("pick-state").value = s.id;
    const tmps = [];
    Array.prototype.forEach.call(document.querySelectorAll("#phone .tmp"), function (el) { const t = el.textContent.trim(); if (tmps.indexOf(t) < 0) tmps.push(t); });
    document.getElementById("meta").innerHTML =
      '<dl><dt>상태</dt><dd>' + esc(s.group) + ' · ' + esc(s.name) + ' <code>' + s.id + '</code></dd>' +
      (s.next ? '<dt>서버 응답 가정으로 이어 보기</dt><dd class="nexts">' + s.next.map(function (n) {
        return '<button type="button" ' + (n[1].indexOf(".html") > 0 ? 'data-flowhref="' + n[1] + '"' : 'data-next="' + n[1] + '"') + '>' + esc(n[0]) + '</button>';
      }).join(" ") + '</dd>' : "") +
      '<dt>호출과 응답(startup-api-matrix 행)</dt><dd>' + (s.api || "-") + '</dd>' +
      '<dt>계약 시험 사례</dt><dd>' + (s.cases && s.cases.length ? s.cases.join(", ") : "-") + '</dd>' +
      '<dt>문서 근거</dt><dd>' + (s.refs || []).map(esc).join("<br>") + '</dd>' +
      (s.note ? '<dt>참고</dt><dd>' + s.note + '</dd>' : "") +
      (document.querySelector("#phone .toast") ? '<dt>결과 알림</dt><dd>실제 앱에서는 약 3초 뒤 스스로 사라진다. 시안은 볼 수 있게 계속 띄워 둔다.</dd>' : "") +
      '<dt>임시 문구(' + tmps.length + ')</dt><dd>' + (tmps.length ? '<ul>' + tmps.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join("") + '</ul>' : "없음") + '</dd></dl>';
  }

  /* ----- 휴대폰 안 조작 ----- */
  function onPhoneClick(e) {
    const pw = e.target.closest("[data-pw]");
    if (pw) {
      const inp = document.getElementById(pw.dataset.pw);
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      pw.setAttribute("aria-pressed", show ? "true" : "false");
      return;
    }
    const el = e.target.closest("[data-go],[data-href]");
    if (!el || el.getAttribute("aria-disabled") === "true") return;
    if (el.tagName === "INPUT") return; /* 체크 상자는 change에서 */
    e.preventDefault();
    if (el.dataset.go) go(el.dataset.go, true);
    else location.href = withEnv(el.dataset.href);
  }
  function onPhoneChange(e) {
    const el = e.target;
    if (el.type === "radio") {
      Array.prototype.forEach.call(el.closest(".choice").querySelectorAll("label"), function (l) { l.classList.toggle("on", l.contains(el)); });
      return;
    }
    if (el.type === "checkbox") {
      if (el.dataset.go) go(el.dataset.go, true);
      else if (el.dataset.href) location.href = withEnv(el.dataset.href);
      else el.closest(".check").classList.toggle("on", el.checked);
    }
  }
  function onKey(e) {
    if (e.key !== "Escape") return;
    const phone = document.getElementById("phone");
    /* 확인창이 떠 있으면 돌아가기만 누른다. 처리 중이라 돌아가기가 막혔으면 뒤의 시트도 닫지 않는다. 시트·목록만 있으면 닫기 */
    const c = phone.querySelector(".dialog, .os-dialog") ? phone.querySelector(".dialog [data-esc]") : phone.querySelector(".sheet-head [data-go], .sheet-head [data-href], .scrim[data-go]");
    if (c) c.click();
  }

  function init() {
    FLOW.states.forEach(function (x) { byId[x.id] = x; });
    if (!byId[st.s]) st.s = FLOW.start;
    applyEnv();
    mq.addEventListener("change", applyEnv);
    buildPanel();
    const phone = document.getElementById("phone");
    phone.addEventListener("click", onPhoneClick);
    phone.addEventListener("change", onPhoneChange);
    document.addEventListener("keydown", onKey);
    render();
  }
  return {
    init: init, go: go,
    ids: function () { return FLOW.states.map(function (x) { return x.id; }); },
    set: function (o) { if (o.theme) st.theme = o.theme; if (o.color) st.color = pickEnv(COLORS, "flow-color", o.color); if (o.text) st.text = pickEnv(TEXTS, "flow-text", o.text); applyEnv(); measure(); if (o.s) { st.s = o.s; render(); } }
  };
})();
/* ===== common-b.js 끝 ===== */
