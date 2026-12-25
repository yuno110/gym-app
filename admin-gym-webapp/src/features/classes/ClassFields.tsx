import { Calendar } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Control, FieldPath, FieldValues } from 'react-hook-form'
import { Fields } from '@/forms/FormLayout'
import { NumberField } from '@/forms/NumberField'
import { ChoiceField, SelectField } from '@/forms/PickField'
import { TextField } from '@/forms/TextField'
import { StateBlock } from '@/ui/StateBlock'
import { CAPACITY, DESCRIPTION, INSTRUCTOR, TITLE, WAIT_CAPACITY, type ClassInput, type TypeChoice } from './class-form'

// 수업의 공통 칸. 수업 개설, 수업 수정(5-3), 템플릿(5-4)이 함께 쓴다. 화면마다 필요한 묶음만 쓴다.

/** 종류를 잠근 까닭(offHelp). 목록은 읽었는데 템플릿의 종류가 거기에 없다. */
export const NOT_LISTED = '지금 종류가 수업 종류 목록에 없어 바꿀 수 없어요.'

type Props<T extends FieldValues> = { control: Control<T> }

/** 칸의 이름은 어느 화면에서나 ClassInput의 이름이다. */
const at = <T extends FieldValues>(name: keyof ClassInput) => name as FieldPath<T>

/** 제목, 설명, 강사 이름 */
export function TextFields<T extends FieldValues & Pick<ClassInput, 'title' | 'description' | 'instructorName'>>({
  control,
  instructorHelp,
}: Props<T> & { instructorHelp?: string }) {
  return (
    <>
      <TextField control={control} name={at<T>('title')} required {...TITLE} />
      <TextField control={control} name={at<T>('description')} required={false} area {...DESCRIPTION} />
      <TextField control={control} name={at<T>('instructorName')} required={false} {...INSTRUCTOR} help={instructorHelp} />
    </>
  )
}

/** 정원, 대기 정원 */
export function CapacityFields<T extends FieldValues & Pick<ClassInput, 'capacity' | 'waitCapacity'>>({ control }: Props<T>) {
  return (
    <Fields pair>
      <NumberField control={control} name={at<T>('capacity')} label={CAPACITY.label} required unit="명" />
      <NumberField
        control={control}
        name={at<T>('waitCapacity')}
        label={WAIT_CAPACITY.label}
        required={false}
        unit="명"
        help="비우면 개설할 때의 센터 설정을 따라요."
      />
    </Fields>
  )
}

/** 노출 여부. 개설에서는 처음에 골라 두지 않는다. hiddenOff는 미노출로 바꿀 수 없는 까닭이다. */
export function VisibilityField<T extends FieldValues & Pick<ClassInput, 'visibility'>>({
  control,
  hiddenOff,
}: Props<T> & { hiddenOff?: string }) {
  return (
    <ChoiceField
      control={control}
      name={at<T>('visibility')}
      label="노출 여부"
      required
      options={[
        { id: 'shown', name: '노출', text: '회원 앱 목록에 보여요' },
        { id: 'hidden', name: '미노출', text: hiddenOff ?? '회원 앱 목록에 보이지 않아요', off: hiddenOff !== undefined },
      ]}
    />
  )
}

/**
 * 수업 종류. 고를 수 없으면 까닭과 종류를 만들러 가는 길(makeType)을 보인다. lockedBy는 종류를 잠근 까닭이 있는 곳의 id다.
 * offHelp는 choice.off인 까닭이 목록을 읽지 못한 것이 아닐 때 준다.
 */
export function TypeField<T extends FieldValues & Pick<ClassInput, 'classTypeId'>>({
  control,
  choice,
  makeType,
  onRetry,
  lockedBy,
  offHelp = '수업 종류 목록을 불러오지 못해 지금은 바꿀 수 없어요.',
}: Props<T> & { choice: TypeChoice; makeType: ReactNode; onRetry: () => void; lockedBy?: string; offHelp?: string }) {
  switch (choice.kind) {
    case 'loading':
      return <StateBlock inPanel kind="loading" title="수업 종류를 불러오고 있어요" />
    case 'empty':
      return (
        <StateBlock
          inPanel
          kind="empty"
          icon={Calendar}
          title="수업 종류를 먼저 만들어 주세요"
          lines={['종류가 하나 이상 있어야 고를 수 있어요.']}
          action={makeType}
        />
      )
    case 'error':
      return <StateBlock inPanel kind="error" title="수업 종류를 불러오지 못했어요" onRetry={onRetry} more={makeType} />
    case 'pick':
      return (
        <SelectField
          control={control}
          name={at<T>('classTypeId')}
          label="수업 종류"
          required
          options={choice.options}
          off={choice.off || lockedBy !== undefined}
          offBy={lockedBy}
          help={choice.off ? offHelp : undefined}
        />
      )
  }
}
