import { useFormState, useWatch, type Control } from 'react-hook-form'
import { Fields } from '@/forms/FormLayout'
import { TextField } from '@/forms/TextField'
import { Chip } from '@/ui/Chip'
import { Panel } from '@/ui/Panel'
import { BASICS, changedBasics, hasSameName, type BasicForm } from './center-form'
import { textOf } from './center-text'
import { useStaffCenters } from './centers-queries'

const SAME_NAME = '같은 이름의 센터가 있어요. 주소로 구별할 수 있는지 확인해 주세요.'

type Props = {
  control: Control<BasicForm>
  /** 고치는 센터와 그 현재값. 바꾼 칸에 표시한다. 생성에서는 주지 않는다. */
  edited?: { centerId: string; now: BasicForm }
}

/** 센터의 기본 정보 다섯 칸. 생성과 수정이 함께 쓴다. */
export function BasicFields({ control, edited }: Props) {
  const form = useWatch({ control }) as BasicForm
  const { touchedFields } = useFormState({ control, name: 'name' })
  // 목록을 읽지 못했으면 알리지 않는다. 같은 이름도 만들 수 있어 막을 일이 아니다.
  const { data: centers } = useStaffCenters()
  // 이름을 적는 동안에는 알리지 않는다. 칸을 벗어난 뒤에는 고치는 대로 따라간다.
  const isSame = touchedFields.name === true && hasSameName(form.name, centers, edited?.centerId)
  const changed = edited ? changedBasics(form, edited.now).map(({ name }) => name) : []
  return (
    <Panel title="기본 정보" aria-label="기본 정보">
      <Fields>
        {BASICS.map(({ name, label, max, rows }) => (
          <div key={name} className="flex min-w-0 flex-col gap-gym-8">
            <TextField
              control={control}
              name={name}
              label={label}
              required
              max={max}
              area={rows !== undefined}
              rows={rows}
              help={name === 'name' && isSame ? SAME_NAME : undefined}
            />
            {edited && (
              // 고치는 동안 표시가 바뀌면 읽힌다.
              <div aria-live="polite" className="flex min-w-0 items-start gap-gym-8 text-gym-label-14 empty:hidden">
                {changed.includes(name) && (
                  <>
                    <Chip tone="accent">바꿈</Chip>
                    <p className="min-w-0 pt-gym-2 wrap-anywhere whitespace-pre-wrap text-gym-muted">
                      현재값: {textOf(edited.now[name])}
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </Fields>
    </Panel>
  )
}
