import { Link, type LinkProps } from 'react-router'
import { actionLook, type ActionLook } from './action-look'

/** 버튼처럼 보이는 링크. 다른 화면으로 갈 때 쓴다. */
export function ActionLink({ tone, large, className, ...props }: Omit<LinkProps, 'className'> & ActionLook) {
  return <Link {...props} className={actionLook({ tone, large, className })} />
}
