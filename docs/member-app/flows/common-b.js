/* ===== common-b.js 시작 =====
   흐름 시안 공통 스크립트 · B 카드형. HTML 안의 같은 구간과 글자 그대로 같다.
   순서: 이 구간 → 흐름 정의(const FLOW) → App.init(). 이동·초점·조작판 동작은 이전 공통 스크립트와 같고 마크업과 색상 테마만 다르다. */
"use strict";
const FLOWS = [["flow-1-start.html","1 시작·로그인"],["flow-2-signup.html","2 가입"],["flow-3-reset.html","3 비밀번호 찾기"],["flow-4-center.html","4 센터 없음·신청"],["flow-5-home.html","5 첫 승인 홈·전환"],["flow-6-alerts.html","6 알림 권한·내역"],["flow-7-settings.html","7 설정·회원 정보"],["flow-8-centers.html","8 센터 관리·연결 끊기"],["flow-9-exit.html","9 로그아웃·탈퇴"],["flow-10-passes.html","10 수강권 상세·홀딩"],["flow-11-notices.html","11 공지·알림 이동"],["flow-12-my.html","12 마이페이지·수업 시트"]];
/* 색상 테마 [주소 값, 이름, 조작판 견본색]. 첫 줄이 기본. 색 값은 tokens-b.css의 html[data-color] 블록 */
const COLORS = [["teal", "청록", "#0B6E69"], ["orange", "오렌지", "#FF7A1F"], ["pink", "핑크", "#D22F68"]];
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
/* 입력 필드: label·value·type·help·error·pw(비밀번호 보기)·pick(오른쪽 버튼)·disabled */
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
    '<div class="input-wrap">' + input + extra + '</div>' + below + '</div>';
}
function notice(kind, title, desc) {
  const sym = kind === "warn" ? "⚠" : kind === "ok" ? "✓" : "ⓘ";
  return '<div class="notice ' + kind + '" role="status"><span class="nt"><span class="sym" aria-hidden="true">' + sym + '</span> ' +
    '<span><span class="sr">' + (kind === "warn" ? "경고: " : kind === "ok" ? "완료: " : "안내: ") + '</span>' + title + '</span></span>' + (desc ? '<span class="nd">' + desc + '</span>' : "") + '</div>';
}
function empty(icon, title, desc, actions) {
  return '<div class="empty">' + (ICON[icon] || "") + '<p class="et">' + title + '</p>' + (desc ? '<p>' + desc + '</p>' : "") + (actions ? '<div class="row-actions">' + actions + '</div>' : "") + '</div>';
}
function loading(text) { return '<div class="loading" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span><span>' + text + '</span></div>'; }
function refreshing(text) { return '<p class="refreshing" role="status"><span class="spin" aria-hidden="true"></span>' + text + '</p>'; }
/* 동의 체크 행: on, go(바꿀 때 갈 상태), all(전체), disabled(사유) */
function check(label, o) {
  o = o || {};
  const id = uid("c");
  if (o.disabled) {
    return '<label class="check' + (o.all ? " all" : "") + '" aria-disabled="true" for="' + id + '"><input type="checkbox" id="' + id + '" disabled>' + label + '</label>';
  }
  return '<label class="check' + (o.on ? " on" : "") + (o.all ? " all" : "") + '" for="' + id + '"><input type="checkbox" id="' + id + '"' + (o.on ? " checked" : "") + nav(o) + '>' + label + '</label>';
}
function checklist(items, label) {
  return '<ul class="checklist" aria-label="' + esc(label || "비밀번호 조건") + '">' + items.map(function (x) {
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
function choice(name, opts, onIdx) {
  return '<div class="choice" role="radiogroup" aria-label="' + esc(name) + '">' + opts.map(function (t, i) {
    const id = uid("o");
    return '<label class="' + (i === onIdx ? "on" : "") + '" for="' + id + '"><input type="radio" name="' + esc(name) + '" id="' + id + '"' + (i === onIdx ? " checked" : "") + '>' + t + '</label>';
  }).join("") + '</div>';
}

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
/* 캡처 단계에서 잡는다(휴대폰 안 조작이 화면을 다시 그리면 누른 요소가 문서에서 빠지기 때문) */
document.addEventListener("click", function (e) {
  const t = e.target.closest ? e.target.closest("#phone [data-theme-pick]") : null;
  if (!t) return;
  const v = t.dataset.themePick;
  setTimeout(function () {
    App.set({ theme: v, s: document.getElementById("phone").dataset.state });
    Array.prototype.forEach.call(document.querySelectorAll('#panel input[name="theme"]'), function (el) { el.checked = el.value === v; });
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
/* 남은 횟수 링. ratio는 남은 횟수 ÷ 전체 횟수. 기간제처럼 전체가 없으면 null이고 바탕 원만 그린다. 뜻은 글이 전하고 원은 장식이다 */
function ringArc(ratio) {
  return '<svg viewBox="0 0 112 112" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" aria-hidden="true"><circle cx="56" cy="56" r="50" opacity="0.22"/>' +
    (ratio ? '<circle cx="56" cy="56" r="50" stroke-dasharray="' + (ratio * 314.16).toFixed(1) + ' 315" transform="rotate(-90 56 56)"/>' : "") + '</svg>';
}
function ringNum(v) { return 'class="rv' + (v.length > 3 || !/^\d/.test(v) ? " long" : "") + '"'; }
/* 수강권 카드 한 장(PASS-01·07): 이름·상태·남은 횟수·기간. 카드 전체가 버튼 하나 */
function passCard(p, o) {
  return '<button type="button" class="hero"' + nav(o) + '><span class="hero-top"><span class="hero-main"><span class="hero-name">' + p.name + '</span><span class="chip">' + p.status + '</span></span>' +
    '<span class="ring">' + ringArc(p.ratio) + '<span class="rl">남은 횟수</span><span ' + ringNum(p.left) + '>' + p.left + '</span></span></span>' +
    '<span class="hero-foot"><span class="hero-value wide">' + p.period + '</span></span></button>';
}
/* 수강권 상세 머리(PASS-02·03): 카드와 같은 모양에 라벨을 붙인다. more는 아래 칸의 [라벨, 값] */
function passHero(p, more) {
  return '<div class="hero"><div class="hero-top"><div class="hero-main"><span class="chip">' + p.status + '</span><dl><dt class="hero-label">기간</dt><dd class="hero-value">' + p.period + '</dd></dl></div>' +
    '<div class="ring">' + ringArc(p.ratio) + '<dl><dt class="rl">남은 횟수</dt><dd ' + ringNum(p.left) + '>' + p.left + '</dd></dl></div></div>' +
    '<dl class="hero-foot">' + more.map(function (x) { return '<div><dt class="hero-label">' + x[0] + '</dt><dd class="hero-value">' + x[1] + '</dd></div>'; }).join("") + '</dl></div>';
}
function pager(pos, prev, next) {
  return '<div class="pager">' + xIconBtn("prev", "이전 수강권", prev ? prev : { disabled: true }) + '<span class="pos">' + pos + '</span>' + xIconBtn("next", "다음 수강권", next ? next : { disabled: true }) + '</div>';
}
function card(inner, cls) { return '<section class="card' + (cls ? " " + cls : "") + '">' + inner + '</section>'; }
function chip(text, kind) { return '<span class="chip' + (kind ? " " + kind : "") + '">' + text + '</span>'; }
function summary(head, pairs, tail) { return '<div class="summary"><p class="card-title">' + head + '</p>' + kv(pairs) + (tail ? '<p class="muted">' + tail + '</p>' : "") + '</div>'; }
/* 기록 줄: [본문, 오른쪽 값]. 늘어난 값(+)은 강조 글자색 */
function rows(list, label) {
  return '<ul class="list"' + (label ? ' aria-label="' + esc(label) + '"' : "") + '>' + list.map(function (x) {
    return '<li class="row"><span class="grow">' + x[0] + '</span>' + (x[1] ? '<span class="delta' + (x[1].charAt(0) === "+" ? " plus" : "") + '">' + x[1] + '</span>' : "") + '</li>';
  }).join("") + '</ul>';
}
/* 항목 목록. 항목이 { alert: 글 }이면 경고 상자로 보인다 */
function bullets(list) { return '<ul class="bullets">' + list.map(function (x) { return x.alert ? '<li class="alert">' + x.alert + '</li>' : '<li>' + x + '</li>'; }).join("") + '</ul>'; }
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
/* 고정 상단 바와 네 탭(흐름 7~12의 가상센터 홈). 가상센터에 읽지 않은 일반 알림 두 건(공지 등록·새 수강권, 흐름 11)이 있어 종에 점(has_unread=true) */
function xhome(r, tab) {
  r.bar = "app"; r.center = "가상센터"; r.unread = true; r.tab = tab;
  r.bellNav = L("flow-11-notices.html", "inbox-notice");
  r.gearNav = L("flow-7-settings.html", "set-home");
  r.tabNav = { pass: L("flow-10-passes.html", "pass-tab"), notice: L("flow-11-notices.html", "notice-loading"), my: L("flow-12-my.html", "my-loading") };
  return r;
}
/* 설정 목록(02 3.5 메뉴 순서). o.offline이면 로그아웃·탈퇴를 막고 사유를 보인다 */
function settingsList(o) {
  o = o || {};
  const f7 = "flow-7-settings.html", f8 = "flow-8-centers.html", f9 = "flow-9-exit.html";
  const exitRows = o.offline
    ? '<li><p class="reason" id="off-r">' + "연결되면 로그아웃할 수 있어요" + '</p><button type="button" class="item" aria-disabled="true" aria-describedby="off-r"><span class="grow"><span class="bold">로그아웃</span></span>' + ICON.right + '</button></li>' +
      '<li><button type="button" class="item" aria-disabled="true" aria-describedby="off-r2"><span class="grow"><span class="bold">서비스 탈퇴</span></span>' + ICON.right + '</button><p class="reason" id="off-r2">' + "연결되면 탈퇴할 수 있어요" + '</p></li>'
    : item("로그아웃", "", L(f9, "logout-dialog")) + item("서비스 탈퇴", "", L(f9, "wd-detail"));
  return '<ul class="list" aria-label="설정 메뉴">' + item("로그인 정보", "", L(f7, "account-loading")) + item("알림", "", L(f7, "noti-loading")) + item("화면", "", L(f7, "theme-system")) +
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
    color: pickColor(params.get("color")),
    tmp: params.get("tmp") !== "0"
  };
  if (params.get("shot") === "1") html.dataset.shot = "1";
  const byId = {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");

  /* 색상 테마: 주소의 color → 같은 창에서 마지막에 고른 값 → 청록. 아직 B로 바꾸지 않은 흐름은 color를 주소에서 지우므로
     그 흐름에 다녀와도 고른 색이 남도록 창 저장소에도 둔다. 모르는 값은 무시한다 */
  function pickColor(v) {
    let saved = null;
    try { saved = sessionStorage.getItem("flow-color"); } catch (e) { /* 저장소를 막은 브라우저 */ }
    const known = function (k) { return COLORS.some(function (c) { return c[0] === k; }); };
    return known(v) ? v : known(saved) ? saved : COLORS[0][0];
  }
  function applyEnv() {
    html.dataset.color = st.color;
    try { sessionStorage.setItem("flow-color", st.color); } catch (e) { /* 저장소를 막은 브라우저 */ }
    html.dataset.theme = st.theme;
    html.dataset.effTheme = st.theme === "system" ? (mq.matches ? "dark" : "light") : st.theme;
    html.dataset.tmp = st.tmp ? "1" : "0";
  }
  function query(extra) {
    const q = new URLSearchParams();
    if (extra) q.set("s", extra);
    if (st.theme !== "system") q.set("theme", st.theme);
    if (st.color !== COLORS[0][0]) q.set("color", st.color);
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
    const head = '<h1 class="screen-title" id="scr-title" tabindex="-1">' + r.title + '</h1>';
    return '<main class="screen" aria-labelledby="scr-title"><div class="content">' + head + (r.step ? '<p class="step">' + r.step + '</p>' : "") + (r.body || "") + '</div>' +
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
    if (r.toast) o += '<div class="toast" role="status" aria-live="polite">' + r.toast + '</div>';
    return o;
  }

  function render() {
    _uid = 0;
    const s = byId[st.s];
    const r = s.render();
    const phone = document.getElementById("phone");
    const modal = !!(r.sheet || r.dialog || r.menu || r.os);
    phone.innerHTML = '<div class="safe-top"></div>' + appbar(r) + screen(r) + tabbar(r) + overlays(r);
    phone.classList.toggle("has-tab", !!r.tab);
    phone.classList.toggle("has-toast", !!r.toast);
    if (r.toast) phone.style.setProperty("--toast-height", phone.querySelector(".toast").offsetHeight + "px");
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
      for (let i = 0; i < order.length; i++) { const t = phone.querySelector(order[i]); if (t) { if (t.id) t.setAttribute("tabindex", "-1"); t.focus(); break; } }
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
      '<fieldset><legend>색상 테마</legend>' + COLORS.map(function (c) { return '<label><input type="radio" name="color" value="' + c[0] + '"><span class="swatch" style="background:' + c[2] + '" aria-hidden="true"></span>' + c[1] + '</label>'; }).join("") + '</fieldset>' +
      '<fieldset><legend>표시</legend><label><input type="checkbox" id="tmp">임시 문구 점선 밑줄</label></fieldset>' +
      '<div class="meta" id="meta" aria-live="polite"></div>';
    p.querySelector("#pick-state").addEventListener("change", function (e) { go(e.target.value); });
    p.querySelector("#reset").addEventListener("click", function () { go(FLOW.start); });
    function step(d) { const i = FLOW.states.findIndex(function (x) { return x.id === st.s; }); const n = FLOW.states[i + d]; if (n) go(n.id); }
    p.querySelector("#prev").addEventListener("click", function () { step(-1); });
    p.querySelector("#next").addEventListener("click", function () { step(1); });
    Array.prototype.forEach.call(p.querySelectorAll('input[name="theme"]'), function (el) {
      el.checked = el.value === st.theme;
      el.addEventListener("change", function () { st.theme = el.value; applyEnv(); syncUrl(); });
    });
    Array.prototype.forEach.call(p.querySelectorAll('input[name="color"]'), function (el) {
      el.checked = el.value === st.color;
      el.addEventListener("change", function () { st.color = el.value; applyEnv(); syncUrl(); });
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
    const c = phone.querySelector(".dialog [data-esc], .sheet-head [data-go], .scrim[data-go]");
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
    set: function (o) { if (o.theme) st.theme = o.theme; if (o.color) st.color = pickColor(o.color); applyEnv(); if (o.s) { st.s = o.s; render(); } }
  };
})();
/* ===== common-b.js 끝 ===== */
