import { useState } from 'react'
import { useLocation } from 'react-router'

/**
 * 틀의 메뉴(옆 메뉴, 계정, 센터 전환)가 열렸는지. 브라우저의 뒤로 가기처럼 연 채로 주소가 바뀌어도 닫는다.
 * 다른 화면으로 옮겨 가며 닫으면 초점은 새 화면이 정하고, 같은 화면에서 닫으면 연 버튼이 받는다.
 */
export function useMenuOpen() {
  const { pathname, search } = useLocation()
  const [menu, setMenu] = useState({ open: false, leaving: false, pathname, search })
  if (menu.pathname !== pathname || menu.search !== search) {
    setMenu({ open: false, leaving: menu.open ? menu.pathname !== pathname : menu.leaving, pathname, search })
  }
  const set = (open: boolean, leaving: boolean) => setMenu((before) => ({ ...before, open, leaving }))
  return {
    open: menu.open,
    setOpen: (open: boolean) => set(open, false),
    /** 다른 화면으로 가는 항목을 눌렀다. */
    leave: () => set(false, true),
    /** 닫힌 뒤 연 버튼이 초점을 받을지. finalFocus에 준다. */
    returnsFocus: !menu.leaving,
  }
}
