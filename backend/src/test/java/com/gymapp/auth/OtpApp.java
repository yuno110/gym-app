package com.gymapp.auth;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

import javax.imageio.ImageIO;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

/** 시험용 인증 앱. 휴대폰처럼 응답의 QR 그림만 읽어 번호를 만든다. */
record OtpApp(String uri, byte[] secret) {

	static OtpApp scan(String qrPng) throws Exception {
		var image = ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(qrPng)));
		int w = image.getWidth();
		int h = image.getHeight();
		var bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(w, h, image.getRGB(0, 0, w, h, null, 0, w))));
		// 화면을 찍은 사진이 아니라 원본 그림이므로 위치를 찾지 않고 바로 읽는다. 위치 찾기는 정상 그림도 약 1%에서 실패했다.
		String uri = new QRCodeReader().decode(bitmap, Map.of(DecodeHintType.PURE_BARCODE, true)).getText();
		String encoded = URI.create(uri).getRawQuery().replaceAll(".*secret=([A-Z2-7]+).*", "$1");
		return new OtpApp(uri, base32(encoded));
	}

	private static byte[] base32(String text) {
		byte[] out = new byte[text.length() * 5 / 8];
		long buffer = 0;
		int bits = 0;
		int n = 0;
		for (char c : text.toCharArray()) {
			buffer = buffer << 5 | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);
			bits += 5;
			if (bits >= 8) out[n++] = (byte) (buffer >> (bits -= 8));
		}
		return out;
	}

	String label() {
		return URLDecoder.decode(URI.create(this.uri).getRawPath(), StandardCharsets.UTF_8);
	}

	String code(Instant at) {
		return code(at, 0);
	}

	/** offset 구간 뒤의 번호. */
	String code(Instant at, int offset) {
		return Totp.code(this.secret, Totp.step(at.getEpochSecond()) + offset, 6);
	}

	/** 허용 폭 안의 어떤 번호와도 다른 6자리. */
	String wrong(Instant at) {
		for (int i = 0;; i++) {
			String code = String.format("%06d", i);
			if (!code.equals(code(at, -1)) && !code.equals(code(at)) && !code.equals(code(at, 1))) return code;
		}
	}

}
