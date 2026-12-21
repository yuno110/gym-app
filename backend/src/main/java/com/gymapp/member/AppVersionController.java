package com.gymapp.member;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.util.MultiValueMap;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;

/** X1은 공개 네 열만 읽는다. 설치된 빌드와 비교하는 주체는 앱이다(07 3장). */
@RestController
public class AppVersionController {

	private final ActorTransactions tx;

	public AppVersionController(ActorTransactions tx) {
		this.tx = tx;
	}

	public record AppVersion(String platform, int minimumBuild, int latestBuild, String storeUrl) {
	}

	@GetMapping("/api/v1/app-versions/{platform}")
	ApiResponse<AppVersion> version(@PathVariable String platform, @RequestParam MultiValueMap<String, String> query) {
		if (!query.isEmpty() || !("ios".equals(platform) || "android".equals(platform))) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		AppVersion version = this.tx.anonymous(jdbc -> jdbc.sql("""
				select platform, minimum_build, latest_build, store_url from api.app_versions where platform = :platform""")
			.param("platform", platform)
			.query((rs, n) -> new AppVersion(rs.getString("platform"), rs.getInt("minimum_build"),
					rs.getInt("latest_build"), rs.getString("store_url")))
			.optional()
			.orElseThrow(() -> new ApiException(ErrorCode.TEMPORARILY_UNAVAILABLE)));
		return ApiResponse.success(version);
	}

}
