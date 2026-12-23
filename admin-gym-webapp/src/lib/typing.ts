/** 검색 칸에서 이만큼 멈추면 다 적은 것으로 본다. */
export const TYPING_PAUSE_MS = 300

/**
 * 끝 글자가 ㅋ, ㅏ 같은 낱자음이나 낱모음인지. 그러면 아직 글자를 적는 중이다.
 * 윈도우 입력기는 마지막 글자를 다음 글자를 칠 때까지 조합 중으로 두므로, 조합 중인지만으로는 다 적었는지 모른다.
 */
export const endsMidSyllable = (text: string) => /[\u1100-\u11ff\u3131-\u318e]$/.test(text.trimEnd().normalize('NFC'))
