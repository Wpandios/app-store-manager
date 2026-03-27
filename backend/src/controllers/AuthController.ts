import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import authService, { LoginCredentials, RegisterData } from '../services/AuthService';
import { ApiResponse } from '../utils/ApiResponse';

export class AuthController {
  /**
   * 用户注册
   */
  async register(req: Request, res: Response) {
    try {
      // 验证请求数据
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return ApiResponse.error(res, '参数验证失败', 400, errors.array());
      }

      const data: RegisterData = req.body;
      const result = await authService.register(data);

      return ApiResponse.success(res, '注册成功', result);
    } catch (error: any) {
      return ApiResponse.error(res, error.message || '注册失败');
    }
  }

  /**
   * 用户登录
   */
  async login(req: Request, res: Response) {
    try {
      // 验证请求数据
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return ApiResponse.error(res, '参数验证失败', 400, errors.array());
      }

      const credentials: LoginCredentials = req.body;
      const result = await authService.login(credentials);

      return ApiResponse.success(res, '登录成功', result);
    } catch (error: any) {
      return ApiResponse.error(res, error.message || '登录失败');
    }
  }

  /**
   * 获取当前用户信息
   */
  async getCurrentUser(req: Request, res: Response) {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        return ApiResponse.error(res, '未授权访问', 401);
      }

      const user = await authService.getCurrentUser(userId);
      if (!user) {
        return ApiResponse.error(res, '用户不存在', 404);
      }

      return ApiResponse.success(res, '获取成功', { user });
    } catch (error: any) {
      return ApiResponse.error(res, error.message || '获取用户信息失败');
    }
  }

  /**
   * 更新用户信息
   */
  async updateProfile(req: Request, res: Response) {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        return ApiResponse.error(res, '未授权访问', 401);
      }

      const data = req.body;
      const updatedUser = await authService.updateUser(userId, data);

      return ApiResponse.success(res, '更新成功', { user: updatedUser });
    } catch (error: any) {
      return ApiResponse.error(res, error.message || '更新用户信息失败');
    }
  }

  /**
   * 更新密码
   */
  async updatePassword(req: Request, res: Response) {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        return ApiResponse.error(res, '未授权访问', 401);
      }

      const { oldPassword, newPassword } = req.body;
      if (!oldPassword || !newPassword) {
        return ApiResponse.error(res, '旧密码和新密码不能为空', 400);
      }

      const success = await authService.updatePassword(userId, oldPassword, newPassword);
      if (!success) {
        return ApiResponse.error(res, '更新密码失败');
      }

      return ApiResponse.success(res, '密码更新成功');
    } catch (error: any) {
      return ApiResponse.error(res, error.message || '更新密码失败');
    }
  }

  /**
   * 登出
   */
  async logout(req: Request, res: Response) {
    try {
      // 由于JWT是无状态的，客户端只需要删除token即可
      return ApiResponse.success(res, '登出成功');
    } catch (error: any) {
      return ApiResponse.error(res, error.message || '登出失败');
    }
  }

  /**
   * 刷新Token
   */
  async refreshToken(req: Request, res: Response) {
    try {
      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) {
        return ApiResponse.error(res, '未提供Token', 401);
      }

      // 验证当前token
      const payload = authService.verifyToken(token);
      
      // 获取用户信息
      const user = await authService.getCurrentUser(payload.id);
      if (!user) {
        return ApiResponse.error(res, '用户不存在', 404);
      }

      // 生成新token
      const newToken = authService.generateToken(user as any);

      return ApiResponse.success(res, 'Token刷新成功', {
        token: newToken,
        user
      });
    } catch (error: any) {
      return ApiResponse.error(res, error.message || 'Token刷新失败', 401);
    }
  }
}

export default new AuthController();