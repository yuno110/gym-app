package com.gymapp;

import java.io.IOException;
import java.net.Proxy;
import java.net.ProxySelector;
import java.net.SocketAddress;
import java.net.URI;
import java.util.List;

import org.junit.platform.launcher.LauncherSession;
import org.junit.platform.launcher.LauncherSessionListener;

/**
 * 시험 JVM 전체에서 java.net HTTP 클라이언트가 이 PC 밖으로 나가지 못하게 한다. 접속할 길을 고르는 단계에서 거절하므로
 * 주소를 찾거나 연결하기 전에 실패한다. 푸시 시험이 실제 업체로 요청을 보내는 사고를 막는다.
 */
public final class LocalOnlyNetwork implements LauncherSessionListener {

	/** 막은 주소의 호스트. 시험이 확인한다. */
	public static volatile String lastBlocked;

	@Override
	public void launcherSessionOpened(LauncherSession session) {
		ProxySelector.setDefault(new ProxySelector() {
			@Override
			public List<Proxy> select(URI uri) {
				String host = uri.getHost();
				if (!"localhost".equals(host) && (host == null || !host.startsWith("127."))) {
					lastBlocked = host;
					throw new IllegalArgumentException("시험에서 외부 주소로 요청할 수 없음: " + host);
				}
				return List.of(Proxy.NO_PROXY);
			}

			@Override
			public void connectFailed(URI uri, SocketAddress address, IOException ex) {
				// 할 일 없음
			}
		});
	}


}
