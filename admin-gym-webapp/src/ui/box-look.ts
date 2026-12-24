/** 시안의 입력 칸 모양. forms의 칸과 사유 칸이 함께 쓴다. 틀린 칸은 aria-invalid를 준다. */
export const BOX =
  'block min-h-gym-field-height w-full min-w-0 rounded-gym-16 border-gym-control border-gym-disabled bg-gym-surface px-gym-16 pt-px text-gym-body-16 aria-invalid:border-gym-warn'

/** 고칠 수 없는 칸. 보내는 동안은 초점을 잃지 않게 readOnly로, 다른 값 때문에 쓰지 않는 칸은 disabled로 막는다. */
export const BOX_OFF =
  'read-only:cursor-not-allowed read-only:bg-gym-disabled-bg read-only:text-gym-disabled-text disabled:cursor-not-allowed disabled:bg-gym-disabled-bg disabled:text-gym-disabled-text disabled:opacity-100'

/** 체크와 동그라미. 감싸는 label에 relative를 주면 줄 어디를 눌러도 고를 수 있다. */
export const MARK =
  'size-4.5 shrink-0 cursor-pointer accent-gym-accent after:absolute after:inset-0 disabled:cursor-not-allowed'

export const AREA = 'min-h-24 resize-y px-gym-16 py-gym-12'
