import { v4 as uuidv4 } from 'uuid';
import { BaseModel } from './BaseModel';
import db from '../config/database';

export interface App {
  id?: number;
  name: string;
  package_name: string;
  app_key: string;
  developer_id: number;
  icon_url?: string;
  description?: string;
  category?: string;
  status: 'active' | 'inactive' | 'archived' | 'deleted';
  created_at?: Date;
  updated_at?: Date;
}

export interface CreateAppData {
  name: string;
  package_name: string;
  developer_id: number;
  icon_url?: string;
  description?: string;
  category?: string;
}

export interface UpdateAppData {
  name?: string;
  package_name?: string;
  icon_url?: string;
  description?: string;
  category?: string;
  status?: App['status'];
}

export class AppModel extends BaseModel<App> {
  constructor() {
    super('apps');
  }

  /**
   * 创建应用（自动生成app_key）
   */
  async create(data: CreateAppData): Promise<App> {
    const appData: Partial<App> = {
      ...data,
      app_key: uuidv4(),
      status: 'active'
    };

    return super.create(appData);
  }

  /**
   * 获取开发者所有应用
   */
  async findByDeveloper(developerId: number): Promise<App[]> {
    return db(this.tableName)
      .where({ developer_id: developerId, status: 'active' })
      .orderBy('created_at', 'desc');
  }

  /**
   * 根据包名查找应用
   */
  async findByPackageName(packageName: string): Promise<App | null> {
    return db(this.tableName)
      .where({ package_name: packageName })
      .first();
  }

  /**
   * 获取应用统计信息
   */
  async getStats(appId: number): Promise<{
    version_count: number;
    last_version?: string;
    store_count: number;
  }> {
    // 版本数量
    const versionCount = await db('versions')
      .where({ app_id: appId })
      .count('* as count')
      .first();

    // 最新版本
    const lastVersion = await db('versions')
      .where({ app_id: appId })
      .orderBy('created_at', 'desc')
      .first();

    // 商店凭证数量
    const storeCount = await db('store_credentials')
      .where({ app_id: appId, status: 'active' })
      .count('* as count')
      .first();

    return {
      version_count: versionCount ? Number(versionCount.count) : 0,
      last_version: lastVersion ? lastVersion.version_name : undefined,
      store_count: storeCount ? Number(storeCount.count) : 0
    };
  }

  /**
   * 搜索应用
   */
  async search(query: string, developerId?: number): Promise<App[]> {
    let q = db(this.tableName)
      .where(function() {
        this.where('name', 'like', `%${query}%`)
          .orWhere('package_name', 'like', `%${query}%`)
          .orWhere('description', 'like', `%${query}%`);
      })
      .andWhere('status', 'active');

    if (developerId) {
      q = q.andWhere('developer_id', developerId);
    }

    return q.orderBy('created_at', 'desc');
  }

  /**
   * 验证应用权限（检查用户是否有权访问该应用）
   */
  async checkPermission(appId: number, userId: number): Promise<boolean> {
    // 如果是管理员，则允许访问
    const user = await db('users').where({ id: userId }).first();
    if (user?.role === 'admin') {
      return true;
    }

    // 如果是开发者，检查应用是否属于该开发者
    if (user?.role === 'developer') {
      const app = await this.findById(appId);
      return app?.developer_id === user.id;
    }

    return false;
  }

  /**
   * 统计各分类应用数量
   */
  async countByCategory(developerId?: number): Promise<Record<string, number>> {
    let query = db(this.tableName)
      .select('category')
      .count('* as count')
      .where('status', 'active')
      .groupBy('category');

    if (developerId) {
      query = query.where('developer_id', developerId);
    }

    const result = await query;

    const counts: Record<string, number> = {};
    result.forEach(row => {
      counts[row.category || '未分类'] = Number(row.count);
    });

    return counts;
  }
}

export default new AppModel();