/** 서버의 번호(010 + 8자리)를 010-0000-0000 꼴로 보인다. 그 꼴이 아니면 짐작해 고치지 않고 그대로 보인다. */
export const phoneLabel = (phone: string) => phone.replace(/^010(\d{4})(\d{4})$/, '010-$1-$2')
