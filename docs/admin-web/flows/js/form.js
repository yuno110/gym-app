/* 입력 화면 부품: 필드, 글자 수, 오류 요약, 나가기 확인. 화면은 필드의 뜻(defs)만 적고 모양은 여기서 만든다.
   쓰는 법은 README의 "입력 화면 부품"에 있다.
   ui.forms = {폼 이름: {필드 이름: 값}}, ui.tried = {폼 이름: true}(한 번이라도 제출을 눌렀음), ui.leaving = 나가려던 곳 */
"use strict";
const Form = (() => {
  Template.define("form-field", `
<div class="field" data-if="f.isBox" data-class="f.size" data-attr="id: f.wrapId">
  <label class="field-label" data-attr="for: f.id"><span data-text="f.label"></span> <span class="field-need" data-text="f.need"></span></label>
  <div class="field-box">
    <input class="input" data-if="f.isInput" data-input="field" data-attr="id: f.id; data-key: f.id; data-arg: f.arg; type: f.type; max: f.last; inputmode: f.mode; autocomplete: f.auto; value: f.value; disabled: f.disabled; aria-invalid: f.invalid; aria-describedby: f.described">
    <textarea class="input input--area" data-if="f.isArea" data-input="field" data-attr="id: f.id; data-key: f.id; data-arg: f.arg; rows: f.rows; disabled: f.disabled; aria-invalid: f.invalid; aria-describedby: f.described" data-text="f.value"></textarea>
    <span class="select" data-if="f.isSelect"><select class="input" data-change="field-select" data-attr="id: f.id; data-key: f.id; data-arg: f.arg; disabled: f.disabled; aria-invalid: f.invalid; aria-describedby: f.described"><option value="" data-text="f.any"></option><option data-each="o : f.options" data-attr="value: o.id; selected: o.on; disabled: o.off" data-text="o.name"></option><optgroup data-each="g : f.groups" data-attr="label: g.name"><option data-each="o : g.options" data-attr="value: o.id; selected: o.on; disabled: o.off" data-text="o.name"></option></optgroup></select><svg class="icon icon--16" aria-hidden="true"><use href="#icon-down"></use></svg></span>
    <span class="field-unit" data-if="f.unit" data-text="f.unit"></span>
    <label class="check field-none" data-if="f.none"><input type="checkbox" data-change="field-none" data-attr="data-arg: f.arg; data-key: f.noneKey; checked: f.noneOn; disabled: f.fixed"><span data-text="f.none"></span></label>
  </div>
  <div data-use="form-field-foot"></div>
</div>
<fieldset class="field" data-if="f.isChoice" data-attr="id: f.wrapId; aria-describedby: f.described">
  <legend class="field-label"><span data-text="f.label"></span> <span class="field-need" data-text="f.need"></span></legend>
  <div class="choices"><label class="choice" data-each="o : f.options" data-class="is-on: o.on; is-off: o.off"><input type="radio" data-change="field-pick" data-attr="name: f.id; data-arg: o.arg; data-key: o.key; checked: o.on; disabled: o.off"><span class="choice-text"><span class="choice-name" data-text="o.name"></span><span class="row-sub" data-if="o.text" data-text="o.text"></span></span></label></div>
  <div data-use="form-field-foot"></div>
</fieldset>
<fieldset class="field picker" data-if="f.isChecks" data-attr="id: f.wrapId; aria-describedby: f.described">
  <legend class="field-label"><span data-text="f.label"></span> <span class="field-need" data-text="f.need"></span></legend>
  <button type="button" class="input picker-btn phone-only" data-act="field-open" data-attr="data-arg: f.arg; data-key: f.openKey; aria-expanded: f.open; aria-controls: f.listId; aria-disabled: f.busy"><span data-text="f.summary"></span><svg class="icon icon--16" aria-hidden="true"><use href="#icon-down"></use></svg></button>
  <div class="picker-list" data-class="is-open: f.open" data-attr="id: f.listId"><label class="check" data-each="o : f.options"><input type="checkbox" data-change="field-pick" data-attr="data-arg: o.arg; data-key: o.key; checked: o.on; disabled: f.busy"><span data-text="o.name"></span></label></div>
  <div data-use="form-field-foot"></div>
</fieldset>`);

  /* 필드 아래 한 줄: 왼쪽에 오류나 도움말, 오른쪽에 글자 수 */
  Template.define("form-field-foot", `
<div class="field-foot" data-attr="data-live: f.footId">
  <p class="field-error" data-if="f.error" data-attr="id: f.errorId" data-text="f.error"></p>
  <p class="field-help" data-if="f.help" data-attr="id: f.helpId; data-temp: f.helpTemp" data-text="f.help"></p>
  <p class="field-count" data-if="f.count" data-class="warn-text: f.over"><span class="visually-hidden">글자 수</span> <span data-text="f.count"></span></p>
</div>`);

  /* 오류 요약. 제출했을 때 고칠 곳이 있으면 폼 맨 위에 나오고 초점을 받는다. 항목을 누르면 그 칸으로 간다 */
  Template.define("form-errors", `
<div data-attr="data-live: form.errorsId"><div class="notice notice--warn form-errors" tabindex="-1" role="alert" data-if="form.errors" data-attr="data-key: form.errorsId"><svg class="icon" aria-hidden="true"><use href="#icon-alert"></use></svg><div class="notice-body"><p class="notice-title">고칠 곳이 있어요</p><ul><li data-each="e : form.errors"><button type="button" class="link-btn" data-act="field-focus" data-attr="data-arg: e.wrapId" data-text="e.text"></button></li></ul></div></div></div>`);

  Template.define("leave-dialog", `
<dialog class="dialog" data-modal data-close="leave-stay" aria-labelledby="leave-title">
  <div class="dialog-head"><h2 class="dialog-title" id="leave-title" data-text="leave.title"></h2></div>
  <div class="dialog-body"><p data-text="leave.text"></p><p data-if="leave.more" data-text="leave.more"></p></div>
  <div class="dialog-foot"><button type="button" class="btn btn--neutral" data-act="leave-stay" data-text="leave.stay"></button><button type="button" class="btn btn--danger-fill" data-act="leave-go" data-text="leave.go"></button></div>
</dialog>`);

  const BOX = ["text", "number", "date", "time", "datetime-local", "password", "area", "select"];
  const INT_MAX = 2147483647;
  const size = v => [...String(v)].length;   /* 서버와 같게 코드 포인트로 센다 */
  const sizeOf = (d, v) => size(d.trim ? String(v || "").trim() : v || "");   /* 앞뒤 공백을 빼고 보내는 칸(d.trim)은 뺀 값으로 센다 */
  const values = (ctx, id) => (ctx.ui.forms || {})[id] || {};
  const put = (ctx, id, name, value) => { ctx.ui.forms = { ...ctx.ui.forms, [id]: { ...values(ctx, id), [name]: value } }; };
  const blank = v => v == null || (Array.isArray(v) ? !v.length : !String(v).trim());

  /* 이름 뒤의 은·는. 받침이 있으면 은 */
  const topic = word => word + ((word.charCodeAt(word.length - 1) - 0xac00) % 28 ? "은" : "는");
  /* 필드 하나를 검사해 고칠 말을 돌려준다. d.check(값, 전체 값)로 화면마다 다른 규칙을 더한다. 잠근 칸(d.lock)은 검사하지 않는다 */
  function problem(d, all) {
    const v = all[d.name];
    if (d.lock) return null;
    if ((d.off && d.off(all)) || (d.none && all[d.name + ":none"])) return null;
    if (blank(v)) return d.need ? (typeof d.empty === "function" ? d.empty(all) : d.empty) : null;
    if (d.max && sizeOf(d, v) > d.max) return `${topic(d.label)} ${d.max.toLocaleString("ko-KR")}자까지 적을 수 있어요.`;
    if (d.kind === "number" && (!/^\d+$/.test(v.trim()) || Number(v) < (d.min || 0))) return `${topic(d.label)} ${d.min || 0} 이상의 숫자로 입력해 주세요.`;
    const wrong = (d.check && d.check(v, all)) || null;   /* 화면의 규칙이 서버의 가장 큰 수보다 먼저다 */
    if (!wrong && d.kind === "number" && Number(v) > INT_MAX) return `${topic(d.label)} ${INT_MAX.toLocaleString("ko-KR")} 이하의 숫자로 입력해 주세요.`;
    return wrong;
  }
  const problems = (defs, all) => defs.map(d => ({ d, text: problem(d, all) })).filter(x => x.text);

  /* 화면에 그릴 값. opt = {busy, server: {필드 이름: 서버가 돌려준 오류}} */
  function model(ctx, id, defs, opt = {}) {
    const all = values(ctx, id);
    const tried = !!(ctx.ui.tried || {})[id];
    const f = {};
    const list = [];
    defs.forEach(d => {
      const v = all[d.name];
      const noneOn = !!(d.none && all[d.name + ":none"]);
      const off = !!(d.off && d.off(all));
      const over = d.max && sizeOf(d, v) > d.max;
      const text = (tried || over) ? problem(d, all) : null;
      const error = text || (opt.server || {})[d.name] || null;
      const key = `${id}-${d.name}`;
      /* 여러 칸에 똑같이 나오는 말(d.named)은 요약에서만 칸 이름을 앞에 붙인다(U90) */
      if (tried && text) list.push({ wrapId: "f-" + key, text: text === d.named ? `${d.label}: ${text}` : text });
      const fixed = opt.busy || d.lock || null;   /* 처리 중이거나 고칠 수 없는 칸 */
      const optionsOf = list => (list || []).map(o => ({ ...o, off: fixed || o.off || null, on: d.kind === "checks" ? (v || []).includes(o.id) : v === o.id, arg: `${id}/${d.name}/${o.id}`, key: `${key}-${o.id}` }));
      const options = optionsOf(d.options);
      const groups = (d.groups || []).map(g => ({ name: g.name, options: optionsOf(g.options) }));   /* 긴 목록(select)을 묶어 보일 때 */
      f[d.name] = {
        id: key, wrapId: "f-" + key, footId: "foot-" + key, listId: "list-" + key, arg: `${id}/${d.name}`, label: d.label, need: d.need ? "(필수)" : d.need === false ? "(선택)" : "",
        isBox: BOX.includes(d.kind), isInput: BOX.includes(d.kind) && !["area", "select"].includes(d.kind), isArea: d.kind === "area", isSelect: d.kind === "select", isChoice: d.kind === "choice", isChecks: d.kind === "checks",
        type: d.kind === "number" ? "text" : d.kind, mode: d.kind === "number" ? "numeric" : null, auto: d.auto || "off", rows: d.rows || 4, unit: d.unit, size: d.kind === "number" || d.kind === "time" ? "field--short" : "",
        /* 최댓값이 있어야 연도를 네 자리에서 끊고 월로 넘어간다 */
        last: d.kind === "date" ? "9999-12-31" : d.kind === "datetime-local" ? "9999-12-31T23:59" : null,
        value: noneOn || off ? "" : v || "", busy: opt.busy || null, fixed, disabled: fixed || noneOn || off || null, options, groups, none: d.none, noneOn, noneKey: key + "-none",
        open: ctx.ui.openField === `${id}/${d.name}`, openKey: key + "-open", summary: options.filter(o => o.on).map(o => o.name).join(", ") || "골라 주세요",
        error, errorId: "error-" + key, invalid: error ? "true" : null, any: d.any || "골라 주세요", help: d.help, helpTemp: d.helpTemp, helpId: "help-" + key, described: [error && "error-" + key, d.help && "help-" + key, d.lock && d.why].filter(Boolean).join(" ") || null,
        count: d.max ? `${sizeOf(d, v).toLocaleString("ko-KR")} / ${d.max.toLocaleString("ko-KR")}자` : null, over
      };
    });
    return { f, values: all, busy: opt.busy || null, errors: list.length ? list : null, errorsId: "errors-" + id };
  }
  /* 제출. 고칠 곳이 있으면 요약에 초점을 두고 false, 없으면 true */
  function ready(ctx, id, defs) {
    if (!problems(defs, values(ctx, id)).length) return true;
    ctx.set({ tried: { ...ctx.ui.tried, [id]: true } }, "errors-" + id);
    return false;
  }
  const clear = (ctx, id) => { ctx.ui.forms = { ...ctx.ui.forms, [id]: undefined }; ctx.ui.tried = { ...ctx.ui.tried, [id]: false }; };
  /* 저장하지 않은 입력이 있는지. 화면이 처음부터 채워 둔 값(base)과 같으면 입력한 것이 아니다 */
  const dirty = (ctx, id, base = {}) => Object.entries(values(ctx, id)).some(([k, v]) => String(v || "") !== String(base[k] || ""));

  /* 한 칸을 고치면 다른 칸도 따라 바뀌는 화면(시작을 고르면 종료를 채움)이 쓴다. fn(ctx, 고친 칸 이름) */
  const watchers = {};
  const watch = (id, fn) => { watchers[id] = fn; };
  /* 화면이 대신 값을 넣고 따라 바뀔 칸까지 맞춘다 */
  const fill = (ctx, id, patch) => Object.entries(patch).forEach(([k, v]) => { put(ctx, id, k, v); changed(ctx, id, k); });
  const changed = (ctx, id, name) => { if (watchers[id]) watchers[id](ctx, name); };

  Object.assign(Frame.inputs, {
    field: (ctx, value, el, e) => { const [id, name] = el.dataset.arg.split("/"); put(ctx, id, name, value); changed(ctx, id, name); if (!e.isComposing) ctx.live(); }
  });
  Object.assign(Frame.actions, {
    "field-select": (ctx, value, el) => { const [id, name] = el.dataset.arg.split("/"); put(ctx, id, name, value); changed(ctx, id, name); ctx.set({}); },
    "field-pick": (ctx, value, el) => {
      const [id, name, option] = el.dataset.arg.split("/");
      const now = values(ctx, id)[name];
      put(ctx, id, name, el.type === "radio" ? option : el.checked ? (now || []).concat(option) : now.filter(x => x !== option));
      ctx.set({});
    },
    "field-none": (ctx, value, el) => { const [id, name] = el.dataset.arg.split("/"); put(ctx, id, name + ":none", el.checked); ctx.set({}); },
    "field-open": (ctx, arg) => ctx.set({ openField: ctx.ui.openField === arg ? null : arg }),
    "field-focus": (ctx, wrapId) => {
      const box = document.getElementById(wrapId);
      const el = box && [...box.querySelectorAll("input, textarea, select, button")].find(x => x.getClientRects().length && !x.disabled);
      if (el) { (box.getClientRects().length ? box : el).scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); }
    },
    "leave-stay": ctx => ctx.set({ leaving: null }),
    /* 나가기: 입력을 버리고 가려던 곳으로 가거나 하려던 동작을 한다. 처리 중이던 일은 나가도 끝난다 */
    "leave-go": ctx => { const to = ctx.ui.leaving; const href = to.busy ? ctx.finish(to.href) : to.href; Object.assign(ctx.ui, { leaving: null, forms: {}, tried: {} }); if (to.back) ctx.back(2); else if (href) ctx.follow(href); else ctx.act(to.act, to.arg); }
  });
  /* 버튼으로 입력을 접을 때도 같은 확인을 거친다 */
  const leave = (ctx, act, arg) => (ctx.dirty() ? ctx.set({ leaving: { act, arg }, menu: null }) : ctx.act(act, arg));
  /* 화면을 나가는 것이 아니면 누른 일을 말한다(U150) */
  const losing = ({ act, arg }) => (act === "load" || act === "reload" ? { text: "저장하지 않고 다시 읽으면 입력한 내용을 다시 불러올 수 없어요.", go: "다시 읽기" }
    : String(arg).startsWith("coachOff/") ? { text: "계속하면 고르던 업무는 저장되지 않아요. 비활성화할지는 다음 창에서 한 번 더 물어요.", go: "계속하기" }
    : { text: "저장하지 않고 나가면 입력한 내용을 다시 불러올 수 없어요.", go: "나가기" });
  /* ui.leaving.busy: 처리 중에 나가려는 것(CM 4.2절). 처리가 먼저 끝나면 물음은 저절로 닫힌다. 다른 창 위에 떠야 해서 overlays의 맨 뒤에 둔다 */
  Frame.overlays.push((ctx, model) => {
    const to = ctx.ui.leaving;
    if (!to) return null;
    model.leave = to.busy ? { title: "처리 중인 일이 있어요", text: "지금 나가도 처리는 계속돼요. 결과는 이 화면에서 바로 확인할 수 없어요.", more: ctx.apart() ? "따로 입력하던 내용은 사라져요." : null, stay: "기다리기", go: "나가기" }
      : { title: "입력한 내용이 사라져요", stay: "계속 입력하기", ...losing(to) };
    return "leave-dialog";
  });
  return { model, ready, values, put, clear, dirty, leave, watch, fill };
})();
