import type { MyProfile } from '../../../contracts/generated/member';
import type { Outcome } from '../commands/commands';
import {
  checkPersonal,
  getFormReason,
  type PersonalInfo,
} from '../signup/signup-form';

// 프로필 수정의 검사와 글. 글은 docs/member-app/copy.md의 F7-05~F7-10을 따른다.

export const PROFILE_TOO_YOUNG = '만 14세 미만이 되는 생년월일로는 바꿀 수 없어요';

/**
 * 가입과 같은 검사. refused는 서버가 거절한 생년월일이다. 앱이 이름과 날짜를 이미 검사하므로, 서버가 입력을
 * 거절하는 까닭은 휴대폰의 날짜가 틀려 앱이 놓친 만 14세뿐이다.
 */
export function checkProfile(info: PersonalInfo, today: string, refused: string | null) {
  const { errors, hasProblem, isFilled } = checkPersonal(info, today, PROFILE_TOO_YOUNG);
  if (refused !== null && info.birthDate === refused) errors.birthDate ??= PROFILE_TOO_YOUNG;
  return {
    errors,
    disabledReason: getFormReason({
      hasProblem: hasProblem || errors.birthDate !== undefined,
      isFilled,
    }),
  };
}

/** 로그인 정보의 프로필 줄. 예: 하늘 · 2000년 5월 6일 · 여성 */
export function getProfileSummary({ name, birthDate, gender }: MyProfile): string {
  const [year, month, day] = birthDate.split('-').map(Number);
  return [name, `${year}년 ${month}월 ${day}일`, gender === 'female' ? '여성' : '남성'].join(' · ');
}

/** 저장(04)이 되지 않았을 때의 안내. 됐거나, 칸에서 알릴 입력 거절이면 없다. */
export function getProfileNotice(outcome: Outcome) {
  if (outcome.kind === 'done' || outcome.kind === 'dropped' || isRefusedInput(outcome)) return null;
  return {
    kind: 'warn',
    title: '프로필을 저장하지 못했어요',
    description: '잠시 뒤에 다시 시도해 주세요.',
  } as const;
}

export const isRefusedInput = (outcome: Outcome) =>
  outcome.kind === 'rejected' && outcome.code === 'INVALID_INPUT';
