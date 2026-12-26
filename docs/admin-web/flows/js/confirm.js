/* 확인창. 승인·등록·회수·신청처럼 "무엇을, 누구에게, 하면 생기는 일"을 보이고 실행하는 창은 모두 이 틀을 쓴다.
   ui.ask = {id: "동작/대상", phase}   phase: form | busy | error(일시 장애) | changed(그사이 바뀜) | unknown(결과 확인 필요)
   여는 버튼: data-act="ask-open" data-arg="동작/대상" data-key="ask-동작/대상". 실행은 화면의 "ask-run"이 받는다 */
"use strict";
const Confirm = (() => {
  Template.define("confirm-dialog", `
<dialog class="dialog" data-class="dialog--page: ask.page" data-modal data-attr="data-close: ask.closeAct" aria-labelledby="ask-title">
  <div class="dialog-head"><h2 class="dialog-title" id="ask-title" data-text="ask.title" data-attr="data-temp: ask.temp"></h2><button type="button" class="btn btn--icon phone-only" data-if="ask.page" data-act="ask-close" aria-label="닫기" data-attr="aria-disabled: ask.busyAria"><svg class="icon" aria-hidden="true"><use href="#icon-close"></use></svg></button></div>
  <div class="dialog-body" data-scroll="ask">
    <div data-each="note : ask.notes" data-use="notice"></div>
    <dl class="facts" data-if="ask.facts"><div class="fact" data-each="x : ask.facts"><dt data-text="x.name" data-attr="data-temp: x.temp"></dt><dd><span class="fact-line" data-each="l : x.lines" data-text="l.text" data-attr="data-temp: l.temp"></span></dd></div></dl>
    <p data-if="ask.text" data-text="ask.text" data-attr="data-temp: ask.textTemp"></p>
    <section class="dialog-section" data-if="ask.effects"><h3 class="field-label" data-text="ask.effectsTitle"></h3><ul class="effects"><li data-each="e : ask.effects" data-text="e.text" data-attr="data-temp: e.temp"></li></ul></section>
    <div data-use="reason-field" data-if="ask.needReason"></div>
  </div>
  <div class="dialog-foot">
    <button type="button" class="btn btn--neutral" data-if="ask.closeShown" data-class="wide-only: ask.page" data-act="ask-close" data-attr="aria-disabled: ask.busyAria" data-text="ask.closeLabel"></button>
    <button type="button" class="btn" data-if="ask.form" data-class="ask.runClass" data-act="ask-run" data-key="ask-run" data-attr="aria-disabled: ask.busyAria; aria-busy: ask.busyAria; aria-describedby: ask.runWhy"><span class="spinner" aria-hidden="true" data-if="ask.busy"></span><span data-text="ask.runLabel"></span></button>
    <button type="button" class="btn btn--primary" data-if="!ask.form" data-act="ask-close">돌아가기</button>
  </div>
</dialog>`);

  const warn = (title, text) => ({ tone: "notice--warn", role: "alert", title, text });
  function notesOf(phase, spec) {
    const rejects = { changed: spec.changed, ...spec.rejects };
    return rejects[phase] ? [warn(rejects[phase].title, rejects[phase].text)]
      : phase === "error" ? [warn("잠시 문제가 생겼어요", `${spec.verb}하지 않았어요. 잠시 뒤 다시 시도해 주세요.`)]
      : phase === "unknown" ? [warn(`${spec.verb}됐는지 확인하지 못했어요`, `다시 ${spec.verb}하지 마세요. ${spec.unknown} 계속 확인되지 않으면 ${spec.records ? "운영 기록을 확인해" : "운영자에게 문의해"} 주세요.`)] : [];
  }
  /* 확인창 없이 바로 저장하는 화면. ui.save = {id: "동작/대상", phase: busy|error|changed|unknown}. 실패는 화면 위쪽 안내로 보인다 */
  function save(ctx, id, done) {
    ctx.set({ save: { id, phase: "busy" }, toast: null }, "ask-" + id);
    ctx.later(900, done);
  }
  /* 저장 버튼에 붙일 값과 안내. 결과를 모르는 대상은 다른 화면에 다녀와도 막아 둔다 */
  function saving(ctx, id, spec) {
    const phase = ctx.ui.save && ctx.ui.save.id === id ? ctx.ui.save.phase : null;
    const lost = phase === "unknown" || Frame.unsure.has(ctx, id);
    const busy = phase === "busy";
    return { busy, lost, label: busy ? `${spec.verb}하는 중` : spec.run || spec.verb, notes: notesOf(lost ? "unknown" : phase, spec).map(n => ({ ...n, id: "save-note" })) };
  }
  /* spec = {title, verb: "승인", run: 실행 버튼 이름, danger, facts: [{name, lines, temp}], effectsTitle, effects, needReason,
             changed: {title, text}, unknown: 다시 하지 말라는 말 뒤에 붙일 확인 방법, records: 앱 관리자의 일이라 운영자 대신 운영 기록을 보게 함(U169), rejects: {단계 이름: {title, text}} error와 unknown도 여기에 적으면 그 말을 쓴다,
             heads: 실행은 막지 않고 미리 알릴 안내, text: 내용 아래 한 줄, small: 휴대폰에서도 가운데 작은 창, close·busyLabel: 버튼 이름, temp·textTemp: 제목·text가 임시 문구} */
  /* 줄은 글 또는 {text, temp}. temp는 새로 지은 임시 문구라는 표시다 */
  const wordOf = l => (typeof l === "string" ? { text: l } : l);
  const linesOf = list => (list || []).map(x => ({ ...x, lines: x.lines.map(wordOf) }));
  function model(ctx, spec) {
    const { phase } = ctx.ui.ask;
    const busy = phase === "busy";
    const form = ["form", "busy", "error"].includes(phase);
    const heads = form && spec.heads ? spec.heads.map((n, i) => ({ id: "ask-heads-" + i, ...n })) : [];
    const notes = notesOf(phase, spec).concat(heads);
    return {
      ask: { title: spec.title, notes, facts: linesOf(spec.facts), form, busy, busyAria: busy || null, closeAct: busy ? "none" : "ask-close", effectsTitle: spec.effectsTitle || `${spec.verb}하면`, effects: form && spec.effects ? spec.effects.map(wordOf) : null, text: form ? spec.text : null, textTemp: spec.textTemp, temp: spec.temp, page: !spec.small, closeShown: form || !spec.small, closeLabel: spec.close || "닫기", runWhy: heads.map(n => n.id).join(" ") || null, needReason: form && spec.needReason,
        runLabel: busy ? spec.busyLabel || `${spec.verb}하는 중` : spec.run || spec.verb, runClass: spec.danger ? "btn--danger-fill" : "btn--primary" },
      reason: Frame.reason(ctx, { need: "(필수)", busy })
    };
  }
  /* 실행. 사유가 필요한데 비었으면 사유 칸으로 가고, 아니면 처리 중을 보인 뒤 done을 부른다 */
  function run(ctx, needReason, done) {
    if (needReason && !(ctx.ui.reason || "").trim()) return ctx.set({ reasonError: true }, "reason");
    ctx.set({ ask: { ...ctx.ui.ask, phase: "busy" }, reasonError: false });
    ctx.later(900, done);
  }
  Object.assign(Frame.actions, {
    "ask-open": (ctx, id) => ctx.set({ ask: { id, phase: "form" }, reason: "", reasonError: false, menu: null, toast: null }),
    /* 결과를 모르는 채 닫으면 그 대상의 같은 동작만 막아 둔다 */
    "ask-close": ctx => { const { id, phase } = ctx.ui.ask; ctx.set({ ask: null, reasonError: false, ...(phase === "unknown" ? { unsure: Frame.unsure.add(ctx, id) } : {}) }, "ask-" + id); }
  });
  return { model, linesOf, run, save, saving, warn };
})();
