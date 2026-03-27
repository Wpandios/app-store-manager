import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import userModel, { User } from '../models/UserModel';

dotenv.config();

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface RegisterData {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  role?: User['role'];
}

export interface AuthResponse {
  user: Omit<User, 'password_hash'>;
  token: string;
}

export class AuthService {
  private readonly jwtSecret: string;
  private readonly jwtExpiresIn: string;

  constructor() {
    this.jwtSecret = process.env.JWT_SECRET || 'your_jwt_secret_key_here_change_me';
    this.jwtExpiresIn = process.env.JWT_EXPIRES_IN || '7d';
  }

  /**
   * 用户注册
   */
  async register(data: RegisterData): Promise<AuthResponse> {
    // 验证密码
    if (data.password !== data.confirmPassword) {
      throw new Error('密码和确认密码不匹配');
    }

    // 检查用户名和邮箱是否已存在
    const exists = await userModel.checkExists(data.username, data.email);
    if (exists.username) {
      throw new Error('用户名已存在');
    }
    if (exists.email) {
      throw new Error('邮箱已存在');
    }

    // 创建用户
    const user = await userModel.createWithPassword({
      username: data.username,
      email: data.email,
      password: data.password,
      role: data.role
    });

    // 生成token
    const token = this.generateToken(user);

    // 移除敏感信息
    const { password_hash, ...userWithoutPassword } = user;

    return {
      user: userWithoutPassword,
      token
    };
  }

  /**
   * 用户登录
   */
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    // 查找用户
    const user = await userModel.findByUsernameOrEmail(credentials.username);
    if (!user) {
      throw new Error('用户名或密码错误');
    }

    // 验证用户状态
    if (user.status !== 'active') {
      throw new Error('用户账户已被禁用');
    }

    // 验证密码
    const isValidPassword = await userModel.verifyPassword(user, credentials.password);
    if (!isValidPassword) {
      throw new Error('用户名或密码错误');
    }

    // 生成token
    const token = this.generateToken(user);

    // 移除敏感信息
    const { password_hash, ...userWithoutPassword } = user;

    return {
      user: userWithoutPassword,
      token
    };
  }

  /**
   * 生成JWT Token
   */
  generateToken(user: User): string {
    const payload = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.jwtExpiresIn
    });
  }

  /**
   * 验证JWT Token
   */
  verifyToken(token: string): any {
    try {
      return jwt.verify(token, this.jwtSecret);
    } catch (error) {
      throw new Error('无效的Token');
    }
  }

  /**
   * 获取当前用户信息
   */
  async getCurrentUser(userId: number): Promise<Omit<User, 'password_hash'> | null> {
    const user = await userModel.findById(userId);
    if (!user) {
      return null;
    }

    const { password_hash, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  /**
   * 更新用户信息
   */
  async updateUser(userId: number, data: Partial<User>): Promise<Omit<User, 'password_hash'>> {
    const updatedUser = await userModel.update(userId, data);
    if (!updatedUser) {
      throw new Error('用户不存在');
    }

    const { password_hash, ...userWithoutPassword } = updatedUser;
    return userWithoutPassword;
  }

  /**
   * 更新用户密码
   */
  async updatePassword(userId: number, oldPassword: string, newPassword: string): Promise<boolean> {
    // 获取用户
    const user = await userModel.findById(userId);
    if (!user) {
      throw new Error('用户不存在');
    }

    // 验证旧密码
    const isValidPassword = await userModel.verifyPassword(user, oldPassword);
    if (!isValidPassword) {
      throw new Error('旧密码错误');
    }

    // 更新密码
    return await userModel.updatePassword(userId, newPassword);
  }

  /**
   * 重置用户密码（管理员操作）
   */
  async resetPassword(adminId: number, userId: number, newPassword: string): Promise<boolean> {
    // 检查管理员权限
    const admin = await userModel.findById(adminId);
    if (!admin || admin.role !== 'admin') {
      throw new Error('权限不足');
    }

    // 更新密码
    return await userModel.updatePassword(userId, newPassword);
  }
}

export default new AuthService();