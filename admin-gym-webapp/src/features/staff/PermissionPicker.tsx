import { useId, useRef, useState } from 'react'
import { dropPermission, PERMISSION_RULES, permissionNames, pickPermission, relyingOn } from '@/access/permission-rules'
import type { Permission } from '@/access/permissions'
import { ActionButton } from '@/ui/ActionButton'
import { MARK } from '@/ui/box-look'
import { Bullet, BulletList } from '@/ui/BulletList'
import { DIALOG_BUTTON } from '@/ui/dialog-look'
import { Panel } from '@/ui/Panel'
import { SmallDialog } from '@/ui/SmallDialog'

const GROUPS = [...new Set(PERMISSION_RULES.map(({ group }) => group))]

type Props = {
  value: Permission[]
  onChange: (picked: Permission[]) => void
  /** 보내는 중이라 고칠 수 없다. */
  off?: boolean
}

/**
 * 코치에게 맡길 업무 고르기. 고르면 선행 권한을 함께 고르고 알린다. 풀 때 함께 풀리는 업무가 있으면 먼저 묻는다.
 * 규칙은 access/permission-rules.ts에 있다.
 */
export function PermissionPicker({ value, onChange, off }: Props) {
  const id = useId()
  const boxes = useRef(new Map<Permission, HTMLInputElement | null>())
  /** 방금 함께 고른 선행 권한 */
  const [added, setAdded] = useState<Permission[]>([])
  /** 풀려는 권한. 함께 풀리는 업무가 있어 묻는 중이다. */
  const [cut, setCut] = useState<Permission | null>(null)
  // 닫히는 동안에도 물은 것이 그대로 보인다.
  const [asked, setAsked] = useState<{ name: string; relying: string[] }>({ name: '', relying: [] })

  function toggle(permission: Permission) {
    if (!value.includes(permission)) {
      const next = pickPermission(value, permission)
      setAdded(next.added)
      onChange(next.picked)
      return
    }
    setAdded([])
    const relying = relyingOn(value, permission)
    if (relying.length === 0) return onChange(dropPermission(value, permission))
    setAsked({ name: permissionNames([permission])[0]!, relying: permissionNames(relying) })
    setCut(permission)
  }

  return (
    <Panel
      title="맡길 업무"
      aria-label="맡길 업무"
      aside={<span className="text-gym-muted">{value.length}개 고름</span>}
    >
      <p className="text-gym-label-14 text-gym-muted">
        대시보드는 고르지 않아도 늘 볼 수 있어요. 고른 업무는 센터 전체에 적용돼요.
      </p>
      <p role="status" className="text-gym-label-14 font-semibold text-gym-accent-text not-empty:mt-gym-8">
        {added.length > 0 && `${permissionNames(added).join(', ')} 권한도 함께 골랐어요.`}
      </p>
      <div className="mt-gym-16 grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-x-gym-32 gap-y-gym-20">
        {GROUPS.map((group) => (
          <fieldset key={group} className="grid min-w-0 content-start">
            <legend className="mb-gym-4 text-gym-label-14 font-bold">{group}</legend>
            {PERMISSION_RULES.filter((rule) => rule.group === group).map((rule) => {
              const relying = permissionNames(relyingOn(value, rule.id))
              const needId = `${id}-${rule.id}`
              return (
                <div key={rule.id}>
                  <label className="relative flex min-h-gym-touch-min cursor-pointer items-center gap-gym-8">
                    <input
                      ref={(box) => void boxes.current.set(rule.id, box)}
                      type="checkbox"
                      checked={value.includes(rule.id)}
                      disabled={off}
                      onChange={() => toggle(rule.id)}
                      aria-describedby={relying.length > 0 ? needId : undefined}
                      className={MARK}
                    />
                    {rule.name}
                  </label>
                  {relying.length > 0 && (
                    <p id={needId} className="-mt-gym-6 mb-gym-8 pl-6.5 text-gym-small-13 text-gym-muted">
                      {relying.join(', ')}에 필요해요
                    </p>
                  )}
                </div>
              )
            })}
          </fieldset>
        ))}
      </div>
      <SmallDialog
        title="함께 해제되는 업무가 있어요"
        open={cut !== null}
        onClose={() => setCut(null)}
        finalFocus={() => (cut && boxes.current.get(cut)) ?? true}
        footer={
          <>
            <ActionButton tone="neutral" className={DIALOG_BUTTON} onClick={() => setCut(null)}>
              그대로 두기
            </ActionButton>
            <ActionButton
              tone="primary"
              className={DIALOG_BUTTON}
              onClick={() => {
                if (cut) onChange(dropPermission(value, cut))
                setCut(null)
              }}
            >
              모두 해제
            </ActionButton>
          </>
        }
      >
        <p>{asked.name} 권한이 있어야 할 수 있는 업무예요. 함께 해제할까요?</p>
        <BulletList>
          {asked.relying.map((name) => (
            <Bullet key={name}>{name}</Bullet>
          ))}
        </BulletList>
      </SmallDialog>
    </Panel>
  )
}
