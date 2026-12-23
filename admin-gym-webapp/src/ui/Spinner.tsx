/** 돌아가는 표시. 읽는 말은 옆에 따로 둔다. */
export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-4.5 shrink-0 animate-spin rounded-gym-full border-2 border-current border-r-transparent"
    />
  )
}
