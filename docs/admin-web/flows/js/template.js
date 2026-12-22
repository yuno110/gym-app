/* HTML <template>에 값을 채우는 작은 도구. 화면의 마크업은 모두 HTML에 두고 여기서는 값만 넣는다.
   타임리프로 옮길 때의 대응:
     data-each="row : rows"        th:each       목록 수만큼 되풀이
     data-if="path" / "!path" / "path=값" / "a & b"   th:if   조건이 거짓이면 요소를 뺀다
     data-text="path"              th:text       글자를 넣는다
     data-attr="속성: path; ..."    th:attr       값이 없거나 false면 속성을 뺀다
     data-class="is-open: path; path"  th:classappend   조건부 클래스, 또는 값 자체를 클래스로
     data-use="템플릿 id"           th:replace    다른 템플릿을 끼운다
     data-with="이름: path"         th:with       끼울 템플릿이 읽는 이름을 정한다
   data-temp는 새로 지은 임시 문구라는 표시다(조작판에서 점선으로 볼 수 있다). */
"use strict";
const Template = (() => {
  const get = (scope, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), scope);
  const truthy = v => (Array.isArray(v) ? v.length > 0 : !!v);
  function test(scope, expr) {
    return expr.split("&").every(part => {
      part = part.trim();
      const eq = part.match(/^([\w.]+)=(.+)$/);
      if (eq) return String(get(scope, eq[1])) === eq[2];
      return part[0] === "!" ? !truthy(get(scope, part.slice(1))) : truthy(get(scope, part));
    });
  }
  function take(el, name) {
    const v = el.getAttribute(name);
    if (v !== null) el.removeAttribute(name);
    return v;
  }
  function bind(el, scope) {
    const each = take(el, "data-each");
    if (each !== null) {
      const [name, path] = each.split(":").map(s => s.trim());
      (get(scope, path) || []).forEach(item => {
        const copy = el.cloneNode(true);
        el.before(copy);
        bind(copy, { ...scope, [name]: item });
      });
      el.remove();
      return;
    }
    const cond = take(el, "data-if");
    if (cond !== null && !test(scope, cond)) { el.remove(); return; }
    const alias = take(el, "data-with");
    if (alias !== null) { const [name, path] = alias.split(":").map(s => s.trim()); scope = { ...scope, [name]: get(scope, path) }; }
    const use = take(el, "data-use");
    if (use !== null) { el.replaceWith(render(use, scope)); return; }
    const attrs = take(el, "data-attr");
    if (attrs) attrs.split(";").forEach(pair => {
      const at = pair.indexOf(":");
      if (at < 0) return;
      const name = pair.slice(0, at).trim();
      const v = get(scope, pair.slice(at + 1).trim());
      const aria = name.startsWith("aria-") && typeof v === "boolean";
      if (aria) el.setAttribute(name, String(v));
      else if (v === undefined || v === null || v === false) el.removeAttribute(name);
      else el.setAttribute(name, v === true ? "" : v);
    });
    const classes = take(el, "data-class");
    if (classes) classes.split(";").map(s => s.trim()).filter(Boolean).forEach(part => {
      const [name, path] = part.split(":").map(s => s.trim());
      if (path) { if (truthy(get(scope, path))) el.classList.add(name); }
      else { const v = get(scope, name); if (v) el.classList.add(...String(v).split(" ")); }
    });
    const text = take(el, "data-text");
    if (text !== null) { const v = get(scope, text); el.textContent = v == null ? "" : v; return; }
    [...el.children].forEach(child => bind(child, scope));
  }
  function render(id, scope) {
    const source = document.getElementById(id);
    if (!source) throw new Error("템플릿이 없습니다: " + id);
    const out = source.content.cloneNode(true);
    [...out.children].forEach(child => bind(child, scope));
    return out;
  }
  /* 여러 화면이 같이 쓰는 템플릿을 등록한다 */
  function define(id, html) {
    const t = document.createElement("template");
    t.id = id;
    t.innerHTML = html;
    document.body.append(t);
  }
  return { render, define };
})();
