import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View, type HostInstance } from 'react-native';

import { BottomSheet } from '../../components/bottom-sheet';
import { Button } from '../../components/button';
import { Card, LabelValue } from '../../components/card';
import { ChoiceList } from '../../components/choice-list';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { DatePickerSheet } from '../../components/date-picker-sheet';
import { EmptyState } from '../../components/empty-state';
import { IconButton } from '../../components/icon-button';
import { ListRow } from '../../components/list-row';
import { Loading } from '../../components/loading';
import { Notice } from '../../components/notice';
import { BackBar, Screen, SectionTitle } from '../../components/screen';
import { TabHeader } from '../../components/tab-header';
import { Text } from '../../components/text';
import { TextButton } from '../../components/text-button';
import { TextField } from '../../components/text-field';
import { useToast } from '../../components/toast';
import { addMonths, koreanToday, monthOf } from '../../dates/calendar';
import { typography, type TypographyName } from '../../theme/typography';

/** 개발용: 부품과 상태를 모아 휴대폰에서 눈으로 본다. 글은 화면 문구가 아니라 예시다. */
export default function PartsScreen() {
  const router = useRouter();
  const showToast = useToast();
  const nothing = () => {};

  const [gender, setGender] = useState<'a' | 'b'>('a');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('Example1!');
  const [date, setDate] = useState<string>();
  const [open, setOpen] = useState<'sheet' | 'sheet-dialog' | 'dialog' | 'date' | null>(null);
  const [busy, setBusy] = useState(false);
  const sheetButton = useRef<HostInstance>(null);
  const dialogButton = useRef<HostInstance>(null);
  const dateButton = useRef<HostInstance>(null);

  const today = koreanToday();
  const range = { min: today, max: `${addMonths(monthOf(today), 2)}-15` };

  const finish = () => {
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      setOpen(null);
      showToast('예시 처리를 마쳤어요');
    }, 2000);
  };

  return (
    <Screen
      title="부품 보기"
      lead="개발 중에만 보이는 화면이에요."
      bar={<BackBar onPress={() => router.back()} />}
      footer={
        <Button large label="결과 알림 띄우기" onPress={() => showToast('예시 알림이에요')} />
      }
    >
      <SectionTitle>창과 시트</SectionTitle>
      <Card>
        <Button ref={sheetButton} label="시트 열기" onPress={() => setOpen('sheet')} />
        <Button
          ref={dialogButton}
          kind="secondary"
          label="확인창 열기"
          onPress={() => setOpen('dialog')}
        />
        <Button
          ref={dateButton}
          kind="secondary"
          label="달력 열기"
          onPress={() => setOpen('date')}
        />
        <LabelValue label="고른 날" value={date ?? '없음'} />
      </Card>

      <SectionTitle>버튼</SectionTitle>
      <Card>
        <Button label="주 버튼" onPress={nothing} />
        <Button kind="secondary" label="보조 버튼" onPress={nothing} />
        <Button kind="danger" label="위험 버튼" onPress={nothing} />
        <Button label="비활성" disabledReason="사유가 버튼 위에 보여요" onPress={nothing} />
        <Button label="처리 중" busy onPress={nothing} />
        <TextButton label="글자 버튼" onPress={nothing} />
        <TextButton label="막힌 글자 버튼" disabledReason="예시 사유" onPress={nothing} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconButton icon="back" label="이전" background="fill" onPress={nothing} />
          <IconButton icon="right" label="다음" background="fill" disabled />
        </View>
      </Card>

      <SectionTitle>입력칸</SectionTitle>
      <Card content="fields">
        <TextField
          label="이름"
          placeholder="안내문"
          help="도움말이에요."
          value={name}
          onChangeText={setName}
        />
        <TextField label="비밀번호" password value={password} onChangeText={setPassword} />
        <TextField label="오류" error="다시 입력해 주세요" value="잘못된 값" onChangeText={nothing} />
        <TextField label="비활성" disabled value="바꿀 수 없음" onChangeText={nothing} />
        <ChoiceList
          inCard
          label="둘 중 하나"
          options={[
            { value: 'a', label: '첫째' },
            { value: 'b', label: '둘째' },
          ]}
          value={gender}
          onChange={setGender}
        />
        <ChoiceList
          inCard
          disabled
          label="막힌 선택"
          options={[
            { value: 'a', label: '첫째' },
            { value: 'b', label: '둘째' },
          ]}
          value="a"
          onChange={nothing}
        />
      </Card>

      <SectionTitle>안내와 상태</SectionTitle>
      <Notice kind="info" title="안내 제목" description="설명은 제목 아래에 보여요." />
      <Notice kind="warn" title="경고 제목" description="기호와 굵은 글로도 구별돼요." />
      <Notice kind="ok" title="완료 제목" />
      <Loading text="예시를 불러오는 중" />
      <EmptyState icon="ticket" title="빈 목록" description="보일 내용이 없을 때예요." />
      <EmptyState
        icon="cloudOff"
        title="조회 실패"
        description="다시 시도를 함께 둬요."
        action={<Button kind="secondary" label="다시 시도" onPress={nothing} />}
      />
      <EmptyState invite icon="building" title="권유" description="다음 행동을 권해요." />

      <SectionTitle>목록 행</SectionTitle>
      <ListRow title="이름" description="보조 글" onPress={nothing} />
      <ListRow title="막힌 줄" disabledReason="예시 사유" onPress={nothing} />
      <ListRow title="처리 중인 줄" busy onPress={nothing} />

      <SectionTitle>센터 이름이 있는 상단 바</SectionTitle>
      <View style={{ flexDirection: 'row' }}>
        <TabHeader centerName="예시 센터" unread onPressBell={nothing} onPressSettings={nothing} />
      </View>

      <SectionTitle>글자 크기</SectionTitle>
      <Card>
        {(Object.keys(typography) as TypographyName[]).map((variant) => (
          <Text key={variant} variant={variant}>
            {variant} 가나다 0123
          </Text>
        ))}
      </Card>

      <BottomSheet
        visible={open === 'sheet' || open === 'sheet-dialog'}
        title="예시 시트"
        busy={busy}
        onClose={() => setOpen(null)}
        returnFocusRef={sheetButton}
        footer={<Button large label="확인창 띄우기" onPress={() => setOpen('sheet-dialog')} />}
      >
        <Card title="카드 제목">
          <LabelValue label="라벨" value="값" />
          <Text>제목을 끌어내리거나 바깥을 누르거나 뒤로 가기로 닫혀요.</Text>
        </Card>
        <Notice kind="info" title="시트 위에 확인창이 겹쳐 떠요" />
        <ConfirmDialog
          visible={open === 'sheet-dialog'}
          title="예시를 확정할까요?"
          confirmLabel="확정"
          busy={busy}
          onConfirm={finish}
          onCancel={() => setOpen('sheet')}
        >
          2초 동안 처리 중으로 보이고, 그동안 닫히지 않아요
        </ConfirmDialog>
      </BottomSheet>

      <ConfirmDialog
        visible={open === 'dialog'}
        title="예시를 끝낼까요?"
        confirmLabel="끝내기"
        danger
        busy={busy}
        onConfirm={finish}
        onCancel={() => setOpen(null)}
        returnFocusRef={dialogButton}
      >
        되돌리기 어려운 일에는 위험 버튼을 써요
      </ConfirmDialog>

      <DatePickerSheet
        visible={open === 'date'}
        title="날짜"
        selected={date}
        range={range}
        rangeText="오늘부터 두 달 뒤 15일까지 고를 수 있어요."
        onSelect={setDate}
        onClose={() => setOpen(null)}
        returnFocusRef={dateButton}
      />
    </Screen>
  );
}
