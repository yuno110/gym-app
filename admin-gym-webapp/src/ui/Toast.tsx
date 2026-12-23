import { useToast } from './show-toast'

/** 결과 알림의 자리. 화면 틀이 하나씩 둔다. 띄울 때는 showToast(글)를 부른다. */
export function Toast() {
  const toast = useToast((state) => state.toast)
  return (
    // 자리는 늘 있어야 글이 생길 때 읽힌다. 떠 있는 동안에도 아래 버튼을 누를 수 있다.
    <div
      role="status"
      className="pointer-events-none fixed inset-x-gym-16 bottom-24 z-50 flex justify-center sm:bottom-gym-32"
    >
      {toast && (
        <p
          key={toast.id}
          className="rounded-gym-24 border border-gym-raised-line bg-gym-raised px-gym-20 pt-3.5 pb-gym-12 font-bold shadow-gym-raised"
        >
          {toast.text}
        </p>
      )}
    </div>
  )
}
