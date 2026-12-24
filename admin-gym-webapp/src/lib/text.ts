/** 서버와 같은 글자 수. 코드 포인트로 센다. 이모지 하나가 둘 이상일 수 있다. */
export const countChars = (text: string) => [...text].length

/** 앞뒤 공백을 뺀다. 아이디, 회원 검색 이름, 수업 종류 이름, 사유만 빼고 보낸다. 나머지 칸은 적은 그대로 보낸다. */
export const trimEnds = (text: string) => text.trim()
