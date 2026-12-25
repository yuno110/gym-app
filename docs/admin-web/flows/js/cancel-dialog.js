/* 대리 취소 확인. 회원 상세(예약 줄)와 수업 상세(명단)에서 같은 창을 연다.
   ui.cancel = {id, phase}   phase: form | busy | stale(대조 불일치) | unknown(결과 확인 필요) | checking(대조 중) */
"use strict";
const CancelDialog = (() => {
  Template.define("cancel-dialog", `
<dialog class="dialog dialog--page" data-modal data-attr="data-close: cancel.closeAct" aria-labelledby="cancel-title">
  <div class="dialog-head"><h2 class="dialog-title" id="cancel-title">예약 대리 취소</h2><button type="button" class="btn btn--icon phone-only" data-act="cancel-close" aria-label="닫기" data-attr="aria-disabled: cancel.busyAria"><svg class="icon" aria-hidden="true"><use href="#icon-close"></use></svg></button></div>
  <div class="dialog-body" data-scroll="cancel">
    <div data-use="block" data-with="block: cancel.block" data-if="cancel.block"></div>
    <div data-each="note : cancel.notes" data-use="notice"></div>
    <dl class="facts" data-if="cancel.show">
      <dt>회원</dt><dd><span data-text="cancel.name"></span> <span class="chip" data-class="cancel.chip" data-text="cancel.status"></span><br><span data-text="cancel.phone"></span></dd>
      <dt>수업</dt><dd><span data-text="cancel.title"></span><br><span data-text="cancel.when"></span></dd>
      <dt data-if="cancel.pass">수강권</dt><dd data-if="cancel.pass"><span data-text="cancel.pass.name"></span> <span class="chip" data-if="cancel.pass.mark" data-text="cancel.pass.mark"></span><br><span data-text="cancel.pass.period"></span><br><span data-text="cancel.pass.left"></span></dd>
    </dl>
    <div class="notice notice--warn" data-if="cancel.warning"><svg class="icon" aria-hidden="true"><use href="#icon-alert"></use></svg><div class="notice-body"><p class="notice-title" data-text="cancel.warningTitle"></p><label class="check"><input type="checkbox" data-key="cancel-ack" data-change="cancel-ack" data-attr="checked: cancel.ack; disabled: cancel.busy"><span>확인했어요</span></label><p id="cancel-ack-help" data-if="cancel.needsAck">“확인했어요”를 선택해야 예약을 취소할 수 있어요.</p></div></div>
    <section class="dialog-section" data-if="cancel.show"><h3 class="field-label">취소하면</h3><ul class="effects"><li data-each="e : cancel.effects" data-text="e"></li></ul></section>
    <div data-use="reason-field" data-if="cancel.show"></div>
  </div>
  <div class="dialog-foot">
    <button type="button" class="btn btn--neutral wide-only" data-act="cancel-close" data-attr="aria-disabled: cancel.busyAria">닫기</button>
    <button type="button" class="btn btn--danger-fill" data-if="cancel.canRun" data-act="cancel-run" data-key="cancel-run" data-attr="aria-disabled: cancel.blocked; aria-busy: cancel.busyAria; aria-describedby: cancel.blockedBy"><span class="spinner" aria-hidden="true" data-if="cancel.busy"></span><span data-text="cancel.runLabel"></span></button>
    <button type="button" class="btn btn--primary" data-if="!cancel.canRun & cancel.backLabel" data-act="cancel-close" data-text="cancel.backLabel"></button>
  </div>
</dialog>`);

  const passFor = (memberId, cls) => {
    const list = Sample.passesOf(memberId);
    return list[0] && { ...list[0], cls };
  };
  /* 창에 보일 값. row = {id, member, cls}. known은 수업 정보(Y2)를 읽었는지 */
  function model(ctx, row, { perms, suspended, known = true }) {
    const c = ctx.ui.cancel;
    const { member, cls } = row;
    const isApp = ctx.role === "app";
    const ended = cls.phase === "ended";
    const busy = c.phase === "busy";
    const base = perms.includes("pass") ? passFor(member.id, cls) : null;
    const pass = base && (c.unusable ? { ...base, mark: "회수됨" } : base);
    const effects = [
      !perms.includes("pass") ? "예약이 취소되고 횟수가 1회 복구돼요. 기간제 수강권은 횟수가 바뀌지 않아요." : base && base.kind === "기간제" ? "예약이 취소돼요. 기간제 수강권은 횟수가 바뀌지 않아요." : "예약이 취소되고 횟수가 1회 복구돼요.",
      "회원의 취소 가능 횟수는 줄지 않아요.",
      ended ? "회원에게 지난 기록을 취소했다는 알림이 가요." : "회원에게 수업 취소 알림이 가요.",
      "누가 언제 왜 취소했는지 이력에 남아요."
    ];
    if (suspended) effects.push("센터 정지 중에는 빈자리가 나도 대기자가 자동으로 확정되지 않아요. 대기 순서는 그대로예요.", "정지 중에도 취소 마감이 되면 남은 대기는 끝나고 대기 종료 알림이 가요.", "복구하면 취소 마감 전인 수업만 기존 순서대로 다시 확인해 확정해요.");
    else if (perms.includes("schedule") && known) effects.push(cls.cancelClosed ? "취소 마감이 지나 빈자리가 대기자에게 넘어가지 않아요." : "빈자리는 대기 1순위 회원에게 자동으로 넘어가요.");
    else effects.push("취소 마감 전이면 빈자리가 대기 1순위 회원에게 자동으로 넘어가고, 마감 뒤면 넘어가지 않아요.");
    const notes = [];
    if (c.phase === "stale") notes.push({ tone: "notice--warn", role: "alert", title: "그사이 예약이 바뀌었어요", text: "취소하지 않았어요. 돌아가서 바뀐 예약을 확인해 주세요." });
    if (c.phase === "unknown") notes.push({ tone: "notice--warn", role: "alert", title: "취소됐는지 확인하지 못했어요", text: "다시 취소하지 마세요. 예약과 명단을 확인해 보고, 계속 확인되지 않으면 운영자에게 문의해 주세요." });
    if (c.phase === "error") notes.push({ tone: "notice--warn", role: "alert", title: "잠시 문제가 생겼어요", text: "취소하지 않았어요. 잠시 뒤 다시 시도해 주세요." });
    const form = ["form", "busy", "error"].includes(c.phase);
    const needsAck = !!c.unusable && !ctx.ui.cancelAck;
    return {
      cancel: {
        block: c.phase === "checking" ? Frame.block.loading("예약을 확인하고 있어요") : null, show: form, notes, busy, busyAria: busy || null,
        name: member.name, status: Sample.statusName[member.status], chip: member.status === "active" ? "chip--accent" : "", phone: member.phone,
        title: cls.title, when: `${Sample.dayLabel(cls.date)} ${cls.start}~${cls.end}`,
        pass: pass && { name: pass.name, mark: pass.mark, period: `${pass.from} ~ ${pass.to}`, left: pass.kind === "기간제" ? "무제한" : `${pass.left} / ${pass.total}회 남음` },
        warning: form && !!c.unusable, warningTitle: base && base.kind !== "기간제" ? "횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요" : "이 수강권은 지금 쓸 수 없어요", ack: !!ctx.ui.cancelAck, needsAck, effects: effects,
        canRun: form, blocked: busy || needsAck || null, blockedBy: needsAck ? "cancel-ack-help" : null, runLabel: busy ? "취소하는 중" : "예약 취소",
        backLabel: c.phase === "checking" ? null : "돌아가기", closeAct: busy ? "none" : "cancel-close"
      },
      reason: Frame.reason(ctx, { need: isApp || ended ? "(필수)" : "(선택)", busy })
    };
  }
  const required = (ctx, cls) => ctx.role === "app" || cls.phase === "ended";
  const actions = {
    "cancel-open": (ctx, id) => ctx.set({ cancel: { id, phase: "form" }, reason: "", reasonError: false, cancelAck: false, menu: null, toast: null }),
    /* 결과를 모르는 채 닫으면 그 예약의 대리 취소만 막아 둔다 */
    "cancel-close": ctx => { const c = ctx.ui.cancel; ctx.set({ cancel: null, reasonError: false, ...(c && c.phase === "unknown" ? { unsure: Frame.unsure.add(ctx, "cancel/" + c.id) } : {}) }); },
    "cancel-ack": (ctx, v, el) => ctx.set({ cancelAck: el.checked }),
    /* done(ctx, id)는 흐름이 준다: 끝난 뒤 목록에서 빼거나 취소됨으로 보인다 */
    run(ctx, cls, done) {
      if (required(ctx, cls) && !(ctx.ui.reason || "").trim()) return ctx.set({ reasonError: true }, "reason");
      const c = ctx.ui.cancel;
      ctx.set({ cancel: { ...c, phase: "busy" }, reasonError: false });
      ctx.later(900, () => done(c.id));
    }
  };
  return { model, actions };
})();
