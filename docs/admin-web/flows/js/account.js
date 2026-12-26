/* 계정 메뉴에서 여는 창: 비밀번호 변경, 비밀번호를 잊었을 때, OTP 다시 등록, 로그아웃 확인. 어느 화면에서나 열린다.
   ui.account = {view: password | forgot | otp | logout, step, phase, misses: OTP 다시 등록에서 번호를 틀린 횟수} */
"use strict";
const Account = (() => {
  const SPECIAL = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";
  const RULE = "8자 이상으로, 영문 대문자·소문자·숫자·특수문자를 모두 넣어 주세요.";
  const strong = v => size(v) >= 8 && new TextEncoder().encode(v).length <= 72 && /[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v) && [...v].some(c => SPECIAL.includes(c));
  const size = v => [...v].length;
  const again = { name: "again", label: "새 비밀번호 확인", kind: "password", need: true, auto: "new-password", empty: "새 비밀번호를 한 번 더 입력해 주세요.", check: (v, all) => (v === all.next ? null : "새 비밀번호와 달라요.") };
  const next = { name: "next", label: "새 비밀번호", kind: "password", need: true, auto: "new-password", empty: "새 비밀번호를 입력해 주세요.", help: RULE, check: (v, all) => (new TextEncoder().encode(v).length > 72 ? "비밀번호가 너무 길어요. 더 짧게 정해 주세요." : !strong(v) ? "비밀번호 규칙에 맞지 않아요." : all.now && v === all.now ? "지금 비밀번호와 다르게 정해 주세요." : null) };
  const now = { name: "now", label: "지금 비밀번호", kind: "password", need: true, auto: "current-password", empty: "지금 비밀번호를 입력해 주세요." };
  const DEFS = {
    password: [now, next, again],
    initial: [next, again],
    otpCheck: [now],
    otpCode: [{ name: "code", label: "새 인증 앱 번호", kind: "text", need: true, auto: "one-time-code", empty: "숫자 6자리를 입력해 주세요.", help: "새 인증 앱에 보이는 숫자 6자리를 입력해 주세요.", check: v => (/^\d{6}$/.test(v) ? null : "숫자 6자리를 입력해 주세요.") }]
  };

  Template.define("account-dialog", `
<dialog class="dialog dialog--page" data-modal data-attr="data-close: account.closeAct" aria-labelledby="account-title">
  <div class="dialog-head"><h2 class="dialog-title" id="account-title" data-text="account.title"></h2><button type="button" class="btn btn--icon phone-only" data-act="account-close" aria-label="닫기" data-attr="aria-disabled: account.busy"><svg class="icon" aria-hidden="true"><use href="#icon-close"></use></svg></button></div>
  <form class="dialog-body" id="account-form" novalidate data-scroll="account" data-attr="data-submit: account.submit">
    <p data-if="account.lead" data-text="account.lead"></p>
    <div data-each="note : account.notes" data-use="notice"></div>
    <div class="fields" data-if="account.fields"><div data-use="form-errors" data-with="form: account.form"></div><div class="field-slot" data-each="f : account.fields" data-use="form-field"></div></div>
    <div class="qr" role="img" aria-label="새 등록 QR 자리" data-if="account.isQr"><span>새 등록 QR 자리</span></div>
    <p class="muted" data-if="account.isQr">컴퓨터나 다른 기기에서 관리자 웹을 열고 이 휴대폰의 인증 앱으로 QR을 스캔해 주세요.</p>
    <ul class="effects" data-if="account.list"><li data-each="t : account.list" data-text="t"></li></ul>
  </form>
  <div class="dialog-foot">
    <button type="button" class="btn btn--neutral wide-only" data-act="account-close" data-attr="aria-disabled: account.busy" data-text="account.closeLabel"></button>
    <button type="submit" form="account-form" class="btn" data-if="account.run" data-class="account.runClass" data-key="account-run" data-attr="aria-disabled: account.blocked; aria-busy: account.busy; aria-describedby: account.blockedBy"><span class="spinner" aria-hidden="true" data-if="account.busy"></span><span data-text="account.run"></span></button>
    <button type="button" class="btn btn--neutral phone-only" data-if="!account.run" data-act="account-close" data-text="account.closeLabel"></button>
  </div>
</dialog>`);

  const warn = (title, text, id) => ({ tone: "notice--warn", role: "alert", title, text, id });
  const LOCKED = warn("지금은 확인할 수 없어요", "14분 30초 뒤에 다시 시도해 주세요.", "account-locked");
  const DOWN = warn("잠시 문제가 생겼어요", "잠시 뒤 다시 시도해 주세요.");
  const MISS_CODE = "000000", MISS_MAX = 5;   /* 시안에서 틀린 번호로 다룰 값과 잠기는 횟수 */
  const UNKNOWN = "다음에 로그인할 때 새 비밀번호로 안 되면 지금 비밀번호로 로그인해 주세요.";

  function view(ctx) {
    const a = ctx.ui.account;
    const busy = a.phase === "busy" || null;
    const base = { notes: [], busy, blocked: busy, closeAct: busy ? "none" : "account-close", closeLabel: "닫기", runClass: "btn--primary" };
    const locked = a.phase === "locked" ? { notes: [LOCKED], blocked: true, blockedBy: "account-locked" } : {};
    const down = a.phase === "error" ? { notes: [DOWN] } : {};
    const form = (id, server) => { const form = Form.model(ctx, id, DEFS[id], { busy, server: a.phase === "wrong" ? server : null }); return { form, fields: Object.values(form.f) }; };
    if (a.view === "password") {
      if (a.phase === "unknown") return { ...base, title: "비밀번호 변경", notes: [warn("비밀번호가 바뀌었는지 확인하지 못했어요", UNKNOWN)] };
      return { ...base, title: "비밀번호 변경", submit: "password-run", run: busy ? "바꾸는 중" : "바꾸기", ...form("password", { now: "지금 비밀번호가 맞지 않아요." }), ...locked, ...down };
    }
    if (a.view === "forgot") return { ...base, title: "비밀번호를 잊었을 때", list: ["코치는 센터 최고 관리자에게 초기화를 요청해 주세요.", "최고 관리자는 앱 관리자에게 초기화를 요청해 주세요."].concat(ctx.role === "app" ? "앱 관리자는 서버에서 비밀번호를 초기화해야 해요." : []) };
    if (a.view === "logout" && a.phase === "error") return { ...base, title: "로그아웃하지 못했어요", notes: [warn("아직 로그인되어 있어요", "잠시 뒤 다시 시도해 주세요. 함께 쓰는 기기라면 로그아웃될 때까지 자리를 비우지 마세요.")], submit: "logout-run", run: "다시 시도" };
    if (a.view === "logout") return { ...base, title: "로그아웃할까요?", lead: "처리 중인 일이 있어요.", list: ["로그아웃하면 결과를 이 화면에서 바로 확인할 수 없어요.", "다시 로그인하면 확인할 수 있는 결과를 자동으로 확인해요."], submit: "logout-run", run: "로그아웃" };
    /* OTP 다시 등록: 본인 확인 → QR → 새 번호 확인 → 완료 */
    const otp = { ...base, title: "OTP 다시 등록" };
    if (a.phase === "restart") return { ...otp, notes: [warn("이 QR로는 바꿀 수 없어요", "시간이 지났거나 등록 상태가 바뀌었어요. 지금 비밀번호부터 다시 시작해 주세요.")], submit: "otp-restart", run: "처음부터 다시 하기" };
    if (a.phase === "pending") return { ...otp, notes: [warn("아직 바뀌지 않았어요", "이전 인증 앱을 그대로 쓰고 있어요. 등록 상태를 다시 확인하거나 닫고 처음부터 다시 해 주세요.")], submit: "otp-recheck", run: "등록 상태 다시 확인" };
    if (a.phase === "unknown") return { ...otp, notes: [warn("인증 앱이 바뀌었는지 확인하지 못했어요", "번호를 다시 보내지 말고 등록 상태를 확인해 주세요. 로그인할 수 없으면 서버에서 인증 앱 등록을 초기화해야 해요.")], submit: "otp-recheck", run: "등록 상태 다시 확인" };
    if (a.step === "qr") return { ...otp, lead: "새 휴대폰의 인증 앱으로 QR을 스캔해 주세요. 5분 동안 쓸 수 있어요.", isQr: true, list: ["새 번호를 확인할 때까지 이전 인증 앱을 그대로 쓸 수 있어요."], submit: "otp-next", run: "번호 입력하기" };
    if (a.step === "code") return { ...otp, lead: "새 번호가 맞을 때만 인증 앱이 바뀌어요.", submit: "otp-code", run: busy ? "확인하는 중" : "확인", ...form("otpCode", { code: "번호가 맞지 않아요. 인증 앱의 새 번호를 입력해 주세요." }) };
    if (a.step === "done") return { ...otp, lead: "새 인증 앱으로 바꿨어요.", list: ["이전 휴대폰의 번호는 이제 쓸 수 없어요.", "다른 기기의 로그인은 모두 끝났어요.", "인증 앱에 같은 이름이 둘 이상 보이면 마지막에 스캔한 등록만 두고 지워 주세요."] };
    return { ...otp, lead: "지금 비밀번호로 본인인지 먼저 확인해요. 이전 휴대폰의 번호는 필요하지 않아요.", submit: "otp-check", run: busy ? "확인하는 중" : "다음", ...form("otpCheck", { now: "지금 비밀번호가 맞지 않아요." }), ...locked, ...down };
  }

  const again2 = (ctx, id, patch, focus) => { Form.clear(ctx, id); ctx.set({ account: { ...ctx.ui.account, ...patch } }, focus); };
  const step = (ctx, id, done) => { if (ctx.ui.account.phase === "busy" || !Form.ready(ctx, id, DEFS[id])) return; ctx.set({ account: { ...ctx.ui.account, phase: "busy" } }); ctx.later(900, done); };
  Object.assign(Frame.actions, {
    account: (ctx, v) => { ["password", "otpCheck", "otpCode"].forEach(id => Form.clear(ctx, id)); ctx.set({ menu: null, toast: null, account: { view: v } }, { password: "password-now", otp: "otpCheck-now" }[v]); },
    "account-close": ctx => { ["password", "otpCheck", "otpCode"].forEach(id => Form.clear(ctx, id)); ctx.set({ account: null }, "account"); },
    "password-run": ctx => step(ctx, "password", () => { Form.clear(ctx, "password"); ctx.set({ account: null, toast: "비밀번호를 바꿨어요. 다른 기기에서는 로그아웃돼요." }, "account"); }),
    "otp-check": ctx => step(ctx, "otpCheck", () => again2(ctx, "otpCheck", { step: "qr", phase: null }, "account-run")),
    "otp-next": ctx => again2(ctx, "otpCode", { step: "code", phase: null }, "otpCode-code"),
    "otp-code": ctx => {
      const { code } = Form.values(ctx, "otpCode");
      step(ctx, "otpCode", () => {
        if (code !== MISS_CODE) return again2(ctx, "otpCode", { step: "done", phase: null });
        const misses = (ctx.ui.account.misses || 0) + 1;
        /* 잠기면 QR 후보를 버린다. 쓰던 인증 앱은 그대로이고 지금 비밀번호부터 다시 한다 */
        if (misses >= MISS_MAX) return again2(ctx, "otpCode", { step: "check", phase: "locked", misses: 0 }, "otpCheck-now");
        again2(ctx, "otpCode", { phase: "wrong", misses }, "otpCode-code");
      });
    },
    "otp-restart": ctx => again2(ctx, "otpCheck", { step: "check", phase: null }, "otpCheck-now"),
    "otp-recheck": ctx => { ctx.set({ account: { ...ctx.ui.account, phase: "busy", step: "code" } }); ctx.later(700, () => again2(ctx, "otpCode", { step: "done", phase: null })); },
    /* 처리 중이면 그것부터 알린다. waiting: 처리가 먼저 끝나면 창을 닫는다 */
    logout: ctx => { if (Frame.working(ctx)) return ctx.set({ menu: null, account: { view: "logout", waiting: true } }); if (ctx.dirty()) return ctx.set({ leaving: { act: "logout" }, menu: null }); ctx.act("logout-run"); },
    "logout-run": ctx => ctx.leave(ctx.link(Frame.FILE.login, { s: "", stop: "", center: "", log: "" }))
  });
  Frame.overlays.unshift((ctx, model) => {
    if (!ctx.ui.account || (ctx.ui.account.view === "otp" && ctx.role !== "app")) return null;
    model.account = view(ctx);
    return "account-dialog";
  });
  return { DEFS, RULE };
})();
