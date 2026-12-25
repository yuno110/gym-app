import { useWatch, type Control } from 'react-hook-form'
import { Fields, FormColumns } from '@/forms/FormLayout'
import { ChoiceField } from '@/forms/PickField'
import { TextField } from '@/forms/TextField'
import { Panel } from '@/ui/Panel'
import { BODY, PINS, TITLE, type NoticeForm } from './notice-form'
import { NoticePreview } from './NoticePreview'

type Props = {
  control: Control<NoticeForm>
  /** 고정 여부의 도움말 */
  pinHelp: string
  /** 미리 보기에 보일 게시 날짜 */
  day: string
}

/** 공지의 입력 칸과 미리 보기. 작성과 수정이 함께 쓴다. */
export function NoticeFields({ control, pinHelp, day }: Props) {
  const form = useWatch({ control }) as NoticeForm
  return (
    <FormColumns>
      <Panel title="공지 내용" aria-label="공지 내용" headClassName="sr-only">
        {/* 제목 줄이 보이지 않으므로 칸이 제목 줄과 띄우는 만큼 당긴다. */}
        <div className="-mt-gym-12">
          <Fields>
            <TextField control={control} name="title" required {...TITLE} />
            <TextField control={control} name="body" required area rows={10} {...BODY} />
            <ChoiceField control={control} name="pin" label="고정 여부" required options={PINS} help={pinHelp} />
          </Fields>
        </div>
      </Panel>
      <NoticePreview form={form} day={day} />
    </FormColumns>
  )
}
