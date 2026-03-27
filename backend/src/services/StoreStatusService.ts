import db from '../config/database';
import dayjs from 'dayjs';
import { BaseModel } from '../models/BaseModel';

export interface AppStoreStatus {
  id?: number;
  app_id: number;
  store_id: number;
  current_version?: string;
  store_status?: string;
  review_status?: string;
  last_review_date?: Date;
  last_updated_date?: Date;
  download_count?: number;
  rating?: number;
  review_count?: number;
  store_url?: string;
  data_source: 'api' | 'manual' | 'scraping';
  last_sync_at?: Date;
  sync_status: 'pending' | 'syncing' | 'success' | 'failed' | 'partial';
  created_at?: Date;
  updated_at?: Date;
}

export interface StoreStatusData {
  current_version?: string;
  store_status?: string;
  review_status?: string;
  last_review_date?: string;
  last_updated_date?: string;
  download_count?: number;
  rating?: number;
  review_count?: number;
  store_url?: string;
  data_source?: 'api' | 'manual' | 'scraping' | 'api_limited';
  last_sync_at?: Date;
}

export interface SyncResult {
  success: boolean;
  synced_count: number;
  failed_count: number;
  total_count: number;
  errors: string[];
}

export class StoreStatusService {
  private readonly syncInterval = 3600000; // 1小时同步一次

  /**
   * 同步单个应用在商店的状态
   */
  async syncAppStoreStatus(appId: number, storeId: number): Promise<boolean> {
    try {
      // 更新同步状态
      await this.updateSyncStatus(appId, storeId, 'syncing');

      // TODO: 实际调用商店API获取状态
      // 这里模拟API调用
      const statusData = await this.fetchStoreStatusFromAPI(appId, storeId);

      if (statusData) {
        // 保存状态数据
        await this.saveStoreStatus(appId, storeId, statusData);
        
        // 更新同步状态
        await this.updateSyncStatus(appId, storeId, 'success');
        return true;
      } else {
        await this.updateSyncStatus(appId, storeId, 'failed');
        return false;
      }
    } catch (error: any) {
      console.error(`同步应用 ${appId} 在商店 ${storeId} 状态失败:`, error);
      await this.updateSyncStatus(appId, storeId, 'failed', error.message);
      return false;
    }
  }

  /**
   * 批量同步所有应用的状态
   */
  async batchSyncAllStatus(): Promise<SyncResult> {
    const result: SyncResult = {
      success: false,
      synced_count: 0,
      failed_count: 0,
      total_count: 0,
      errors: []
    };

    try {
      // 获取所有需要同步的应用-商店组合
      const appsToSync = await this.getAppsToSync();
      result.total_count = appsToSync.length;

      if (appsToSync.length === 0) {
        result.success = true;
        return result;
      }

      // 分批同步，避免并发过高
      const batchSize = 5;
      const batches = [];
      
      for (let i = 0; i < appsToSync.length; i += batchSize) {
        batches.push(appsToSync.slice(i, i + batchSize));
      }

      for (const batch of batches) {
        const batchPromises = batch.map(async ({ app_id, store_id }) => {
          try {
            const success = await this.syncAppStoreStatus(app_id, store_id);
            return { app_id, store_id, success };
          } catch (error: any) {
            return { app_id, store_id, success: false, error: error.message };
          }
        });

        const batchResults = await Promise.all(batchPromises);
        
        batchResults.forEach(resultItem => {
          if (resultItem.success) {
            result.synced_count++;
          } else {
            result.failed_count++;
            if (resultItem.error) {
              result.errors.push(`应用 ${resultItem.app_id} 商店 ${resultItem.store_id}: ${resultItem.error}`);
            }
          }
        });

        // 批处理间暂停
        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      result.success = result.failed_count === 0;
      return result;
    } catch (error: any) {
      console.error('批量同步失败:', error);
      result.errors.push(`批量同步失败: ${error.message}`);
      return result;
    }
  }

  /**
   * 获取应用商店状态
   */
  async getStoreStatus(appId: number, storeId: number): Promise<AppStoreStatus | null> {
    return db('app_store_status')
      .where({ app_id: appId, store_id: storeId })
      .first();
  }

  /**
   * 获取应用在所有商店的状态
   */
  async getAllStoreStatus(appId: number): Promise<AppStoreStatus[]> {
    return db('app_store_status')
      .where({ app_id: appId })
      .orderBy('store_id', 'asc');
  }

  /**
   * 获取商店中所有应用的状态
   */
  async getAppsStatusByStore(storeId: number): Promise<AppStoreStatus[]> {
    return db('app_store_status')
      .where({ store_id: storeId })
      .orderBy('app_id', 'asc');
  }

  /**
   * 更新商店状态
   */
  async updateStoreStatus(
    appId: number,
    storeId: number,
    data: StoreStatusData
  ): Promise<AppStoreStatus> {
    const existing = await this.getStoreStatus(appId, storeId);
    
    if (existing) {
      // 更新现有记录
      const updateData: any = {
        ...data,
        data_source: 'manual',
        sync_status: 'success',
        last_sync_at: new Date(),
        updated_at: new Date()
      };

      await db('app_store_status')
        .where({ id: existing.id })
        .update(updateData);

      return { ...existing, ...updateData } as AppStoreStatus;
    } else {
      // 创建新记录
      const newStatus: AppStoreStatus = {
        app_id: appId,
        store_id: storeId,
        ...data,
        data_source: 'manual',
        sync_status: 'success',
        last_sync_at: new Date(),
        created_at: new Date(),
        updated_at: new Date()
      };

      const [id] = await db('app_store_status').insert(newStatus);
      return { ...newStatus, id } as AppStoreStatus;
    }
  }

  /**
   * 获取需要同步的应用
   */
  private async getAppsToSync(): Promise<Array<{ app_id: number; store_id: number }>> {
    // 获取所有活跃应用和商店
    return db.raw(`
      SELECT a.id as app_id, s.id as store_id
      FROM apps a
      CROSS JOIN stores s
      WHERE a.status = 'active'
        AND s.status = 'active'
        AND EXISTS (
          SELECT 1 FROM store_credentials sc
          WHERE sc.app_id = a.id
            AND sc.store_id = s.id
            AND sc.status = 'active'
        )
      ORDER BY a.id, s.id
    `);
  }

  /**
   * 更新同步状态
   */
  private async updateSyncStatus(
    appId: number,
    storeId: number,
    syncStatus: AppStoreStatus['sync_status'],
    errorMessage?: string
  ): Promise<void> {
    const existing = await this.getStoreStatus(appId, storeId);
    
    if (existing) {
      await db('app_store_status')
        .where({ id: existing.id })
        .update({
          sync_status: syncStatus,
          last_sync_at: new Date(),
          updated_at: new Date()
        });
    } else {
      await db('app_store_status').insert({
        app_id: appId,
        store_id: storeId,
        sync_status: syncStatus,
        last_sync_at: new Date(),
        data_source: 'api',
        created_at: new Date(),
        updated_at: new Date()
      });
    }

    // 记录同步日志
    if (errorMessage) {
      await db('release_logs').insert({
        release_id: 0, // TODO: 关联到具体的发布记录
        log_level: 'error',
        message: `同步状态失败: ${errorMessage}`,
        created_at: new Date()
      });
    }
  }

  /**
   * 从商店API获取状态
   * 注意：小米商店官方API不提供审核状态查询，只能获取基本包名信息
   */
  private async fetchStoreStatusFromAPI(
    appId: number,
    storeId: number
  ): Promise<StoreStatusData | null> {
    // 获取应用和商店信息
    const app = await db('apps').where({ id: appId }).first();
    const store = await db('stores').where({ id: storeId }).first();

    if (!app || !store) {
      return null;
    }

    // 根据商店类型调用不同的API
    if (store.code === 'xiaomi') {
      return await this.fetchXiaomiStatus(app, store);
    } else if (store.code === 'huawei') {
      return await this.fetchHuaweiStatus(app, store);
    } else if (store.code === 'oppo') {
      return await this.fetchOppoStatus(app, store);
    } else if (store.code === 'vivo') {
      return await this.fetchVivoStatus(app, store);
    }

    return null;
  }

  /**
   * 获取小米商店状态（只能查询包名是否存在）
   */
  private async fetchXiaomiStatus(
    app: any,
    store: any
  ): Promise<StoreStatusData | null> {
    try {
      // 小米商店只能查询包名是否存在，无法获取审核状态
      // 根据官方文档，没有审核状态查询接口
      const credential = await db('store_credentials')
        .where({ store_id: store.id, app_id: app.id, status: 'active' })
        .first();

      if (!credential) {
        console.warn(`No active credentials found for app ${app.id} on store ${store.code}`);
        return null;
      }

      // 这里暂时返回空状态，因为小米API不提供审核状态查询
      // 实际场景中，用户需要登录小米开发者平台手动查看状态
      return {
        current_version: app.current_version || 'unknown',
        store_status: 'unknown', // 无法获取真实状态
        review_status: 'unknown', // 无法获取审核状态
        store_url: `https://app.mi.com/details?id=${app.package_name}`,
        data_source: 'api_limited',
        last_sync_at: new Date()
      };
    } catch (error) {
      console.error(`Error fetching Xiaomi status: ${error.message}`);
      return null;
    }
  }

  /**
   * 获取华为商店状态（模拟，实际需要华为API）
   */
  private async fetchHuaweiStatus(
    app: any,
    store: any
  ): Promise<StoreStatusData | null> {
    // 华为商店可能需要不同的API实现
    return {
      current_version: app.current_version || 'unknown',
      store_status: 'unknown',
      review_status: 'unknown',
      store_url: `https://appgallery.huawei.com/app/${app.package_name}`,
      data_source: 'api_limited',
      last_sync_at: new Date()
    };
  }

  /**
   * 获取OPPO商店状态（模拟，实际需要OPPO API）
   */
  private async fetchOppoStatus(
    app: any,
    store: any
  ): Promise<StoreStatusData | null> {
    return {
      current_version: app.current_version || 'unknown',
      store_status: 'unknown',
      review_status: 'unknown',
      store_url: `https://store.oppomobile.com/app/${app.package_name}`,
      data_source: 'api_limited',
      last_sync_at: new Date()
    };
  }

  /**
   * 获取vivo商店状态（模拟，实际需要vivo API）
   */
  private async fetchVivoStatus(
    app: any,
    store: any
  ): Promise<StoreStatusData | null> {
    return {
      current_version: app.current_version || 'unknown',
      store_status: 'unknown',
      review_status: 'unknown',
      store_url: `https://appstore.vivo.com.cn/app/${app.package_name}`,
      data_source: 'api_limited',
      last_sync_at: new Date()
    };
  }

  /**
   * 保存商店状态数据
   */
  private async saveStoreStatus(
    appId: number,
    storeId: number,
    data: StoreStatusData
  ): Promise<void> {
    const existing = await this.getStoreStatus(appId, storeId);
    
    const statusData: Partial<AppStoreStatus> = {
      ...data,
      data_source: 'api',
      sync_status: 'success',
      last_sync_at: new Date(),
      updated_at: new Date()
    };

    if (data.last_review_date) {
      statusData.last_review_date = new Date(data.last_review_date);
    }
    
    if (data.last_updated_date) {
      statusData.last_updated_date = new Date(data.last_updated_date);
    }

    if (existing) {
      await db('app_store_status')
        .where({ id: existing.id })
        .update(statusData);
    } else {
      await db('app_store_status').insert({
        app_id: appId,
        store_id: storeId,
        ...statusData,
        created_at: new Date()
      });
    }
  }

  /**
   * 获取状态同步统计
   */
  async getSyncStats(): Promise<{
    total: number;
    synced: number;
    failed: number;
    pending: number;
    last_sync: Date | null;
  }> {
    const totalResult = await db('app_store_status')
      .count('* as count')
      .first();
    
    const syncedResult = await db('app_store_status')
      .where('sync_status', 'success')
      .count('* as count')
      .first();
    
    const failedResult = await db('app_store_status')
      .where('sync_status', 'failed')
      .count('* as count')
      .first();
    
    const pendingResult = await db('app_store_status')
      .where('sync_status', 'pending')
      .count('* as count')
      .first();
    
    const lastSyncResult = await db('app_store_status')
      .max('last_sync_at as last_sync')
      .first();

    return {
      total: totalResult ? Number(totalResult.count) : 0,
      synced: syncedResult ? Number(syncedResult.count) : 0,
      failed: failedResult ? Number(failedResult.count) : 0,
      pending: pendingResult ? Number(pendingResult.count) : 0,
      last_sync: lastSyncResult?.last_sync || null
    };
  }

  /**
   * 设置定时同步任务
   */
  setupAutoSync(): void {
    // 每小时自动同步一次
    setInterval(async () => {
      console.log('开始自动同步商店状态...');
      const result = await this.batchSyncAllStatus();
      console.log('自动同步完成:', result);
    }, this.syncInterval);
  }
}

export default new StoreStatusService();