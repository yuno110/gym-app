/* 시안을 보는 도구. 제품 코드가 아니다. 상태 고르기, 화면 이동, 조작판을 맡는다.
   주소에 panel=0이 있으면 제품 화면만 그린다. 없으면 조작판을 그리고 그 안의 창(iframe)에 같은 파일을 panel=0으로 연다.
   그래서 조작판에서 고른 폭이 실제 화면 폭이 되고 CSS의 화면 폭 조건이 그대로 동작한다. */
"use strict";
const Proto = (() => {
  const FLOWS = [["flow-1-login.html", "1 로그인"], ["flow-2-centers.html", "2 센터 목록·상세"], ["flow-3-members.html", "3 회원 목록·상세"], ["flow-4-classes.html", "4 수업 일정·상세"], ["flow-5-dashboard.html", "5 대시보드와 계정"], ["flow-6-requests.html", "6 등록 신청"], ["flow-7-passes.html", "7 수강권"], ["flow-8-class-new.html", "8 수업 만들기"], ["flow-9-templates.html", "9 수업 종류·템플릿"], ["flow-10-notices.html", "10 공지"], ["flow-11-settings.html", "11 예약 규칙 설정"], ["flow-12-staff.html", "12 직원 관리"], ["flow-13-history.html", "13 처리 이력"], ["flow-14-center-form.html", "14 센터 생성·수정"], ["flow-15-accounts.html", "15 관리자 계정"]];
  const APP_ONLY = ["flow-2-centers.html", "flow-14-center-form.html", "flow-15-accounts.html"];   /* 앱 관리자만 쓰는 흐름 */
  const ROLES = [["head", "최고 관리자"], ["coach", "코치(권한 적음)"], ["app", "앱 관리자"]];
  const WIDTHS = [["fit", "창에 맞춤"], ["1440", "PC 1440"], ["1024", "태블릿 가로 1024"], ["768", "태블릿 세로 768"], ["360", "휴대폰 360"]];
  const COMMON_STATES = [
    { id: "all", group: "공통 틀", name: "전체 탭 화면", ref: "CM 2.3절, U58" },
    { id: "denied", group: "공통 틀", name: "볼 수 없는 화면", ref: "AS 2.1절 ⑤" }
  ];
  const query = new URLSearchParams(location.search);
  const file = location.pathname.split("/").pop();
  const inFrame = window.parent !== window;

  function start(flow) {
    flow.states = flow.states.concat(flow.noFrame ? [] : COMMON_STATES);
    if (query.get("panel") === "0") app(flow); else viewer(flow);
  }

  /* ---------- 제품 화면 ---------- */
  function app(flow) {
    const root = document.getElementById("app");
    const jobs = new Set();   /* 끝나기를 기다리는 읽기와 처리 */
    let quiet = false;        /* 떠난 화면의 처리를 마저 끝내는 동안에는 그리거나 옮기지 않는다 */
    let opener = null;
    let toastTimer = 0;
    const TOAST_MS = 4000;
    const find = id => flow.states.find(s => s.id === id);
    const ctx = {
      ui: {}, args: {}, s: "", role: "head",
      link(target, args) {
        const p = new URLSearchParams();
        /* stop(정지 센터), center(앱 관리자가 들어간 센터), log(그동안 바꾼 일)는 화면을 옮겨도 이어진다 */
        const keep = { stop: ctx.args.stop, center: ctx.args.center, log: ctx.args.log };
        Object.entries({ ...keep, ...args, role: args.role || ctx.role, panel: "0" }).forEach(([k, v]) => { if (v) p.set(k, v); });
        return (target || file) + "?" + p;
      },
      go(s, args = {}, ui) {
        if (quiet) return;
        const role = args.role || ctx.role;
        enter({ ...args, s, role }, ui);
        /* instead: 볼 수 없게 된 화면을 다른 화면으로 바꿔 연다. 뒤로 가기로 그 화면에 다시 들어가지 않는다 */
        (ui && ui.instead ? swap : push)(ctx.link(null, { ...args, s: ctx.s, say: "" }));
        if (!ui || !ui.keepScroll) window.scrollTo(0, 0);
      },
      set(patch, focus) {
        Object.assign(ctx.ui, patch);
        if (quiet) return;
        const { leaving, account } = ctx.ui;
        const busy = Frame.working(ctx);
        if (patch.leaving) ctx.ui.leaving = { ...leaving, busy };
        /* 묻는 사이에 처리가 끝났으면 물음을 거두고 결과를 보인다 */
        else if (!busy && leaving && leaving.busy) ctx.ui.leaving = null;
        if (!busy && account && account.waiting) ctx.ui.account = null;
        if ("toast" in patch) armToast();
        render(focus);
      },
      /* 승인·개설·회수처럼 여러 화면에 보일 변화를 주소의 log에 적는다. 예시 자료(Sample)가 이것을 읽어 목록과 횟수를 맞춘다 */
      record(change) {
        const why = ctx.role === "app" && change.t !== "unsure" ? (ctx.ui.reason || "").trim() : "";
        ctx.args.log = JSON.stringify(Sample.log.concat({ ...change, by: ctx.role, cn: Sample.here, ...(why ? { why } : {}) }));
        Sample.log = JSON.parse(ctx.args.log);
      },
      /* 글자를 넣는 동안에는 화면을 다시 그리지 않고 data-live가 붙은 자리(글자 수, 오류, 요약)만 바꾼다. 날짜 칸의 입력이 끊기지 않는다 */
      live() {
        const next = part(view());
        const fresh = new Map([...next.querySelectorAll("[data-live]")].map(el => [el.dataset.live, el]));
        root.querySelectorAll("[data-live]").forEach(el => { const now = fresh.get(el.dataset.live); if (now && !now.isEqualNode(el)) el.replaceWith(now); });
        next.querySelectorAll("input[id], textarea[id], select[id]").forEach(el => {
          const old = root.querySelector("#" + CSS.escape(el.id));
          if (!old) return;
          ["aria-invalid", "aria-describedby"].forEach(a => el.hasAttribute(a) ? old.setAttribute(a, el.getAttribute(a)) : old.removeAttribute(a));
          /* 지금 입력하는 칸이 아니면 따라 바뀐 값과 막힘도 맞춘다 */
          if (old === document.activeElement) return;
          old.disabled = el.disabled;
          if (el.tagName !== "SELECT" && old.type !== "checkbox" && old.type !== "radio" && old.value !== el.value) old.value = el.value;
        });
      },
      /* 저장하지 않은 입력이 있으면 먼저 묻고 옮긴다. ask는 물은 뒤 할 일을 적은 값이다 */
      dirty: () => !!(flow.dirty && flow.dirty(ctx)),
      /* 처리 중에 보내지 않은 입력이 따로 남아 있는지. flow.apart는 화면의 입력과 상관없는 동작 이름이다 */
      apart: () => ctx.dirty() && (!ctx.ui.ask || ctx.ui.ask.phase !== "busy" ? !(ctx.ui.save && ctx.ui.save.phase === "busy") : (flow.apart || []).includes(ctx.ui.ask.id.split("/")[0])),
      /* 화면을 나가도 처리는 계속된다. 남은 처리를 화면 없이 끝내고, 그 결과(log)를 담은 주소를 돌려준다 */
      finish(href) {
        quiet = true;
        try { [...jobs].forEach(job => { clearTimeout(job.id); job.fn(); }); } finally { quiet = false; jobs.clear(); }
        if (!href || !ctx.args.log) return href;
        const url = new URL(href, location.href);
        url.searchParams.set("log", ctx.args.log);
        return url.pathname.split("/").pop() + url.search;
      },
      follow, back,
      act: (name, arg) => act(name, arg),
      later(ms, fn) { if (quiet) return; const job = { fn }; job.id = setTimeout(() => { jobs.delete(job); fn(); }, ms); jobs.add(job); },
      layout: () => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim(),
      leave(href) { if (quiet) return; if (inFrame) window.parent.postMessage({ proto: "leave", href }, "*"); else location.href = href; }
    };
    /* 결과 알림은 잠시 뒤 저절로 사라진다. 입력 중일 수 있어 화면을 다시 그리지 않고 알림만 뺀다 */
    function armToast() {
      clearTimeout(toastTimer);
      if (ctx.ui.toast) toastTimer = setTimeout(() => { ctx.ui.toast = null; const el = root.querySelector(".toast"); if (el) el.remove(); }, TOAST_MS);
    }
    /* 결과를 모르는 변경은 같은 화면 안에서 다른 대상을 보고 와도 기억한다 */
    const carried = () => (ctx.ui.unsure ? { unsure: ctx.ui.unsure } : {});
    function enter(args, ui) {
      jobs.forEach(job => clearTimeout(job.id)); jobs.clear();
      const state = find(args.s) || find(flow.first);
      ctx.s = state.id;
      ctx.role = ROLES.some(r => r[0] === args.role) ? args.role : (state.args || {}).role || flow.role || "head";
      ctx.args = { ...state.args, ...args };
      if (typeof Sample !== "undefined") Sample.here = ctx.args.center || (ctx.args.stop ? "c5" : "");
      if (typeof Sample !== "undefined") try { Sample.log = JSON.parse(ctx.args.log || "[]"); } catch (e) { Sample.log = []; }
      ctx.ui = { ...structuredClone(state.ui || {}), ...ui };
      if (flow.enter && !Frame.COMMON[ctx.s]) flow.enter(ctx);   /* 화면이 처음부터 채워 둘 값 */
      if (ctx.args.say) { ctx.ui.toast = Frame.SAY[ctx.args.say]; delete ctx.args.say; }
      armToast();
      render();
    }
    function part(view) {
      const page = document.createDocumentFragment();
      const model = view.model;
      if (view.frame) {
        model.frame = Frame.model(ctx, { sub: view.sub, ...view.frame });
        page.append(Template.render("frame", model));
        page.querySelector("[data-use-slot]").append(Template.render(view.template, model));
        page.querySelector("[data-use-slot]").removeAttribute("data-use-slot");
      } else page.append(Template.render(view.template, model));
      (view.dialogs || []).concat(view.frame ? Frame.overlays.map(fn => fn(ctx, model)).filter(Boolean) : []).forEach(id => page.append(Template.render(id, model)));
      return page;
    }
    function view() {
      const common = !flow.noFrame && Frame.COMMON[ctx.s];
      if (!common) return flow.view(ctx);
      const v = common(ctx);
      return { template: v.template, sub: v.sub, model: v, frame: { pane: "full", ...(flow.frame ? flow.frame(ctx) : {}) } };
    }
    /* 링크를 따라간다. 같은 흐름이면 화면만 바꾸고 다른 흐름이면 그 파일을 연다 */
    function follow(href) {
      if (quiet) return;
      const url = new URL(href, location.href);
      if (url.pathname !== location.pathname) return ctx.leave(href);
      const args = Object.fromEntries(url.searchParams);
      delete args.panel;
      ctx.go(args.s, args, carried());
    }
    /* data-key가 없는 링크와 버튼은 모양과 글로 다시 찾는다. 닫힌 메뉴 안에 있던 것이면 그 메뉴를 연 버튼을 찾는다 */
    const looks = el => [el.tagName, el.className, el.getAttribute("aria-label") || el.textContent.trim()].join("|");
    const alike = (box, look) => [...box.querySelectorAll("a, button")].filter(el => looks(el) === look);
    function spotOf(el) {
      if (!el || !root.contains(el)) return null;
      if (el.dataset.key) return { key: el.dataset.key };
      const menu = el.closest(".menu");
      const toggle = menu && menu.querySelector("[aria-expanded][data-key]");
      return { look: looks(el), nth: alike(root, looks(el)).indexOf(el), key: toggle && toggle.dataset.key };
    }
    function locate(box, spot) {
      const seen = el => el && el.getClientRects().length;
      const same = spot.look && alike(root, spot.look)[spot.nth];
      return seen(same) && box.contains(same) ? same : spot.key && [...box.querySelectorAll(`[data-key="${CSS.escape(spot.key)}"]`)].find(seen);
    }
    function render(focus) {
      const active = document.activeElement;
      const next = view();
      /* 확인창을 열면 연 버튼을 기억했다가 닫을 때 그 버튼으로 초점을 돌려준다 */
      const page = part(next);
      const hadDialog = !!root.querySelector("dialog[open]");
      const hasDialog = !!page.querySelector("dialog");
      const here = spotOf(active);
      if (!hadDialog && hasDialog) opener = here;
      const spot = focus ? { key: focus } : hadDialog && !hasDialog ? opener : here;
      const caret = active && active.selectionStart;
      const scrolls = [...root.querySelectorAll("[data-scroll]")].map(el => [el.dataset.scroll, el.scrollTop]);
      root.replaceChildren(page);
      root.querySelectorAll("dialog[data-modal]").forEach(d => {
        d.showModal();
        d.addEventListener("cancel", e => { e.preventDefault(); act(d.dataset.close, null, d); });
        /* 브라우저가 막기를 무시하고 닫았을 때: 처리 중이면 다시 열고, 아니면 닫는 동작을 한다 */
        d.addEventListener("close", () => { if (!d.isConnected) return; if (d.dataset.close === "none") d.showModal(); else act(d.dataset.close, null, d); });
      });
      scrolls.forEach(([k, top]) => { const el = root.querySelector(`[data-scroll="${k}"]`); if (el) el.scrollTop = top; });
      const top = [...root.querySelectorAll("dialog[open]")].pop() || root;
      const target = spot && locate(top, spot);
      if (target) { target.focus({ preventScroll: !focus }); if (caret != null && target.setSelectionRange && target.type !== "checkbox") try { target.setSelectionRange(caret, caret); } catch (e) { /* 날짜 칸 */ } }
      document.title = flow.title + " · 관리자 웹 시안";
      if (inFrame) window.parent.postMessage({ proto: "state", s: ctx.s, role: ctx.role, args: ctx.args, temps: temps() }, "*");
    }
    const temps = () => [...new Set([...root.querySelectorAll("[data-temp]")].map(el => (el.placeholder || el.textContent).trim()).filter(Boolean))];
    const handlers = { ...Frame.actions, ...flow.actions };
    const inputs = { ...Frame.inputs, ...flow.inputs };
    function act(name, arg, el) { if (handlers[name]) handlers[name](ctx, arg, el); }

    root.addEventListener("click", e => {
      const el = e.target.closest("a, [data-act]");
      if (!el) return;
      if (el.getAttribute("aria-disabled") === "true") { e.preventDefault(); return; }
      if (el.dataset.act) { e.preventDefault(); act(el.dataset.act, el.dataset.arg, el); return; }
      const href = el.getAttribute("href") || "";
      if (!href.includes(".html") || e.ctrlKey || e.metaKey || e.shiftKey || el.target) return;
      e.preventDefault();
      if (Frame.working(ctx) || ctx.dirty()) return ctx.set({ leaving: { href }, menu: null });
      follow(href);
    });
    root.addEventListener("submit", e => { e.preventDefault(); act(e.target.dataset.submit, null, e.target); });
    root.addEventListener("input", e => { const n = e.target.dataset.input; if (n && inputs[n]) inputs[n](ctx, e.target.value, e.target, e); });
    root.addEventListener("compositionend", e => { const n = e.target.dataset.input; if (n && inputs[n]) inputs[n](ctx, e.target.value, e.target, {}); });
    root.addEventListener("change", e => { const n = e.target.dataset.change; if (n) act(n, e.target.value, e.target); });
    document.addEventListener("click", e => { if (ctx.ui.menu && ctx.ui.menu !== "drawer" && !e.target.closest(".menu")) ctx.set({ menu: null }); });
    /* Chrome은 Esc를 거듭 누르면 cancel을 막아도 창을 닫는다. 그래서 Esc를 먼저 받아 처리 중에는 닫지 않는다 */
    document.addEventListener("keydown", e => {
      const d = e.key === "Escape" && !e.isComposing && [...root.querySelectorAll("dialog[open]")].pop();
      if (!d) return;
      e.preventDefault();
      if (!e.repeat) act(d.dataset.close, null, d);
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && ctx.ui.menu && ctx.ui.menu !== "drawer") ctx.set({ menu: null }); });
    /* 뒤로 가기. 파일마다 맨 앞에 빈 자리(0)를 하나 두어, 다른 흐름으로 돌아가는 뒤로 가기도 먼저 받는다 */
    const place = () => (history.state || {}).at || 0;
    let at = 0;
    function push(href) { try { history.pushState({ at: place() + 1 }, "", href); } catch (e) { /* 파일로 열어 주소를 바꿀 수 없으면 화면만 바꾼다 */ } at = place(); }
    function swap(href) { try { history.replaceState({ at: place() }, "", href); } catch (e) { /* 위와 같다 */ } }
    /* 앞의 흐름으로 돌아간다. 돌아갈 곳이 없으면 지금 화면을 새로 그린다 */
    function back(steps) {
      history.go(-steps);
      setTimeout(() => { if (!place()) push(location.href); if (steps > 1) enter({ ...ctx.args, s: ctx.s, role: ctx.role }, carried()); }, 300);
    }
    window.addEventListener("popstate", () => {
      const first = place() === 0 && at === 1;
      const ask = Frame.working(ctx) || ctx.dirty();
      if (first && !ask) return back(1);
      const args = Object.fromEntries(new URLSearchParams(location.search));
      if (ctx.args.log) args.log = ctx.args.log;   /* 뒤로 가도 이미 처리한 일은 되돌아가지 않는다 */
      if (ask) {
        push(ctx.link(null, { ...ctx.args, s: ctx.s }));
        return ctx.set({ leaving: first ? { back: true } : { href: ctx.link(null, args) }, menu: null });
      }
      at = place();
      enter(args, carried());
    });
    let layout = ctx.layout();
    window.addEventListener("resize", () => { const now = ctx.layout(); if (now !== layout) { layout = now; render(); } });
    window.addEventListener("message", e => {
      if (e.source !== window.parent || !e.data) return;
      if (e.data.proto === "go") ctx.go(e.data.s, { role: e.data.role });
      if (e.data.proto === "mark") document.body.classList.toggle("proto-mark", e.data.on);
    });
    document.body.classList.toggle("proto-mark", query.get("mark") === "1");
    /* 점검용: 상태 목록과 임시 문구를 밖에서 읽는다 */
    window.PROTO = { states: flow.states.map(s => s.id), temps, ctx, open: enter };
    enter(Object.fromEntries(query));
    if (!place()) push(location.href); else at = place();
  }

  /* ---------- 조작판 ---------- */
  function viewer(flow) {
    document.title = flow.title + " · 관리자 웹 시안(조작판)";
    document.body.className = "proto-viewer";
    document.getElementById("app").remove();
    let s = flow.states.some(x => x.id === query.get("s")) ? query.get("s") : flow.first;
    const roleOf = (id, fallback) => (flow.states.find(x => x.id === id).args || {}).role || fallback;
    let chosen = query.get("role") || flow.role || "head";   /* 조작판에서 고른 역할. 상태가 역할을 정해 두었으면 그 상태에서만 바뀐다 */
    let role = query.get("role") || roleOf(s, chosen);
    let width = WIDTHS.some(w => w[0] === query.get("w")) ? query.get("w") : "fit";
    let mark = query.get("mark") === "1";
    let args = Object.fromEntries([...query].filter(([k]) => !["s", "role", "w", "mark", "panel", "fold"].includes(k)));
    const narrow = window.innerWidth < 900;
    let folded = query.has("fold") ? query.get("fold") === "1" : narrow;
    const esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const search = extra => "?" + new URLSearchParams(Object.entries({ ...args, s, role, w: width, mark: mark ? "1" : "", fold: folded ? "1" : "0", ...extra }).filter(([, v]) => v));

    const groups = [...new Set(flow.states.map(x => x.group))];
    document.body.insertAdjacentHTML("afterbegin", `
<header class="proto-bar"><strong>시안 조작판</strong><span class="proto-now"></span><button type="button" class="proto-btn" data-p="fold"></button></header>
<div class="proto-main">
<aside class="proto-panel" aria-label="시안 조작판">
  <p class="proto-hint">시안을 보는 도구입니다. 제품 화면은 옆의 창입니다.</p>
  <h2>흐름</h2><div class="proto-links">${FLOWS.map(([f, n]) => `<a data-flow="${f}" href="${f}"${f === file ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</div>
  <h2>보는 폭</h2><div class="proto-choices">${WIDTHS.map(([v, n]) => `<button type="button" data-p="width" data-v="${v}">${n}</button>`).join("")}</div>
  <h2>역할</h2><div class="proto-choices">${ROLES.map(([v, n]) => `<button type="button" data-p="role" data-v="${v}">${n}</button>`).join("")}</div>
  <h2>상태 <span class="proto-count"></span></h2><div class="proto-choices"><button type="button" data-p="prev">이전</button><button type="button" data-p="next">다음</button></div>
  ${groups.map(g => `<h3>${esc(g)}</h3><div class="proto-states">${flow.states.filter(x => x.group === g).map(x => `<button type="button" data-p="state" data-v="${x.id}">${esc(x.name)}</button>`).join("")}</div>`).join("")}
  <h2>이 상태의 근거</h2><p class="proto-ref"></p>
  <h2>임시 문구</h2><label class="proto-check"><input type="checkbox" data-p="mark"${mark ? " checked" : ""}> 점선으로 표시</label><ul class="proto-temps"></ul>
  <p><a class="proto-open" target="_blank" rel="noopener">제품 화면만 새 탭으로 열기</a></p>
</aside>
<div class="proto-stage"><iframe title="제품 화면"></iframe></div>
</div>`);
    const $ = q => document.querySelector(q);
    const frame = $("iframe");
    frame.src = file + search({ panel: "0", w: "", fold: "" });
    const send = data => frame.contentWindow.postMessage(data, "*");

    function fit() {
      const stage = $(".proto-stage");
      const w = width === "fit" ? stage.clientWidth : Number(width);
      const scale = Math.min(1, stage.clientWidth / w);
      const tall = { 360: 800, 768: 1024 }[width];
      const h = Math.min(stage.clientHeight / scale, tall || Infinity);
      Object.assign(frame.style, { width: w + "px", height: h + "px", transform: scale < 1 ? `scale(${scale})` : "", marginLeft: Math.max(0, (stage.clientWidth - w * scale) / 2) + "px" });
    }
    function sync(temps) {
      const state = flow.states.find(x => x.id === s);
      document.body.classList.toggle("proto-folded", folded);
      $('[data-p="fold"]').textContent = folded ? "조작판 펴기" : "조작판 숨기기";
      $('[data-p="fold"]').setAttribute("aria-expanded", String(!folded));
      $(".proto-now").textContent = `${flow.title} · ${state.name}`;
      $(".proto-count").textContent = `${flow.states.indexOf(state) + 1} / ${flow.states.length}`;
      $(".proto-ref").textContent = [state.ref, state.note].filter(Boolean).join(" · ");
      document.querySelectorAll("[data-v]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === { width, role, state: s }[b.dataset.p])));
      if (temps) $(".proto-temps").innerHTML = temps.length ? temps.map(t => `<li>${esc(t)}</li>`).join("") : "<li>없음</li>";
      $(".proto-open").href = file + search({ panel: "0", w: "", fold: "" });
      document.querySelectorAll("[data-flow]").forEach(a => { a.href = a.dataset.flow + "?" + new URLSearchParams({ role: APP_ONLY.includes(a.dataset.flow) ? "app" : role, w: width, fold: folded ? "1" : "0" }); });
      try { history.replaceState(null, "", file + search()); } catch (e) { /* 주소를 바꿀 수 없으면 그대로 둔다 */ }
      fit();
    }
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-p]");
      if (!b || b.type === "checkbox") return;
      const { p, v } = b.dataset;
      if (p === "fold") folded = !folded;
      if (p === "width") width = v;
      const list = flow.states;
      const at = list.findIndex(x => x.id === s);
      const go = id => send({ proto: "go", s: id, role: roleOf(id, chosen) });
      if (p === "state") go(v);
      if (p === "role") { chosen = v; send({ proto: "go", s, role: v }); }
      if (p === "prev" || p === "next") go(list[(at + (p === "next" ? 1 : list.length - 1)) % list.length].id);
      sync();
    });
    document.addEventListener("change", e => { if (e.target.dataset.p === "mark") { mark = e.target.checked; send({ proto: "mark", on: mark }); sync(); } });
    window.addEventListener("message", e => {
      if (e.source !== frame.contentWindow || !e.data) return;
      if (e.data.proto === "state") {
        s = e.data.s; role = e.data.role;
        args = Object.fromEntries(Object.entries(e.data.args || {}).filter(([k, v]) => !["s", "role", "panel", "mark"].includes(k) && v));
        sync(e.data.temps);
      }
      if (e.data.proto === "leave") {
        const url = new URL(e.data.href, location.href);
        if (!FLOWS.some(f => url.pathname.endsWith("/" + f[0]))) return;
        url.searchParams.delete("panel");
        url.searchParams.set("w", width);
        url.searchParams.set("fold", folded ? "1" : "0");
        if (mark) url.searchParams.set("mark", "1");
        location.href = url.href;
      }
    });
    window.addEventListener("resize", fit);
    sync();
  }
  return { start };
})();
