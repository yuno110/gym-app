/**
 * 글을 클립보드에 넣는다. 됐는지 돌려준다. shown은 그 글이 보이는 자리다.
 * 브라우저가 막았거나 https가 아니라 새 방식이 없으면, 보이는 글을 골라 복사하는 옛 방식으로 한 번 더 한다.
 */
export async function copyText(text: string, shown: Element | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return shown !== null && copyShown(shown)
  }
}

function copyShown(shown: Element) {
  const selection = getSelection()
  if (!selection) return false
  selection.selectAllChildren(shown)
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    selection.removeAllRanges()
  }
}
