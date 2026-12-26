/* 수업과 수업 템플릿이 함께 쓰는 입력 칸: 종류, 제목, 설명, 강사, 정원, 대기 정원, 노출. 개설·수정(흐름 8)과 템플릿(흐름 9)이 쓴다 */
"use strict";
const ClassFields = (() => {
  const text = n => (n == null ? "" : String(n));
  const isDay = v => /^\d{4}-\d\d-\d\d$/.test(v || "");
  /* 수업이나 템플릿의 값을 입력 칸의 값으로, 입력 칸의 값을 저장할 값으로 바꾼다 */
  const from = x => ({ type: x.typeId, title: x.title, text: x.text, coach: x.coach, cap: text(x.cap), wait: text(x.waitCap), shown: x.hidden ? "hidden" : "shown" });
  const to = v => ({ typeId: v.type, title: v.title, text: v.text || "", coach: v.coach || "", cap: Number(v.cap), waitCap: (v.wait || "").trim() ? Number(v.wait) : null, hidden: v.shown === "hidden" });

  const title = () => ({ name: "title", label: "제목", kind: "text", need: true, max: 100, empty: "제목을 입력해 주세요." });
  const body = () => ({ name: "text", label: "설명", kind: "area", need: false, max: 2000, rows: 5 });
  const coach = more => ({ name: "coach", label: "강사 이름", kind: "text", need: false, max: 50, ...more });
  const cap = () => ({ name: "cap", label: "정원", kind: "number", unit: "명", need: true, min: 1, empty: "정원을 입력해 주세요." });
  const wait = () => ({ name: "wait", label: "대기 정원", kind: "number", unit: "명", need: false, help: "비우면 개설할 때의 예약 규칙을 따라요." });
  const shown = more => ({ name: "shown", label: "노출 여부", kind: "choice", need: true, empty: "노출과 미노출 중에 골라 주세요.", options: [{ id: "shown", name: "노출", text: "회원 앱 목록에 보여요" }, { id: "hidden", name: "미노출", text: "회원 앱 목록에 보이지 않아요" }], ...more });

  /* 종류 칸. 목록을 읽지 못해도 이미 정해진 종류(템플릿, 복사, 수정)는 이름을 보이고 바꾸지만 못하게 한다.
     ui.types = null | loading | error | empty. makeHref는 수업 종류 화면으로 가는 길이다 */
  function type(ctx, id, makeHref, more) {
    const state = ctx.ui.types;
    const now = Form.values(ctx, id).type;
    const def = { name: "type", label: "수업 종류", kind: "select", need: true, empty: "수업 종류를 골라 주세요.", options: Sample.classTypes, ...more };
    if (!state || def.lock) return { def };
    if (now && state !== "loading") return { def: { ...def, lock: true, help: "수업 종류 목록을 불러오지 못해 지금은 바꿀 수 없어요." } };
    return { def, block: state === "loading" ? Frame.block.loading("수업 종류를 불러오고 있어요")
      : state === "empty" ? Frame.block.empty("수업 종류를 먼저 만들어 주세요", "종류가 하나 이상 있어야 고를 수 있어요.", { icon: "calendar", href: makeHref, actLabel: "수업 종류 만들기" })
      : Frame.block.error("수업 종류를 불러오지 못했어요", "types-retry", { href: makeHref, hrefLabel: "수업 종류 만들기" }) };
  }
  const actions = id => ({ "types-retry": ctx => { ctx.set({ types: "loading" }); ctx.later(700, () => ctx.set({ types: null }, id + "-type")); } });
  const typeText = id => (Sample.classTypes.find(t => t.id === id) || { name: "" }).name;
  const waitText = n => (n == null ? "예약 규칙대로" : `${n.toLocaleString("ko-KR")}명`);
  return { from, to, title, body, coach, cap, wait, shown, type, actions, typeText, waitText, isDay };
})();
