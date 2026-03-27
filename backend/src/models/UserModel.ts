import bcrypt from 'bcryptjs';
import db from '../config/database';
import { BaseModel } from './BaseModel';

export interface User {
  id?: number;
  username: string;
  email: string;
  password_hash: string;
  role: 'admin' | 'developer' | 'operator' | 'viewer';
  status: 'active' | 'inactive' | 'suspended' | 'deleted';
  created_at?: Date;
  updated_at?: Date;
}

export interface CreateUserData {
  username: string;
  email: string;
  password: string;
  role?: User['role'];
}

export interface UpdateUserData {
  username?: string;
  email?: string;
  role?: User['role'];
  status?: User['status'];
}

export class UserModel extends BaseModel<User> {
  constructor() {
    super('users');
  }

  /**
   * 创建用户（包含密码加密）
   */
  async createWithPassword(data: CreateUserData): Promise<User> {
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(data.password, salt);

    const userData: Partial<User> = {
      username: data.username,
      email: data.email,
      password_hash,
      role: data.role || 'user',
      status: 'active'
    };

    return super.create(userData);
  }

  /**
   * 验证用户密码
   */
  async verifyPassword(user: User, password: string): Promise<boolean> {
    return bcrypt.compare(password, user.password_hash);
  }

  /**
   * 更新用户密码
   */
  async updatePassword(id: number, newPassword: string): Promise<boolean> {
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(newPassword, salt);

    const result = await db(this.tableName)
      .where({ id })
      .update({ password_hash, updated_at: db.fn.now() });

    return result > 0;
  }

  /**
   * 根据用户名或邮箱查找用户
   */
  async findByUsernameOrEmail(identifier: string): Promise<User | null> {
    return db(this.tableName)
      .where('username', identifier)
      .orWhere('email', identifier)
      .first();
  }

  /**
   * 检查用户名或邮箱是否已存在
   */
  async checkExists(username: string, email: string): Promise<{ username: boolean; email: boolean }> {
    const result = await db(this.tableName)
      .where('username', username)
      .orWhere('email', email)
      .select('username', 'email');

    return {
      username: result.some(user => user.username === username),
      email: result.some(user => user.email === email)
    };
  }

  /**
   * 获取活跃用户列表
   */
  async getActiveUsers(): Promise<User[]> {
    return db(this.tableName)
      .where('status', 'active')
      .orderBy('created_at', 'desc');
  }

  /**
   * 统计各角色用户数量
   */
  async countByRole(): Promise<Record<string, number>> {
    const result = await db(this.tableName)
      .select('role')
      .count('* as count')
      .groupBy('role');

    const counts: Record<string, number> = {};
    result.forEach(row => {
      counts[row.role] = Number(row.count);
    });

    return counts;
  }
}

export default new UserModel();