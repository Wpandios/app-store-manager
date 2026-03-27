import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { ApiResponse } from '../utils/ApiResponse';

dotenv.config();

export interface AuthRequest extends Request {
  user?: any;
}

/**
 * 验证JWT Token中间件
 */
export const authenticate = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // 从headers中获取token
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return ApiResponse.unauthorized(res, '未提供有效的Token');
    }

    const token = authHeader.substring(7);
    const jwtSecret = process.env.JWT_SECRET || 'your_jwt_secret_key_here_change_me';

    // 验证token
    const decoded = jwt.verify(token, jwtSecret) as any;
    
    // 将用户信息附加到request对象
    req.user = {
      id: decoded.id,
      username: decoded.username,
      email: decoded.email,
      role: decoded.role
    };

    next();
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      return ApiResponse.unauthorized(res, 'Token已过期');
    } else if (error.name === 'JsonWebTokenError') {
      return ApiResponse.unauthorized(res, '无效的Token');
    } else {
      return ApiResponse.unauthorized(res, '认证失败');
    }
  }
};

/**
 * 检查用户角色权限中间件
 */
export const authorize = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const user = req.user;
      
      if (!user) {
        return ApiResponse.unauthorized(res, '未授权访问');
      }

      // 检查用户角色是否在允许的列表中
      if (!roles.includes(user.role)) {
        return ApiResponse.forbidden(res, '权限不足');
      }

      next();
    } catch (error: any) {
      return ApiResponse.forbidden(res, '权限验证失败');
    }
  };
};

/**
 * 检查是否是应用所有者中间件
 */
export const isAppOwner = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.user;
    const appId = req.params.id || req.params.appId || req.body.app_id;

    if (!user) {
      return ApiResponse.unauthorized(res, '未授权访问');
    }

    // 如果是管理员，允许访问
    if (user.role === 'admin') {
      return next();
    }

    // 检查应用所有权
    const db = require('../config/database').default;
    const app = await db('apps')
      .where({ id: appId, developer_id: user.id })
      .first();

    if (!app) {
      return ApiResponse.forbidden(res, '您无权访问此应用');
    }

    next();
  } catch (error: any) {
    return ApiResponse.forbidden(res, '权限验证失败');
  }
};

/**
 * 检查是否是版本所有者中间件
 */
export const isVersionOwner = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.user;
    const versionId = req.params.id || req.params.versionId || req.body.version_id;

    if (!user) {
      return ApiResponse.unauthorized(res, '未授权访问');
    }

    // 如果是管理员，允许访问
    if (user.role === 'admin') {
      return next();
    }

    // 检查版本所有权
    const db = require('../config/database').default;
    const version = await db('versions')
      .select('versions.*', 'apps.developer_id')
      .join('apps', 'versions.app_id', 'apps.id')
      .where('versions.id', versionId)
      .first();

    if (!version) {
      return ApiResponse.notFound(res, '版本不存在');
    }

    if (version.developer_id !== user.id) {
      return ApiResponse.forbidden(res, '您无权访问此版本');
    }

    next();
  } catch (error: any) {
    return ApiResponse.forbidden(res, '权限验证失败');
  }
};