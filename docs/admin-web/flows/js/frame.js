/* 화면 틀(상단 바·메뉴·하단 탭)과 여러 화면이 같이 쓰는 마크업, 그리고 역할별 메뉴.
   권한은 최고 관리자(head)·코치(coach)·앱 관리자(app)로 나누고, 코치는 허용된 업무만 메뉴와 버튼을 본다. */
"use strict";
const Frame = (() => {
  const FILE = { login: "flow-1-login.html", centers: "flow-2-centers.html", members: "flow-3-members.html", classes: "flow-4-classes.html", dashboard: "flow-5-dashboard.html", requests: "flow-6-requests.html", passes: "flow-7-passes.html", classNew: "flow-8-class-new.html", templates: "flow-9-templates.html", notices: "flow-10-notices.html", settings: "flow-11-settings.html", staff: "flow-12-staff.html", history: "flow-13-history.html", centerForm: "flow-14-center-form.html", accounts: "flow-15-accounts.html" };

  /* 최고 관리자와 앱 관리자는 코치에게 줄 수 있는 업무 12개에 센터 설정과 직원 관리를 더 가진다 */
  const ALL = [...Sample.PERMS.map(p => p.id), "center", "staff"];

  const MENU = {
    center: [
      { icon: "dash", name: "대시보드", file: FILE.dashboard },
      { icon: "user", name: "회원", subs: [{ name: "등록 신청", need: "join", badge: true, file: FILE.requests }, { name: "회원 목록", need: "member", file: FILE.members }] },
      { icon: "calendar", name: "수업", subs: [{ name: "수업 일정", need: "schedule", file: FILE.classes }, { name: "수업 개설", need: "classManage", file: FILE.classNew }, { name: "수업 템플릿", need: "classManage", file: FILE.templates }, { name: "수업 종류", need: "classManage", file: FILE.templates, s: "types" }] },
      { icon: "notice", name: "공지", subs: [{ name: "공지 목록", need: "notice", file: FILE.notices }, { name: "공지 작성", need: "noticeManage", file: FILE.notices, s: "write" }] },
      { icon: "settings", name: "센터 설정", subs: [{ name: "예약 규칙 설정", need: "center", file: FILE.settings }] },
      { icon: "staff", name: "직원 관리", need: "staff", file: FILE.staff },
      { icon: "history", name: "처리 이력", need: "history", file: FILE.history }
    ],
    admin: [
      { icon: "center", name: "센터 관리", subs: [{ name: "센터 목록", file: FILE.centers }, { name: "센터 생성", file: FILE.centerForm }] },
      { icon: "key", name: "계정 관리", subs: [{ name: "관리자 계정 목록", file: FILE.accounts }, { name: "최고 관리자 계정 생성", file: FILE.accounts, s: "new" }] },
      { icon: "document", name: "약관 게시", later: true },
      { icon: "phone", name: "앱 버전", later: true }
    ]
  };
  /* 하단 탭. 앱 관리자가 센터를 고르기 전에는 센터 관리·계정 관리·전체만 보인다 */
  const TABS = {
    center: [{ icon: "calendar", name: "수업", sub: "수업 일정" }, { icon: "user", name: "회원", sub: "회원 목록" }, { icon: "inbox", name: "등록 신청", sub: "등록 신청" }],
    admin: [{ icon: "center", name: "센터 관리", sub: "센터 목록" }, { icon: "key", name: "계정 관리", sub: "관리자 계정 목록" }]
  };

  Template.define("frame", `
<div class="app" data-attr="data-pane: frame.pane">
  <a class="skip-link" href="#content">본문으로 건너뛰기</a>
  <header class="topbar">
    <button type="button" class="btn btn--icon tablet-only" data-if="!frame.bare" data-key="drawer" data-act="drawer" aria-label="메뉴"><svg class="icon" aria-hidden="true"><use href="#icon-menu"></use></svg></button>
    <a class="btn btn--icon one-pane-only" data-if="frame.back" data-attr="href: frame.back; aria-label: frame.backLabel"><svg class="icon" aria-hidden="true"><use href="#icon-back"></use></svg></a>
    <div class="topbar-where">
      <span class="chip chip--solid" data-if="frame.isApp">앱 관리자 모드</span>
      <span class="topbar-center" data-if="frame.bare">관리자 웹</span>
      <span class="topbar-center" data-if="frame.plainCenter" data-text="frame.centerName"></span>
      <span class="muted" data-if="frame.isAdminMenu">들어간 센터가 없어요</span>
      <div class="menu" data-if="frame.canSwitch">
        <button type="button" class="center-switch" data-act="menu" data-arg="switch" data-key="switch" data-attr="aria-expanded: frame.menu.switch; aria-label: frame.switchLabel">
          <span data-text="frame.centerName"></span><svg class="icon icon--16" aria-hidden="true"><use href="#icon-down"></use></svg>
        </button>
        <div class="menu-panel menu-panel--left" data-if="frame.menu.switch" role="group" aria-label="센터 전환">
          <a class="menu-item" data-attr="href: frame.toCenters">센터 목록으로 돌아가기</a>
          <div class="menu-split"></div>
          <a class="menu-item" data-each="c : frame.centers" data-attr="href: c.href; aria-current: c.current"><span class="menu-item-text"><span data-text="c.name"></span><small data-text="c.address"></small></span></a>
        </div>
      </div>
      <span class="chip chip--warn" data-if="frame.isApp & frame.suspended">정지</span>
    </div>
    <button type="button" class="btn btn--text" data-if="frame.logoutOnly" data-act="logout" data-key="logout">로그아웃</button>
    <div class="menu" data-if="!frame.logoutOnly">
      <button type="button" class="btn btn--text account-btn" data-act="menu" data-arg="account" data-key="account" aria-label="계정" data-attr="aria-expanded: frame.menu.account">
        <svg class="icon" aria-hidden="true"><use href="#icon-user"></use></svg><span class="wide-only">계정</span><svg class="icon icon--16 wide-only" aria-hidden="true"><use href="#icon-down"></use></svg>
      </button>
      <div class="menu-panel" data-if="frame.menu.account" role="group" aria-label="계정">
        <p class="menu-note" data-text="frame.loginId"></p>
        <div data-each="i : frame.accountItems"><a class="menu-item" data-if="i.href" data-attr="href: i.href" data-text="i.name"></a><button type="button" class="menu-item" data-if="i.act" data-attr="data-act: i.act; data-arg: i.arg" data-text="i.name"></button></div>
        <p class="menu-note">조작이 없으면 자동으로 로그아웃돼요.</p>
      </div>
    </div>
  </header>
  <p class="suspend-bar" id="suspend-note" data-if="frame.readOnly"><svg class="icon" aria-hidden="true"><use href="#icon-alert"></use></svg>센터 정지 중에는 조회만 할 수 있어요</p>
  <div class="app-body">
    <nav class="rail pc-only" data-if="!frame.bare" aria-label="메뉴">
      <ul class="rail-list">
        <li data-each="m : frame.menus"><a class="rail-item" data-attr="href: m.href; aria-current: m.current">
          <svg class="icon icon--24" aria-hidden="true"><use data-attr="href: m.iconRef"></use></svg><span data-text="m.name"></span><span class="badge" data-if="m.badge" data-attr="aria-label: m.badgeLabel" role="img" data-text="m.badge"></span>
        </a></li>
      </ul>
    </nav>
    <div class="app-main">
      <nav class="subnav wide-only" data-if="frame.subs" data-attr="aria-label: frame.subsLabel">
        <ul class="subnav-list">
          <li data-each="s : frame.subs"><a class="subnav-item" data-attr="href: s.href; aria-current: s.current"><span data-text="s.name"></span><span class="badge" data-if="s.badge" data-attr="aria-label: s.badgeLabel" role="img" data-text="s.badge"></span></a></li>
        </ul>
      </nav>
      <main class="workspace" id="content" tabindex="-1" data-use-slot></main>
    </div>
  </div>
  <nav class="tabbar phone-only" aria-label="하단 메뉴" data-if="frame.tabs">
    <ul class="tabbar-list">
      <li data-each="t : frame.tabs"><a class="tab" data-attr="href: t.href; aria-current: t.current">
        <svg class="icon icon--24" aria-hidden="true"><use data-attr="href: t.iconRef"></use></svg><span data-text="t.name"></span><span class="badge" data-if="t.badge" data-attr="aria-label: t.badgeLabel" role="img" data-text="t.badge"></span>
      </a></li>
    </ul>
  </nav>
  <dialog class="drawer" data-if="frame.menu.drawer" data-modal data-close="menu-close" aria-label="메뉴">
    <div class="drawer-head"><p class="subheading">메뉴</p><button type="button" class="btn btn--icon" data-act="menu-close" aria-label="메뉴 닫기"><svg class="icon" aria-hidden="true"><use href="#icon-close"></use></svg></button></div>
    <div data-use="all-menu"></div>
  </dialog>
  <p class="toast" role="status" data-if="frame.toast" data-text="frame.toast.text" data-attr="data-temp: frame.toast.temp"></p>
</div>`);

  Template.define("all-menu", `
<nav class="all-menu" aria-label="전체 메뉴">
  <section class="all-group" data-each="g : frame.allGroups">
    <h2 class="all-group-title"><svg class="icon" aria-hidden="true"><use data-attr="href: g.iconRef"></use></svg><span data-text="g.name"></span></h2>
    <ul><li data-each="i : g.items"><a class="all-item" data-attr="href: i.href; aria-current: i.current"><span data-text="i.name"></span><span class="badge" data-if="i.badge" data-attr="aria-label: i.badgeLabel" role="img" data-text="i.badge"></span></a></li></ul>
  </section>
</nav>`);

  Template.define("screen-all", `
<section class="full-pane all-screen"><h1 class="heading">전체</h1><div class="panel" data-use="all-menu"></div></section>`);

  /* 자리만 두는 메뉴(약관 게시·앱 버전)의 제품 화면 */
  Template.define("screen-later", `
<section class="full-pane"><h1 class="heading" data-text="later.name"></h1><div class="panel blank"><svg class="icon" aria-hidden="true"><use href="#icon-document"></use></svg><p class="blank-title">아직 열지 않은 메뉴예요</p></div></section>`);
  Template.define("screen-denied", `
<section class="full-pane"><div class="panel blank"><svg class="icon" aria-hidden="true"><use href="#icon-alert"></use></svg>
  <h1 class="blank-title">볼 수 없는 화면이에요</h1>
  <p class="blank-text">지금 계정으로 쓸 수 있는 첫 화면으로 가 주세요.</p>
  <a class="btn btn--primary" data-attr="href: frame.first">첫 화면으로 가기</a></div></section>`);

  /* 상태 자리: block = {kind: loading|empty|error, title, text, act, actLabel, href} */
  Template.define("block", `
<div class="blank" data-if="block.kind=loading" role="status"><span class="spinner" aria-hidden="true"></span><p class="blank-text" data-text="block.title"></p></div>
<div class="blank" data-if="block.kind=empty"><svg class="icon" aria-hidden="true"><use data-attr="href: block.iconRef"></use></svg><p class="blank-title" data-text="block.title"></p><p class="blank-text" data-if="block.text" data-text="block.text"></p><a class="btn" data-if="block.href" data-attr="href: block.href" data-text="block.actLabel"></a><button type="button" class="btn" data-if="block.act" data-attr="data-act: block.act" data-text="block.actLabel"></button></div>
<div class="blank" data-if="block.kind=error" role="alert"><svg class="icon" aria-hidden="true"><use href="#icon-offline"></use></svg><p class="blank-title" data-text="block.title"></p><p class="blank-text" data-if="block.text" data-text="block.text"></p><button type="button" class="btn" data-attr="data-act: block.act" data-text="block.actLabel"></button><a class="btn" data-if="block.href" data-attr="href: block.href" data-text="block.hrefLabel"></a></div>`);

  /* 안내 상자: note = {tone, title, text, act, actLabel, id, temp}. id는 막힌 버튼이 이유로 가리킬 때만 준다 */
  Template.define("notice", `
<div class="notice" data-class="note.tone" data-attr="role: note.role; id: note.id"><svg class="icon" aria-hidden="true"><use href="#icon-alert"></use></svg><div class="notice-body"><p class="notice-title" data-text="note.title" data-attr="data-temp: note.temp"></p><p data-if="note.text" data-text="note.text" data-attr="data-temp: note.temp"></p></div><button type="button" class="btn" data-if="note.act" data-attr="data-act: note.act; data-key: note.act; data-temp: note.temp" data-text="note.actLabel"></button></div>`);

  /* 앱 관리자가 중요한 변경에 쓰는 사유 칸 */
  Template.define("reason-field", `
<div class="field">
  <label class="field-label" for="reason"><span>사유</span> <span class="field-need" data-text="reason.need"></span></label>
  <textarea class="input input--area" id="reason" data-key="reason" data-input="reason" rows="3" data-attr="aria-invalid: reason.invalid; aria-describedby: reason.described; disabled: reason.busy" data-text="reason.value"></textarea>
  <p class="field-error" id="reason-error" data-if="reason.error" role="alert" data-text="reason.error"></p>
  <div class="field-help" id="reason-help" data-if="reason.isApp"><p>이 센터의 최고 관리자와 앱 관리자가 볼 수 있어요.</p><p>개인정보와 비밀번호는 적지 마세요.</p></div>
</div>`);

  const icon = name => "#icon-" + name;
  function menusOf(ctx, kind, perms, currentSub) {
    const ok = x => !x.need || perms.includes(x.need);
    const badge = kind === "center" && perms.includes("join") ? Sample.requests().length : 0;
    const target = x => x.file ? ctx.link(x.file, { s: x.s || "" }) : ctx.link(FILE.centers, { s: "later", n: x.name });
    return MENU[kind].filter(ok).map(m => {
      const subs = (m.subs || []).filter(ok).map(s => ({ name: s.name, href: target(s), current: s.name === currentSub ? "page" : null, badge: s.badge ? badge : 0, badgeLabel: `처리 대기 ${badge}건` }));
      return { name: m.name, iconRef: icon(m.icon), subs, href: subs.length ? (subs.find(s => m.name !== "회원" ? true : s.name === "회원 목록") || subs[0]).href : target(m), current: subs.some(s => s.current) || m.name === currentSub ? "page" : null, badge: m.name === "회원" ? badge : 0, badgeLabel: `처리 대기 ${badge}건`, hasSubs: !!m.subs };
    }).filter(m => !m.hasSubs || m.subs.length);
  }

  /* opt = {kind, sub, pane, back, backLabel, perms, hideTabs, bare, logoutOnly}. bare는 메뉴와 센터 이름이 없는 화면이다. 정지 여부와 센터는 주소의 stop·center에서 온다 */
  function model(ctx, opt) {
    const kind = opt.kind || "center";
    const isApp = ctx.role === "app";
    const perms = opt.perms || permsOf(ctx.role);
    const suspended = kind === "center" && !!ctx.args.stop;
    const { center } = Sample;
    const menus = menusOf(ctx, kind, perms, opt.sub);
    const group = menus.find(m => m.current);
    const flat = menus.flatMap(m => m.subs.length ? m.subs : [m]);
    const inTabs = TABS[kind].map(t => t.sub);
    const allGroups = (all) => menus.map(m => ({ name: m.name, iconRef: m.iconRef, items: m.subs.length ? m.subs.filter(s => all || !inTabs.includes(s.name)) : [m] })).filter(g => g.items.length);
    const isAll = opt.sub === "전체";
    const tabs = TABS[kind].map(t => { const hit = flat.find(f => f.name === t.sub); return hit && { name: t.name, iconRef: icon(t.icon), href: hit.href, current: hit.current, badge: hit.badge, badgeLabel: hit.badgeLabel }; }).filter(Boolean);
    const inTab = tabs.some(t => t.current);
    tabs.push({ name: "전체", iconRef: icon("menu"), href: ctx.link(null, { s: "all", k: kind === "admin" ? "admin" : "" }), current: isAll || !inTab ? "page" : null });
    const open = ctx.ui.menu;
    return {
      pane: opt.pane || "full", back: opt.back, backLabel: opt.backLabel || "뒤로",
      bare: !!opt.bare, logoutOnly: !!opt.logoutOnly,
      isApp: isApp && !opt.bare, isAdminMenu: isApp && kind === "admin" && !opt.bare, canSwitch: isApp && kind === "center" && !opt.bare, plainCenter: !isApp && !opt.bare,
      centerName: center.name, switchLabel: `${center.name}, 센터 전환`, toCenters: ctx.link(FILE.centers, { s: "", stop: "", center: "" }),
      centers: Sample.centers.map(c => ({ name: c.name, address: c.address, href: ctx.link(FILE.classes, { s: "", center: c.id, stop: c.suspended ? "1" : "" }), current: c.id === center.id ? "true" : null })),
      suspended, readOnly: suspended && !isApp && !opt.bare,
      loginId: isApp ? "example-admin" : ctx.role === "head" ? center.headId || "example-head" : "example-coach",
      accountItems: [{ name: "비밀번호 변경", act: "account", arg: "password" }, { name: "비밀번호를 잊었을 때", act: "account", arg: "forgot" }]
        .concat(isApp ? [{ name: "OTP 다시 등록", act: "account", arg: "otp" }, { name: "로그인 및 활동 기록", href: ctx.link(FILE.dashboard, { s: "logs" }) }] : [], [{ name: "로그아웃", act: "logout" }]),
      menu: { switch: open === "switch", account: open === "account", drawer: open === "drawer" },
      menus, subs: !opt.bare && group && group.subs.length ? group.subs : null, subsLabel: group ? group.name + " 하위 메뉴" : null,
      allGroups: allGroups(isAll ? false : true), tabs: opt.hideTabs || opt.bare ? null : tabs,
      first: ctx.link(isApp ? FILE.centers : perms.includes("schedule") ? FILE.classes : FILE.dashboard, { s: "", stop: "", center: "" }), toast: typeof ctx.ui.toast === "string" ? { text: ctx.ui.toast } : ctx.ui.toast   /* 글 또는 {text, temp} */
    };
  }
  /* 조작판의 코치 역할은 example-coach 계정이다. 직원 관리에서 권한을 바꾸면 메뉴도 따라 바뀐다 */
  const permsOf = role => (role === "coach" ? (Sample.coachOf("example-coach") || { perms: Sample.START }).perms : ALL);

  /* 모든 흐름에 있는 상태: 전체 탭, 자리만 둔 메뉴, 볼 수 없는 화면 */
  const COMMON = {
    all: () => ({ template: "screen-all", sub: "전체" }),
    later: ctx => ({ template: "screen-later", sub: ctx.args.n, later: { name: ctx.args.n || "약관 게시" } }),
    denied: () => ({ template: "screen-denied", sub: "" })
  };
  const block = {
    loading: title => ({ kind: "loading", title }),
    empty: (title, text, more) => ({ kind: "empty", iconRef: icon("search"), title, text, ...more, ...(more && more.icon ? { iconRef: icon(more.icon) } : {}) }),
    error: (title, act, more) => ({ kind: "error", title, text: "잠시 뒤 다시 시도해 주세요.", act, actLabel: "다시 시도", ...more })
  };
  function reason(ctx, { need, required, busy }) {
    const invalid = !!ctx.ui.reasonError;
    return { need, required, busy, isApp: ctx.role === "app", value: ctx.ui.reason || "", invalid: invalid || null, error: invalid ? "사유를 적어 주세요." : null, described: [invalid && "reason-error", ctx.role === "app" && "reason-help"].filter(Boolean).join(" ") || null };
  }
  /* 결과를 확인하지 못한 변경을 "동작/대상"으로 기억한다. 그 대상의 같은 동작만 막고 이유를 보인다(CM 4.3절) */
  const unsure = {
    has: (ctx, key) => (ctx.ui.unsure || []).includes(key) || Sample.mine.some(x => x.t === "unsure" && x.key === key),
    add: (ctx, key) => { ctx.record({ t: "unsure", key }); return ctx.ui.unsure || []; },
    /* 다른 흐름으로 옮겨도 잊지 않게 바뀐 일 기록(Sample.log)에 함께 남긴다 */
    text: name => `${name}됐는지 확인하지 못했어요. 다시 ${name}하지 마세요.`
  };
  /* 결과를 기다리는 변경이 있는지: 바로 저장, 확인창, 대리 취소, 폐강, 정지·복구, 출석, 비밀번호와 OTP */
  const working = ({ ui: u }) => [u.save, u.ask, u.cancel, u.account, u.initial].some(x => !!x && x.phase === "busy") || u.close === "busy" || u.suspend === "busy" || (u.saving || []).length > 0;
  const actions = {
    menu: (ctx, arg) => ctx.set({ menu: ctx.ui.menu === arg ? null : arg }),
    drawer: ctx => ctx.set({ menu: "drawer" }),
    "menu-close": ctx => ctx.set({ menu: null })
  };
  const inputs = { reason: (ctx, value) => { ctx.ui.reason = value; } };
  /* 모든 화면 위에 뜰 수 있는 창(나가기 확인, 계정). 각 함수는 (ctx, model)을 받아 띄울 템플릿 id를 돌려준다 */
  const overlays = [];
  /* 다른 흐름에서 일을 끝내고 돌아왔을 때의 결과 알림. 주소의 say로 받는다 */
  const SAY = { issued: "수강권을 등록했어요. 회원에게 알림이 가요.", rejected: "등록 신청을 거절했어요", opened: "수업을 개설했어요", edited: "수업을 수정했어요", typed: "수업 종류를 만들었어요", centerMade: "센터를 만들었어요. 이제 최고 관리자 계정을 만들어 주세요.", centerSaved: "센터 기본 정보를 저장했어요" };
  return { FILE, ALL, model, permsOf, COMMON, block, reason, unsure, working, actions, inputs, overlays, SAY };
})();
