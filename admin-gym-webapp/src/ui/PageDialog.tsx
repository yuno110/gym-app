import { DialogFrame, type DialogProps } from './DialogFrame'

/** 창. 휴대폰에서는 화면 전체를 쓴다. Esc로 닫힌다. 아래쪽 버튼에는 PAGE_DIALOG_BUTTON을 준다. */
export function PageDialog(props: DialogProps) {
  return <DialogFrame {...props} page />
}
