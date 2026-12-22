/* 계정 발급 부품: 아이디 칸과 임시 비밀번호 창. 코치(흐름 12)와 최고 관리자(흐름 15)가 함께 쓴다.
   ui.secret = {to: 아이디, value: 임시 비밀번호, ack: 옮겨 적었는지, copied: 복사 결과(done | fail)}. 값은 화면에만 두고 주소와 log에 남기지 않는다. 닫으면 다시 볼 수 없다
   ui.taken = 서버가 이미 쓰는 아이디라고 돌려준 값 */
"use strict";
const Issue = (() => {
  Template.define("secret-dialog", `
<dialog class="dialog dialog--page" data-modal data-close="secret-stay" aria-labelledby="secret-title">
  <div class="dialog-head"><h2 class="dialog-title" id="secret-title">임시 비밀번호를 전달해 주세요</h2></div>
  <div class="dialog-body" data-scroll="secret">
    <div class="notice notice--warn"><svg class="icon" aria-hidden="true"><use href="#icon-alert"></use></svg><div class="notice-body"><p class="notice-title">이 창을 닫으면 다시 볼 수 없어요</p><p>잃어버리면 비밀번호를 초기화해서 새로 만들어야 해요.</p></div></div>
    <dl class="secret"><div><dt>아이디</dt><dd data-text="secret.to"></dd></div><div><dt>임시 비밀번호</dt><dd class="secret-line"><span class="secret-value" data-text="secret.value"></span><button type="button" class="btn" data-act="secret-copy" data-key="secret-copy" aria-label="임시 비밀번호 복사" data-temp>복사</button></dd></div></dl>
    <p class="secret-note" role="status" data-if="secret.copyDone" data-temp>복사했어요</p>
    <p class="secret-note warn-text" role="alert" data-if="secret.copyFail" data-temp>복사하지 못했어요. 직접 옮겨 적어 주세요.</p>
    <ul class="effects"><li data-each="e : secret.effects" data-text="e"></li></ul>
    <label class="check"><input type="checkbox" data-change="secret-ack" data-key="secret-ack" data-attr="checked: secret.ack"><span>본인에게 전달할 수 있게 옮겨 적었어요</span></label>
  </div>
  <div class="dialog-foot dialog-foot--end">
    <button type="button" class="btn btn--primary" data-act="secret-close" data-key="secret-close" data-attr="aria-disabled: secret.blocked; aria-describedby: secret.why">닫기</button>
    <p class="field-help" id="secret-why" data-if="secret.blocked">옮겨 적은 뒤 위 칸을 체크하면 닫을 수 있어요.</p>
  </div>
</dialog>`);
  const VALUE = "Example!7k2Q";   /* 예시 값 */
  const EFFECTS = ["본인이 맞는지 확인한 뒤 직접 전달해 주세요. 자동으로 보내지 않아요.", "만든 때부터 24시간 동안 한 번만 로그인할 수 있어요.", "로그인하면 바로 새 비밀번호를 정해야 해요."];
  /* focus: 새로 그린 화면에서 창을 열었으면 닫은 뒤 초점을 둘 버튼의 data-key */
  const make = (to, focus) => ({ to, value: VALUE, focus });

  /* 화면에 보이는 값을 골라 복사한다. 새 방식을 막아 둔 곳(파일로 연 화면, 끼워 넣은 창)에서 쓴다 */
  function copyShown() {
    const pick = getSelection();
    pick.selectAllChildren(document.querySelector(".secret-value"));
    try { return document.execCommand("copy"); } catch (e) { return false; } finally { pick.removeAllRanges(); }
  }
  /* 복사해도 옮겨 적었다는 체크는 사람이 직접 한다(U83) */
  async function copy(ctx) {
    const { to, value } = ctx.ui.secret;
    let ok = true;
    try { await navigator.clipboard.writeText(value); } catch (e) { ok = copyShown(); }
    const now = ctx.ui.secret;
    if (now && now.to === to) ctx.set({ secret: { ...now, copied: ok ? "done" : "fail" } });
  }

  Object.assign(Frame.actions, {
    "secret-copy": copy,
    "secret-ack": (ctx, v, el) => ctx.set({ secret: { ...ctx.ui.secret, ack: el.checked } }),
    "secret-stay": ctx => ctx.set({}, "secret-ack"),
    "secret-close": ctx => ctx.set({ secret: null }, ctx.ui.secret.focus)
  });
  Frame.overlays.unshift((ctx, model) => {
    const s = ctx.ui.secret;
    if (!s) return null;
    model.secret = { ...s, effects: EFFECTS, copyDone: s.copied === "done", copyFail: s.copied === "fail", blocked: s.ack ? null : true, why: s.ack ? null : "secret-why" };
    return "secret-dialog";
  });

  /* 아이디: 앞뒤 공백을 지우고 소문자로 바꿔 보낸다 */
  const norm = v => String(v || "").trim().toLowerCase();
  const loginDef = () => ({ name: "loginId", label: "아이디", kind: "text", need: true, empty: "아이디를 입력해 주세요.", help: "영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자예요. 대문자는 소문자로 바꿔 저장해요.", check: v => (/^[a-z0-9._-]{4,30}$/.test(norm(v)) ? null : "아이디는 영문 소문자, 숫자, 점(.), 밑줄(_), 붙임표(-)로 4~30자까지 적을 수 있어요.") });
  /* 서버가 돌려준 중복 오류. 아이디를 고치면 사라진다 */
  const takenError = (ctx, id) => (ctx.ui.taken && norm(Form.values(ctx, id).loginId) === ctx.ui.taken ? { loginId: "이미 쓰는 아이디예요. 다른 아이디를 입력해 주세요." } : {});
  return { make, norm, loginDef, takenError };
})();
