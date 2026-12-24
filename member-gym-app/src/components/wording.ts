/** 이름 뒤의 조사. 한글로 끝나지 않으면 both를 쓴다. ㄹ받침 뒤의 “로”는 받침이 없는 것과 같다. */
export function withParticle(name: string, closed: string, open: string, both: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  if (!(code >= 0 && code < 11172)) return `${name}${both}`;
  const final = code % 28;
  return `${name}${final === 0 || (open === '로' && final === 8) ? open : closed}`;
}

/** 줄 가운데서 갈라지지 않게 글자 사이마다 보이지 않는 이음 글자를 넣는다. */
export const unbroken = (text: string) => [...text.replaceAll(' ', '\u00A0')].join('\u2060');
