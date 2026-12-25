import { useLayoutEffect, useRef } from 'react'

/**
 * 인증 앱의 등록 QR. QR의 글자는 여기에서만 꺼내 그림에 바로 넣고, 사라질 때 그림에서도 지운다. 이것을 그린 부품들도,
 * 떼어 낸 뒤 마지막 누름과 함께 한동안 메모리에 남는 그림도 QR을 들고 있지 않는다.
 */
export function QrImage({ qr, alt }: { qr: { png: string }; alt: string }) {
  const ref = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    const image = ref.current!
    image.src = `data:image/png;base64,${qr.png}`
    return () => image.removeAttribute('src')
  }, [qr])
  return <img ref={ref} alt={alt} className="size-full object-contain" />
}
