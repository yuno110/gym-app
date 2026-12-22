/* 수업 일정(왼쪽 목록). 수업 상세(흐름 4)와 수업 수정(흐름 8)이 함께 쓴다 */
"use strict";
const ClassList = (() => {
  Template.define("class-list", `
<section class="list-pane" data-scroll="list" aria-labelledby="list-title">
  <div class="list-head">
    <div class="list-title">
      <h1 class="heading" id="list-title">수업 일정</h1>
      <div class="list-title-actions">
        <button type="button" class="btn btn--icon btn--neutral" data-act="reload-list" data-key="reload-list" aria-label="수업 일정 다시 읽기"><svg class="icon" aria-hidden="true"><use href="#icon-refresh"></use></svg></button>
        <a class="btn btn--primary" data-if="list.canOpen" data-attr="href: list.create; aria-disabled: list.locked; aria-describedby: list.lockedBy"><svg class="icon" aria-hidden="true"><use href="#icon-plus"></use></svg>수업 개설</a>
      </div>
    </div>
    <div class="date-nav">
      <button type="button" class="btn btn--icon btn--neutral" data-act="day-prev" data-key="day-prev" data-attr="aria-label: list.prevLabel"><svg class="icon" aria-hidden="true"><use href="#icon-back"></use></svg></button>
      <label class="btn btn--neutral date-pick"><span class="visually-hidden">날짜 고르기</span><span aria-hidden="true" data-text="list.dateLabel"></span><svg class="icon icon--16" aria-hidden="true"><use href="#icon-down"></use></svg><input class="date-input" type="date" data-key="day" data-change="day" data-attr="value: list.date"></label>
      <button type="button" class="btn btn--icon btn--neutral" data-act="day-next" data-key="day-next" data-attr="aria-label: list.nextLabel"><svg class="icon" aria-hidden="true"><use href="#icon-right"></use></svg></button>
      <button type="button" class="btn" data-act="day-today" data-key="day-today">오늘</button>
    </div>
    <div class="list-options">
      <div class="segment" role="group" aria-label="보기 방식"><button type="button" class="segment-item" data-act="span" data-arg="day" data-key="span-day" data-attr="aria-pressed: list.isDay">하루</button><button type="button" class="segment-item" data-act="span" data-arg="week" data-key="span-week" data-attr="aria-pressed: list.isWeek">주</button></div>
      <label class="check"><input type="checkbox" data-change="hide" data-key="hide" data-attr="checked: list.hide"><span>미노출·폐강 숨기기</span></label>
    </div>
    <div class="list-note"><div data-each="note : list.notes" data-use="notice"></div></div>
  </div>
  <div class="list-body" data-class="is-refreshing: list.refreshing">
    <div data-use="block" data-with="block: list.block" data-if="list.block"></div>
    <ul class="rows" data-if="list.rows"><li class="row class-row" data-each="c : list.rows" data-class="is-current: c.current"><div class="class-line"><div data-use="class-row"></div></div></li></ul>
    <!-- 주 보기: 날짜별로 묶는다. 휴대폰은 오늘만 펼쳐 둔다 -->
    <details class="day-group" data-each="d : list.days" data-attr="open: d.open">
      <summary><span class="day-name" data-text="d.label"></span><span class="chip" data-if="d.today">오늘</span><span class="muted" data-text="d.count"></span><svg class="icon icon--16" aria-hidden="true"><use href="#icon-down"></use></svg></summary>
      <ul class="rows" data-if="d.rows"><li class="row class-row" data-each="c : d.rows" data-class="is-current: c.current"><div class="class-line"><div data-use="class-row"></div></div></li></ul>
    </details>
  </div>
</section>`);

  /* 수업 한 줄: 시각, 제목, 상태, 종류·강사, 인원 */
  Template.define("class-row", `
  <p class="class-time"><span class="row-name" data-text="c.start"></span><span class="row-sub" data-text="c.endLabel"></span></p>
  <div class="class-body">
    <div class="class-top"><a class="row-link row-name" data-attr="href: c.href; aria-current: c.current" data-text="c.title"></a><span class="chips"><span class="chip" data-each="t : c.tags" data-class="t.tone" data-text="t.name"></span></span></div>
    <div class="class-bottom"><p class="row-sub"><span class="nowrap" data-text="c.type"></span> · <span class="nowrap" data-text="c.coachLabel"></span></p><p class="class-count" data-if="c.count"><strong data-class="warn-text: c.isFull" data-text="c.count"></strong><span class="muted" data-if="c.wait" data-text="c.wait"></span></p></div>
  </div>`);

  const { block } = Frame;
  const PHASE = { live: { name: "진행 중", tone: "chip--solid" }, ended: { name: "끝남", tone: "" } };
  const tags = c => [c.closed ? { name: "폐강", tone: "chip--warn" } : PHASE[c.phase], c.hidden && { name: "미노출", tone: "chip--line" }].filter(Boolean);
  const countOf = (ctx, c) => (c.closed ? c.count : Sample.rosterOf(c).confirmed.length) - (ctx.ui.removed || []).filter(id => id.startsWith(c.id + "-")).length;
  /* 보고 있는 날짜: 고른 날짜, 주소로 받은 날짜, 고른 수업의 날짜, 오늘 */
  const dateOf = ctx => ctx.ui.date || ctx.args.date || (Sample.classOf(ctx.args.k) || {}).date || Sample.TODAY;

  function model(ctx, { canManage, readOnly }) {
    const u = ctx.ui;
    const date = dateOf(ctx);
    const week = u.span === "week";
    const monday = Sample.addDays(date, -((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7));
    const line = c => ({ ...c, endLabel: "~" + c.endAt.slice(11), tags: tags(c), count: c.closed ? null : `${countOf(ctx, c)}/${c.cap}명`, isFull: countOf(ctx, c) >= c.cap, wait: !c.closed && (c.wait || c.waitCap) ? ` · 대기 ${Sample.rosterOf(c).waiting.length}/${c.waitCap}명` : null, current: c.id === ctx.args.k ? "true" : null, href: ctx.link(Frame.FILE.classes, { s: Sample.viewOf(c), k: c.id }) });
    const shown = Sample.classes.filter(c => !u.hide || (!c.closed && !c.hidden));
    const inDay = shown.filter(c => c.date === date).map(line);
    const days = week ? [0, 1, 2, 3, 4, 5, 6].map(n => Sample.addDays(monday, n)).map(d => { const rows = shown.filter(c => c.date === d).map(line); return { label: Sample.dayLabel(d), today: d === Sample.TODAY, count: rows.length ? rows.length + "개" : "수업 없음", rows: rows.length ? rows : null, open: ctx.layout() !== "phone" || d === Sample.TODAY }; }) : [];
    const create = ctx.link(Frame.FILE.classNew, { s: "new", date: week ? "" : date });   /* 하루 보기의 날짜를 시작 날짜로 넘긴다 */
    const listBlock = u.list === "loading" ? block.loading("수업 일정을 불러오고 있어요") : u.list === "error" ? block.error("수업 일정을 불러오지 못했어요", "reload-list")
      : !week && !inDay.length ? block.empty("이날은 수업이 없어요", null, { icon: "calendar", ...(canManage && !readOnly ? { href: create, actLabel: "수업 개설" } : {}) }) : null;
    const unit = week ? "주" : "날";
    return { canOpen: canManage, create, locked: readOnly || null, lockedBy: readOnly ? "suspend-note" : null, date, dateLabel: week ? `${monday.slice(5)} ~ ${Sample.addDays(monday, 6).slice(5)}` : Sample.dayLabel(date), prevLabel: `이전 ${unit}`, nextLabel: `다음 ${unit}`, isDay: !week, isWeek: week, hide: !!u.hide, refreshing: u.refreshing, block: listBlock,
      notes: u.stale ? [{ tone: "notice--warn", role: "alert", title: "새로 읽지 못했어요", text: "아래 내용은 최신이 아닐 수 있어요.", act: "reload-list", actLabel: "다시 시도" }] : [],
      rows: listBlock || week ? null : inDay, days: listBlock ? [] : days };
  }
  const move = (ctx, n) => ctx.set({ date: Sample.addDays(dateOf(ctx), n * (ctx.ui.span === "week" ? 7 : 1)), stale: false });
  const actions = {
    "day-prev": ctx => move(ctx, -1), "day-next": ctx => move(ctx, 1),
    "day-today": ctx => ctx.set({ date: Sample.TODAY, stale: false }),
    day: (ctx, v) => { if (v) ctx.set({ date: v }); },
    span: (ctx, v) => ctx.set({ span: v }),
    hide: (ctx, v, el) => ctx.set({ hide: el.checked }),
    "reload-list": ctx => { ctx.set({ refreshing: true, stale: false, list: ctx.ui.list ? "loading" : null, toast: null }); ctx.later(700, () => ctx.set({ refreshing: false, list: null })); }
  };
  return { model, tags, countOf, actions };
})();
