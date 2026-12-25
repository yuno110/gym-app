import { createCn } from 'cn/config'

const isToken = (value: string) => value.startsWith('gym-')
const isTextSizeToken = (value: string) =>
  /^gym-(title|heading|figure|button|body|label|small|caption)-\d+$/.test(value)

/**
 * 클래스 이름을 합친다. theme.css가 연 토큰 이름을 알려 주지 않으면
 * text-gym-body-15를 색으로 보고 text-gym-muted와 겹친다며 지운다.
 */
export const cn = createCn({
  extend: {
    theme: {
      text: [isTextSizeToken],
      spacing: [isToken],
      radius: [isToken],
      shadow: [isToken],
    },
    classGroups: {
      'border-w': ['border-gym-control'],
    },
  },
})
