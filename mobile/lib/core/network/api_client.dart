dart

import 'package:dio/dio.dart';

class ApiException implements Exception {
  final String code;
  final String message;
  final int? statusCode;
  final Map<String, dynamic>? meta;

  ApiException(this.code, this.message, {this.statusCode, this.meta});

  @override
  String toString() => 'ApiException($code): $message';
}

class ApiClient {
  final Dio _dio;
  final String? Function() getAccessToken;

  ApiClient({required String baseUrl, required this.getAccessToken})
      : _dio = Dio(BaseOptions(
          baseUrl: baseUrl,
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 10),
        )) {
    _dio.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      final token = getAccessToken();
      if (token != null && options.extra['skipAuth'] != true) {
        options.headers['Authorization'] = 'Bearer $token';
      }
      return handler.next(options);
    }));
  }
k  Future<T> get<T>(String path, {Map<String, dynamic>? queryParameters, bool skipAuth = false}) =>
      _request<T>(() => _dio.get(path, queryParameters: queryParameters, options: Options(extra: {'skipAuth': skipAuth})));

  Future<T> post<T>(String path, {Object? data, bool skipAuth = false}) =>
      _request<T>(() => _dio.post(path, data: data, options: Options(extra: {'skipAuth': skipAuth})));

  Future<T> put<T>(String path, {Object? data}) => _request<T>(() => _dio.put(path, data: data));

  Future<T> patch<T>(String path, {Object? data}) => _request<T>(() => _dio.patch(path, data: data));

  Future<T> delete<T>(String path) => _request<T>(() => _dio.delete(path));

  Future<T> _request<T>(Future<Response> Function() call) async {
    late Response response;
    try {
      response = await call();
    } on DioException catch (e) {
      if (e.response == null) {
        throw ApiException('NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.');
      }
      response = e.response!;
    }

    final envelope = response.data;
    if (envelope is! Map<String, dynamic>) {
      throw ApiException('INVALID_RESPONSE', 'The server returned an unexpected response.', statusCode: response.statusCode);
    }

    final success = envelope['success'] == true;
    if (!success) {
      final error = envelope['error'] as Map<String, dynamic>?;
      throw ApiException(
        error?['code'] as String? ?? 'UNKNOWN_ERROR',
        error?['message'] as String? ?? 'Something went wrong.',
        statusCode: response.statusCode,
        meta: envelope['meta'] as Map<String, dynamic>?,
      );
    }

    return envelope['data'] as T;
  }
}