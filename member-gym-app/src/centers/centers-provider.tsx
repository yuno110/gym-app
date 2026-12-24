import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { MyCenters } from '../../../contracts/generated/member';
import type { LoginOwner } from '../api/auth-tokens';
import { useToast } from '../components/toast';
import { memberQueries } from '../queries/app-queries';
import { hasFailed } from '../queries/member-queries';
import { session } from '../session/current-session';
import { chooseCenter, type Center } from './center-view';

type Centers = {
  owner: LoginOwner;
  /** 내 센터 목록(09) */
  query: UseQueryResult<MyCenters>;
  /** 지금 센터. 아직 읽지 못했거나 등록된 센터가 없으면 null이다. */
  center: Center | null;
  selectCenter: (centerId: string) => void;
};

const finishedTexts = { signup: '가입이 완료됐어요', reset: '비밀번호를 바꿨어요' };

const CentersContext = createContext<Centers | null>(null);

/**
 * 내 센터 목록을 읽고 지금 센터를 정한다. 고른 센터는 메모리에만 있어서 앱을 다시 켜거나
 * 다시 로그인하면 첫 센터부터 연다. SessionGate 안에 있어 로그아웃하면 함께 사라진다.
 */
export function CentersProvider({ children }: { children: ReactNode }) {
  const [owner] = useState(readOwner);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const query = useQuery(memberQueries.centers(owner));

  const center = query.data ? chooseCenter(query.data.active, selectedId) : null;
  const centerId = center?.centerId ?? null;
  // 처음 정한 센터도 고른 것으로 적어 둔다. 그래야 새로 승인된 센터가 목록 앞에 와도 바뀌지 않는다.
  if (query.data && centerId !== selectedId) setSelectedId(centerId);

  // 센터가 없던 회원의 첫 승인을 알게 되면 어느 화면에 있든 수강권 탭으로 간다.
  const router = useRouter();
  const hadNone = useRef(false);
  const loaded = query.data !== undefined;
  useEffect(() => {
    if (loaded && centerId !== null && hadNone.current) router.dismissTo('/');
    if (loaded) hadNone.current = centerId === null;
  }, [router, loaded, centerId]);

  // 가입이나 비밀번호 찾기를 마친 알림. 목록을 읽어 갈 화면이 정해진 뒤에 한 번만 띄운다.
  const showToast = useToast();
  const [finished, setFinished] = useState(readFinished);
  const settled = loaded || hasFailed(query);
  useEffect(() => {
    if (!finished || !settled) return;
    showToast(finishedTexts[finished]);
    setFinished(undefined);
  }, [finished, settled, showToast]);

  // 다른 센터로 옮기거나 접근을 잃으면 떠난 센터의 내용을 지운다.
  useEffect(() => {
    if (centerId === null) return;
    return () => memberQueries.forgetCenter(owner, centerId);
  }, [owner, centerId]);

  return (
    <CentersContext.Provider value={{ owner, query, center, selectCenter: setSelectedId }}>
      {children}
    </CentersContext.Provider>
  );
}

function readOwner(): LoginOwner {
  const state = session.getState();
  if (state.kind !== 'signed-in') throw new Error('로그인한 화면에서만 쓸 수 있어요.');
  return { userId: state.userId, sessionId: state.sessionId };
}

/** 방금 마친 일. 로그인 상태에 있고, 앱을 다시 켜거나 다시 로그인하면 없다. */
function readFinished() {
  const state = session.getState();
  return state.kind === 'signed-in' ? state.finished : undefined;
}

export function useCenters(): Centers {
  const centers = useContext(CentersContext);
  if (!centers) throw new Error('CentersProvider 안에서만 쓸 수 있어요.');
  return centers;
}
