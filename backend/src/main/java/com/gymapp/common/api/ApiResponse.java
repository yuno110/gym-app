package com.gymapp.common.api;

/**
 * 응답 봉투 {@code {ok,data,error}}(결정 D12, 07 1장). 성공은 error=null, 실패는 data=null 이다.
 */
public record ApiResponse<T>(boolean ok, T data, ApiError error) {

	public record ApiError(String code, boolean retryable) {
	}

	public static <T> ApiResponse<T> success(T data) {
		return new ApiResponse<>(true, data, null);
	}

	public static ApiResponse<Void> failure(ErrorCode code) {
		return new ApiResponse<>(false, null, new ApiError(code.name(), code.retryable()));
	}

}
