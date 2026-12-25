import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import type { IssuedPassword } from './TemporaryPasswordDialog'
import { dropUnseen, keepUnseen, type UnseenBy } from './unseen-password'

/** 생성, 초기화, 재활성화의 확인창에서 임시 비밀번호가 나온다고 미리 알리는 줄 */
export const PASSWORD_NEXT =
  '임시 비밀번호는 바로 다음 창에서 한 번만 보여요. 본인이 맞는지 확인한 뒤 직접 전달해 주세요.'

type Shown = {
  issued: IssuedPassword
  /** 받은 주소와 창을 띄울 주소. 계정을 만들면 다른 화면으로 옮긴 뒤에 띄운다. */
  from: string
  at: string
  /** 다시 볼 수 없게 됐다고 적는다. */
  keep: () => void
}

/**
 * 방금 받은 임시 비밀번호. 이 화면의 useState에만 있고, 창을 닫거나 띄운 주소를 떠나면 버린다.
 * 여러 주소를 한 화면이 그려 주소가 바뀌어도 화면은 남으므로, 화면이 사라지는 것만 믿지 않고 주소를 견준다.
 * centerId는 코치의 센터다. 최고 관리자 계정이면 null이다.
 */
export function useIssuedPassword(centerId: string | null) {
  const here = useLocation().pathname
  const [shown, setShown] = useState<Shown | null>(null)
  const issued = shown?.issued
  // 앞서 그린 화면의 함수들은 이 묶음을 한동안 붙들고 있다. 값을 비워 두면 무엇이 붙들든 비밀번호는 남지 않는다.
  useEffect(() => {
    if (!issued) return
    return () => {
      issued.password = ''
    }
  }, [issued])
  /** 떠나지 않고 이 화면에서 닫았다. 떠났으면 새 화면의 제목이 초점을 받는다. */
  const stays = useRef(false)
  if (shown && here !== shown.at && here !== shown.from) setShown(null)
  // 띄울 주소에 닿았다. 이제 받은 주소로 돌아가도 떠난 것이다.
  if (shown && here === shown.at && shown.from !== shown.at) setShown({ ...shown, from: shown.at })

  function drop() {
    stays.current = true
    setShown(null)
  }
  return {
    /** 보였으므로 보이지 못했다는 안내를 거둔다. at은 창을 띄울 주소다. */
    show: (issued: IssuedPassword, how: UnseenBy, at = here) => {
      stays.current = false
      dropUnseen(centerId, issued.loginId)
      setShown({ issued, from: here, at, keep: keepUnseen(centerId, issued.loginId, how) })
    },
    /** TemporaryPasswordDialog에 그대로 준다. */
    dialog: {
      issued: shown && here === shown.at ? shown.issued : null,
      onClose: drop,
      onLost: () => {
        shown?.keep()
        drop()
      },
    },
    /** 창이 닫힌 뒤 초점을 화면의 제목에 둘지 */
    goesToTitle: () => stays.current,
  }
}

export type ShownPassword = ReturnType<typeof useIssuedPassword>
