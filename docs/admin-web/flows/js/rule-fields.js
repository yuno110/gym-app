/* 예약 규칙 다섯 칸. 예약 규칙 설정(흐름 11)과 센터 생성(흐름 14)이 함께 쓴다. 서버와 같게 분(대기 정원은 명)으로 받고 일·시간·분으로 풀어 보인다 */
"use strict";
const RuleFields = (() => {
  const LIST = [
    { name: "open", label: "예약 오픈", mean: "수업 시작 몇 분 전부터 예약을 받을지", unit: "분" },
    { name: "book", label: "예약 마감", mean: "수업 시작 몇 분 전까지 예약을 받을지", unit: "분" },
    { name: "cancel", label: "취소 마감", mean: "수업 시작 몇 분 전까지 회원이 취소할 수 있을지", unit: "분" },
    { name: "remind", label: "수업 시작 전 알림", mean: "수업 시작 몇 분 전에 알림을 보낼지", unit: "분", min: 1 },
    { name: "wait", label: "대기 정원", mean: "수업마다 기다릴 수 있는 회원 수", unit: "명" }
  ];
  /* 네 시간 값은 1년까지(U89). 전에 저장해 둔 더 큰 값은 고치지 않으면 막지 않는다 */
  const YEAR = 525600, OVER = "최대 1년까지 정할 수 있어요.";
  const isNumber = v => /^\d+$/.test(String(v == null ? "" : v).trim());
  const comma = n => Number(n).toLocaleString("ko-KR");
  function length(min) {
    const n = Number(min);
    return [[Math.floor(n / 1440), "일"], [Math.floor((n % 1440) / 60), "시간"], [n % 60, "분"]].filter(([v]) => v).map(([v, u]) => comma(v) + u).join(" ");
  }
  /* 값을 말로 풀기. 숫자가 아니면 null */
  const say = (name, v) => !isNumber(v) ? null : name === "wait" ? (Number(v) ? `수업마다 ${comma(v)}명` : "대기를 받지 않음") : Number(v) ? `수업 시작 ${length(v)} 전` : "수업 시작할 때";
  const amount = (name, v) => `${comma(v)}${LIST.find(x => x.name === name).unit}`;
  /* 확인창에 보일 한 줄: "10,080분, 수업 시작 7일 전" */
  const line = (name, v) => `${amount(name, v)}, ${say(name, v)}`;
  const later = (text, ok) => (v, all) => (isNumber(all.open) && isNumber(all.book) && !ok(all) ? text : null);
  const check = {
    open: later("예약 오픈은 예약 마감보다 커야 해요.", all => Number(all.open) > Number(all.book)),
    book: later("예약 마감은 예약 오픈보다 작아야 해요.", all => Number(all.open) > Number(all.book))
  };
  /* 필드의 뜻. helpOf(이름)로 칸 아래에 붙일 말을 정한다. now는 이미 저장된 값이다 */
  const checkOf = (x, now) => (v, all) => (x.unit === "분" && Number(v) > YEAR && !(now && Number(v) === Number(now[x.name])) ? OVER : check[x.name] ? check[x.name](v, all) : null);
  const defs = (helpOf, now) => LIST.map(x => ({ name: x.name, label: x.label, kind: "number", unit: x.unit, min: x.min, need: true, empty: x.unit === "명" ? "대기 정원을 입력해 주세요. 받지 않으면 0을 적어 주세요." : `${x.label} 시간을 분으로 입력해 주세요.`, check: checkOf(x, now), named: OVER, help: helpOf ? helpOf(x) : null }));
  const from = rules => Object.fromEntries(LIST.map(x => [x.name, String(rules[x.name])]));
  const to = values => Object.fromEntries(LIST.map(x => [x.name, Number(values[x.name])]));
  return { LIST, defs, say, amount, line, from, to };
})();
