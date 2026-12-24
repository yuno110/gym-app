import { DialogFrame, type DialogProps } from './DialogFrame'

/** 휴대폰에서도 가운데에 뜨는 작은 창. 바깥을 눌러도 닫히지 않는다. 아래쪽 버튼에는 DIALOG_BUTTON을 준다. */
export function SmallDialog(props: DialogProps) {
  return <DialogFrame {...props} staysOnOutsidePress />
}
