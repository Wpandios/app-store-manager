import { Response } from 'express';
import dayjs from 'dayjs';

export interface ApiResponseData {
  success: boolean;
  code: number;
  message: string;
  data?: any;
  errors?: any[];
  timestamp: string;
}

export class ApiResponse {
  /**
   * 成功响应
   */
  static success(
    res: Response,
    message: string = '操作成功',
    data?: any,
    code: number = 200
  ): Response<ApiResponseData> {
    const response: ApiResponseData = {
      success: true,
      code,
      message,
      data,
      timestamp: dayjs().toISOString()
    };

    return res.status(code).json(response);
  }

  /**
   * 错误响应
   */
  static error(
    res: Response,
    message: string = '操作失败',
    code: number = 500,
    errors?: any[]
  ): Response<ApiResponseData> {
    const response: ApiResponseData = {
      success: false,
      code,
      message,
      errors,
      timestamp: dayjs().toISOString()
    };

    return res.status(code).json(response);
  }

  /**
   * 创建成功响应
   */
  static created(
    res: Response,
    message: string = '创建成功',
    data?: any
  ): Response<ApiResponseData> {
    return ApiResponse.success(res, message, data, 201);
  }

  /**
   * 无内容响应
   */
  static noContent(res: Response, message: string = '无内容'): Response<ApiResponseData> {
    return ApiResponse.success(res, message, undefined, 204);
  }

  /**
   * 未授权响应
   */
  static unauthorized(
    res: Response,
    message: string = '未授权访问'
  ): Response<ApiResponseData> {
    return ApiResponse.error(res, message, 401);
  }

  /**
   * 禁止访问响应
   */
  static forbidden(
    res: Response,
    message: string = '禁止访问'
  ): Response<ApiResponseData> {
    return ApiResponse.error(res, message, 403);
  }

  /**
   * 资源不存在响应
   */
  static notFound(
    res: Response,
    message: string = '资源不存在'
  ): Response<ApiResponseData> {
    return ApiResponse.error(res, message, 404);
  }

  /**
   * 请求参数错误响应
   */
  static badRequest(
    res: Response,
    message: string = '请求参数错误',
    errors?: any[]
  ): Response<ApiResponseData> {
    return ApiResponse.error(res, message, 400, errors);
  }

  /**
   * 服务器内部错误响应
   */
  static internalError(
    res: Response,
    message: string = '服务器内部错误',
    errors?: any[]
  ): Response<ApiResponseData> {
    return ApiResponse.error(res, message, 500, errors);
  }

  /**
   * 分页响应
   */
  static paginate(
    res: Response,
    data: any[],
    pagination: {
      page: number;
      limit: number;
      total: number;
      pages: number;
    },
    message: string = '获取成功'
  ): Response<ApiResponseData> {
    const responseData = {
      items: data,
      pagination
    };

    return ApiResponse.success(res, message, responseData);
  }
}