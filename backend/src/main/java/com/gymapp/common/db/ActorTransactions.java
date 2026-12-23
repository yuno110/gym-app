package com.gymapp.common.db;

import java.time.Duration;
import java.util.function.Function;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * DB 함수 호출의 공통 거래(결정 D2 메모 확정: DB 함수 호출은 JdbcClient, 엔티티는 JPA).
 *
 * <p>주체가 있으면 거래를 연 직후 {@code set_config(이름, 값, true)}로 계정·세션을 넘긴다. 세 번째 인자 true 는
 * "거래 한정"이라 커밋·롤백과 함께 값이 사라지므로 연결 풀에 이전 주체가 남지 않는다(결정 D3, 06 6장).
 * DB 쪽 {@code private.request_actor()}가 이 값을 읽고 없거나 형식이 틀리면 GA001 로 거절한다.
 *
 * <p>모든 호출은 새 거래(REQUIRES_NEW 가 아닌 REQUIRED, 바깥 거래가 없으면 새 거래)에서 한 번에 끝난다.
 * 바깥 거래 안에서 부르면 같은 거래에 합류하며 주체 설정도 그 거래가 끝날 때까지 유지된다.
 *
 * <p>HTTP 요청의 DB 문장은 모두 여기를 지나므로 문장 시간 제한({@code gym.db.request-statement-timeout})도 같은 방법으로
 * 거래에만 건다. 넘으면 57014로 거래가 되돌려지고 503이다. 정기 작업과 푸시 발송은 여기를 지나지 않는다.
 */
@Component
public class ActorTransactions {

	/** {@code private.request_actor()}가 읽는 설정 이름. V2 와 같아야 한다. */
	public static final String ACCOUNT_SETTING = "gym.actor_account_id";

	public static final String SESSION_SETTING = "gym.actor_session_id";

	/** 앱 관리자의 요청에만 넘긴다. V36의 활동 기록 트리거가 읽는다. */
	public static final String ACTIVITY_SETTING = "gym.activity_id";

	private final JdbcClient jdbc;

	private final TransactionTemplate transactions;

	private final String statementTimeout;

	public ActorTransactions(JdbcClient jdbc, PlatformTransactionManager transactionManager,
			@Value("${gym.db.request-statement-timeout}") Duration statementTimeout) {
		if (statementTimeout.toMillis() < 1) {
			throw new IllegalArgumentException("gym.db.request-statement-timeout은 1ms 이상이어야 합니다.");
		}
		this.jdbc = jdbc;
		this.statementTimeout = statementTimeout.toMillis() + "ms";
		this.transactions = new TransactionTemplate(transactionManager);
		this.transactions.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
		this.transactions.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
	}

	/** 주체 없이(공개 인증 엔드포인트) 한 거래로 실행한다. */
	public <T> T anonymous(Function<JdbcClient, T> work) {
		return this.transactions.execute(status -> {
			this.jdbc.sql("select pg_catalog.set_config('statement_timeout', ?, true)")
				.param(this.statementTimeout)
				.query((rs, rowNum) -> rowNum)
				.single();
			return work.apply(this.jdbc);
		});
	}

	/** 주체를 거래 한정 설정값으로 넘긴 뒤 한 거래로 실행한다. */
	public <T> T asActor(DbActor actor, Function<JdbcClient, T> work) {
		return this.transactions.execute(status -> {
			this.jdbc.sql("select pg_catalog.set_config(:accountName, :accountId, true), "
					+ "pg_catalog.set_config(:sessionName, :sessionId, true), "
					+ "pg_catalog.set_config('statement_timeout', :statementTimeout, true)")
				.param("statementTimeout", this.statementTimeout)
				.param("accountName", ACCOUNT_SETTING)
				.param("accountId", actor.accountId().toString())
				.param("sessionName", SESSION_SETTING)
				.param("sessionId", actor.sessionId().toString())
				.query((rs, rowNum) -> rowNum)
				.single();
			if (actor.activityId() != null) {
				this.jdbc.sql("select pg_catalog.set_config(?, ?, true)")
					.params(ACTIVITY_SETTING, actor.activityId().toString())
					.query((rs, rowNum) -> rowNum)
					.single();
			}
			return work.apply(this.jdbc);
		});
	}

}
