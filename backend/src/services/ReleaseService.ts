import db from '../config/database';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import fs from 'fs';
import AppConfigModel from '../models/AppConfigModel';
import { XiaomiStoreService, UploadResult } from './XiaomiStoreService';

export interface ReleaseData {
  version_id: number;
  store_ids: number[];
  release_type?: 'standard' | 'phased' | 'scheduled';
  scheduled_time?: Date;
  release_notes?: string;
  metadata?: Record<string, any>;
}

export interface ReleaseTask {
  id: number;
  version_id: number;
  store_id: number;
  status: string;
  progress: number;
  store_name: string;
  version_name: string;
  app_name: string;
  created_at: Date;
}

export interface ReleaseProgress {
  total: number;
  completed: number;
  failed: number;
  pending: number;
  tasks: ReleaseTask[];
}

export interface StoreUploadConfig {
  api_endpoint: string;
  api_key: string;
  api_secret: string;
  app_key?: string;
  app_secret?: string;
  access_token?: string;
  refresh_token?: string;
  token_expires_at?: Date;
  upload_requirements: Record<string, any>;
  max_file_size_mb: number;
  supported_formats: string[];
}

export class ReleaseService {
  private readonly uploadDir: string;

  constructor() {
    this.uploadDir = process.env.UPLOAD_DIR || './uploads/apks';
    this.ensureUploadDir();
  }

  /**
   * 创建发布任务
   */
  async createRelease(data: ReleaseData, userId: number): Promise<{
    release_id: number;
    tasks: Array<{
      store_id: number;
      store_name: string;
      status: string;
    }>;
  }> {
    const transaction = await db.transaction();

    try {
      // 验证版本信息
      const version = await transaction('versions')
        .where({ id: data.version_id })
        .first();
      
      if (!version) {
        throw new Error('版本不存在');
      }

      // 验证应用信息
      const app = await transaction('apps')
        .where({ id: version.app_id })
        .first();
      
      if (!app) {
        throw new Error('应用不存在');
      }

      // 验证商店信息
      const stores = await transaction('stores')
        .whereIn('id', data.store_ids)
        .andWhere('status', 'active');
      
      if (stores.length !== data.store_ids.length) {
        throw new Error('部分商店不存在或不可用');
      }

      // 验证商店凭证
      const storeCredentials = await transaction('store_credentials')
        .whereIn('store_id', data.store_ids)
        .where({ app_id: app.id, developer_id: app.developer_id, status: 'active' });
      
      const missingStores = data.store_ids.filter(
        storeId => !storeCredentials.some(cred => cred.store_id === storeId)
      );
      
      if (missingStores.length > 0) {
        const storeNames = stores
          .filter(store => missingStores.includes(store.id))
          .map(store => store.name)
          .join(', ');
        throw new Error(`缺少以下商店的凭证: ${storeNames}`);
      }

      // 创建发布记录
      const tasks: Array<{
        store_id: number;
        store_name: string;
        status: string;
      }> = [];

      for (const store of stores) {
        const releaseId = await this.createReleaseRecord(
          transaction,
          data.version_id,
          store.id,
          data.release_type || 'standard',
          data.scheduled_time,
          userId
        );

        tasks.push({
          store_id: store.id,
          store_name: store.name,
          status: 'pending'
        });

        // 记录审计日志
        await this.logAudit(transaction, releaseId, userId, 'create', {
          release_data: data,
          store: store
        });
      }

      await transaction.commit();

      return {
        release_id: tasks[0]?.store_id || 0,
        tasks
      };
    } catch (error: any) {
      await transaction.rollback();
      throw error;
    }
  }

  /**
   * 开始发布流程
   */
  async startRelease(releaseIds: number[]): Promise<{
    success: boolean;
    started: number;
    failed: number;
    errors: string[];
  }> {
    const result = {
      success: false,
      started: 0,
      failed: 0,
      errors: [] as string[]
    };

    try {
      for (const releaseId of releaseIds) {
        try {
          await this.processRelease(releaseId);
          result.started++;
        } catch (error: any) {
          result.failed++;
          result.errors.push(`发布任务 ${releaseId} 失败: ${error.message}`);
        }
      }

      result.success = result.failed === 0;
      return result;
    } catch (error: any) {
      result.errors.push(`发布流程失败: ${error.message}`);
      return result;
    }
  }

  /**
   * 获取发布进度
   */
  async getReleaseProgress(releaseIds: number[]): Promise<ReleaseProgress> {
    const releases = await db('releases as r')
      .select(
        'r.id',
        'r.version_id',
        'r.store_id',
        'r.status',
        'r.progress',
        's.name as store_name',
        'v.version_name',
        'a.name as app_name',
        'r.created_at'
      )
      .leftJoin('stores as s', 'r.store_id', 's.id')
      .leftJoin('versions as v', 'r.version_id', 'v.id')
      .leftJoin('apps as a', 'v.app_id', 'a.id')
      .whereIn('r.id', releaseIds)
      .orderBy('r.created_at', 'desc');

    const total = releases.length;
    const completed = releases.filter(r => 
      ['success', 'cancelled', 'rejected'].includes(r.status)
    ).length;
    const failed = releases.filter(r => r.status === 'failed').length;
    const pending = releases.filter(r => r.status === 'pending').length;

    return {
      total,
      completed,
      failed,
      pending,
      tasks: releases
    };
  }

  /**
   * 重试失败的发布
   */
  async retryFailedRelease(releaseId: number): Promise<boolean> {
    const transaction = await db.transaction();

    try {
      const release = await transaction('releases')
        .where({ id: releaseId })
        .first();

      if (!release) {
        throw new Error('发布记录不存在');
      }

      if (release.status !== 'failed') {
        throw new Error('只能重试失败的发布任务');
      }

      if (release.retry_count >= release.max_retries) {
        throw new Error('已达到最大重试次数');
      }

      // 更新重试信息
      await transaction('releases')
        .where({ id: releaseId })
        .update({
          status: 'pending',
          progress: 0,
          error_message: null,
          retry_count: db.raw('retry_count + 1'),
          next_retry_at: null,
          updated_at: new Date()
        });

      await transaction.commit();
      return true;
    } catch (error: any) {
      await transaction.rollback();
      throw error;
    }
  }

  /**
   * 取消发布任务
   */
  async cancelRelease(releaseId: number, userId: number, reason?: string): Promise<boolean> {
    const transaction = await db.transaction();

    try {
      const release = await transaction('releases')
        .where({ id: releaseId })
        .first();

      if (!release) {
        throw new Error('发布记录不存在');
      }

      if (!['pending', 'processing'].includes(release.status)) {
        throw new Error('只能取消待处理或处理中的发布任务');
      }

      // 更新状态
      await transaction('releases')
        .where({ id: releaseId })
        .update({
          status: 'cancelled',
          error_message: reason || '用户取消',
          updated_at: new Date()
        });

      // 记录审计日志
      await this.logAudit(transaction, releaseId, userId, 'cancel', {
        reason,
        previous_status: release.status
      });

      await transaction.commit();
      return true;
    } catch (error: any) {
      await transaction.rollback();
      throw error;
    }
  }

  /**
   * 获取商店上传配置
   */
  async getStoreUploadConfig(
    appId: number,
    storeId: number
  ): Promise<StoreUploadConfig> {
    const [store, credentials, storeInfo] = await Promise.all([
      db('stores').where({ id: storeId }).first(),
      db('store_credentials')
        .where({ app_id: appId, store_id: storeId, status: 'active' })
        .first(),
      db('store_specific_configs')
        .where({ app_id: appId, store_id: storeId })
        .andWhere('config_group', 'like', '%_upload')
    ]);

    if (!store || !credentials) {
      throw new Error('商店配置信息不完整');
    }

    // 获取应用配置
    const appConfig = await AppConfigModel.getUploadConfigs(appId, storeId);

    return {
      api_endpoint: store.api_endpoint || '',
      api_key: credentials.api_key || '',
      api_secret: credentials.api_secret || '',
      app_key: credentials.app_key,
      app_secret: credentials.app_secret,
      access_token: credentials.access_token || undefined,
      refresh_token: credentials.refresh_token || undefined,
      token_expires_at: credentials.token_expires_at || undefined,
      upload_requirements: this.parseUploadRequirements(store.upload_requirements),
      max_file_size_mb: store.max_file_size_mb || 200,
      supported_formats: ['apk', 'aab'], // 默认支持格式
      ...appConfig
    };
  }

  /**
   * 处理单个发布任务
   */
  private async processRelease(releaseId: number): Promise<void> {
    const transaction = await db.transaction();

    try {
      // 获取发布信息
      const release = await transaction('releases as r')
        .select(
          'r.*',
          'v.*',
          'a.id as app_id',
          'a.name as app_name',
          'a.package_name',
          's.code as store_code',
          's.name as store_name'
        )
        .leftJoin('versions as v', 'r.version_id', 'v.id')
        .leftJoin('apps as a', 'v.app_id', 'a.id')
        .leftJoin('stores as s', 'r.store_id', 's.id')
        .where('r.id', releaseId)
        .first();

      if (!release) {
        throw new Error('发布记录不存在');
      }

      // 检查是否已过期
      if (release.scheduled_time && new Date(release.scheduled_time) > new Date()) {
        throw new Error('发布时间未到');
      }

      // 更新状态为处理中
      await transaction('releases')
        .where({ id: releaseId })
        .update({
          status: 'processing',
          progress: 10,
          updated_at: new Date()
        });

      await transaction.commit();

      // 执行发布流程
      await this.executeReleaseFlow(release);

    } catch (error: any) {
      await transaction.rollback();
      
      // 更新失败状态
      await db('releases')
        .where({ id: releaseId })
        .update({
          status: 'failed',
          error_message: error.message,
          updated_at: new Date()
        });
      
      throw error;
    }
  }

  /**
   * 执行发布流程
   */
  private async executeReleaseFlow(release: any): Promise<void> {
    try {
      // 步骤1: 准备上传文件
      await this.updateProgress(release.id, 20, '准备上传文件...');
      const filePath = await this.prepareUploadFile(release);

      // 步骤2: 获取商店配置
      await this.updateProgress(release.id, 30, '获取商店配置...');
      const uploadConfig = await this.getStoreUploadConfig(release.app_id, release.store_id);

      // 步骤3: 上传文件到商店
      await this.updateProgress(release.id, 40, '上传文件到商店...');
      const uploadResult = await this.uploadToStore(filePath, uploadConfig, release);

      // 步骤4: 提交审核
      await this.updateProgress(release.id, 60, '提交商店审核...');
      const reviewId = await this.submitForReview(uploadResult, uploadConfig, release);

      // 步骤5: 等待审核结果
      await this.updateProgress(release.id, 80, '等待审核结果...');
      await this.waitForReview(reviewId, uploadConfig, release);

      // 步骤6: 完成发布
      await this.updateProgress(release.id, 100, '发布完成');
      await this.completeRelease(release.id, reviewId);

    } catch (error: any) {
      await this.logReleaseError(release.id, error.message);
      throw error;
    }
  }

  /**
   * 准备上传文件
   */
  private async prepareUploadFile(release: any): Promise<string> {
    const version = await db('versions').where({ id: release.version_id }).first();
    
    if (!version?.download_url) {
      throw new Error('版本文件不存在');
    }

    const filePath = path.join(this.uploadDir, path.basename(version.download_url));
    
    if (!fs.existsSync(filePath)) {
      throw new Error('文件不存在: ' + filePath);
    }

    // 验证文件大小和格式
    const stats = fs.statSync(filePath);
    const maxSize = 200 * 1024 * 1024; // 200MB
    
    if (stats.size > maxSize) {
      throw new Error('文件大小超过限制');
    }

    return filePath;
  }

  /**
   * 上传文件到商店
   */
  private async uploadToStore(
    filePath: string,
    config: StoreUploadConfig,
    release: any
  ): Promise<any> {
    // 获取商店信息
    const store = await db('stores').where({ id: release.store_id }).first();
    if (!store) {
      throw new Error('商店信息不存在');
    }

    // 获取应用和版本信息
    const app = await db('apps').where({ id: release.app_id }).first();
    const version = await db('versions').where({ id: release.version_id }).first();
    
    if (!app || !version) {
      throw new Error('应用或版本信息不存在');
    }

    // 根据商店类型调用不同的API
    if (store.code === 'xiaomi') {
      return await this.uploadToXiaomiStore(filePath, release, app, version);
    } else {
      // 其他商店暂时使用模拟方式
      return await this.uploadToOtherStore(filePath, config, release);
    }
  }

  /**
   * 上传到小米商店
   */
  private async uploadToXiaomiStore(
    filePath: string,
    release: any,
    app: any,
    version: any
  ): Promise<any> {
    try {
      const xiaomiService = new XiaomiStoreService();
      
      const uploadResult = await xiaomiService.uploadAPK(
        release.app_id,
        release.store_id,
        filePath,
        version
      );

      if (!uploadResult.success) {
        throw new Error(uploadResult.error || '小米商店上传失败');
      }

      // 记录上传结果
      await this.logReleaseEvent(
        release.id,
        'info',
        `已上传到小米商店，上传ID: ${uploadResult.uploadId}`
      );

      return {
        upload_id: uploadResult.uploadId,
        store_release_id: uploadResult.storeReleaseId,
        store_review_id: uploadResult.storeReviewId,
        file_size: fs.statSync(filePath).size,
        upload_time: new Date(),
        message: uploadResult.message || '上传成功'
      };
    } catch (error: any) {
      await this.logReleaseEvent(
        release.id,
        'error',
        `小米商店上传失败: ${error.message}`
      );
      throw error;
    }
  }

  /**
   * 上传到其他商店（模拟）
   */
  private async uploadToOtherStore(
    filePath: string,
    config: StoreUploadConfig,
    release: any
  ): Promise<any> {
    // 模拟上传过程
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    await this.logReleaseEvent(
      release.id,
      'info',
      `模拟上传到商店，文件大小: ${fs.statSync(filePath).size} bytes`
    );

    return {
      upload_id: uuidv4(),
      file_size: fs.statSync(filePath).size,
      upload_time: new Date()
    };
  }

  /**
   * 提交审核（模拟）
   */
  private async submitForReview(
    uploadResult: any,
    config: StoreUploadConfig,
    release: any
  ): Promise<string> {
    // 模拟提交审核过程
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // 这里应该调用实际的商店API提交审核
    // 例如: return await this.callStoreAPI('submitReview', config, { upload_id: uploadResult.upload_id, ...release })
    
    const reviewId = `REVIEW_${Date.now()}_${release.id}`;
    
    // 更新发布记录
    await db('releases')
      .where({ id: release.id })
      .update({
        store_release_id: uploadResult.upload_id,
        store_review_id: reviewId,
        status: 'reviewing',
        updated_at: new Date()
      });

    return reviewId;
  }

  /**
   * 等待审核结果（模拟）
   */
  private async waitForReview(
    reviewId: string,
    config: StoreUploadConfig,
    release: any
  ): Promise<void> {
    // 模拟等待审核过程
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    // 这里应该轮询商店API获取审核状态
    // 实际实现中可能需要定时任务或Webhook
    
    // 模拟审核通过
    await db('releases')
      .where({ id: release.id })
      .update({
        status: 'approved',
        updated_at: new Date()
      });
  }

  /**
   * 完成发布
   */
  private async completeRelease(releaseId: number, reviewId: string): Promise<void> {
    await db('releases')
      .where({ id: releaseId })
      .update({
        status: 'success',
        actual_time: new Date(),
        result_url: `https://store.example.com/app/${reviewId}`,
        updated_at: new Date()
      });

    // 更新版本状态
    const release = await db('releases').where({ id: releaseId }).first();
    if (release) {
      await db('versions')
        .where({ id: release.version_id })
        .update({
          status: 'published',
          updated_at: new Date()
        });
    }
  }

  /**
   * 创建发布记录
   */
  private async createReleaseRecord(
    transaction: any,
    versionId: number,
    storeId: number,
    releaseType: string,
    scheduledTime?: Date,
    userId?: number
  ): Promise<number> {
    const [id] = await transaction('releases').insert({
      version_id: versionId,
      store_id: storeId,
      release_type: releaseType,
      scheduled_time: scheduledTime,
      status: scheduledTime && new Date(scheduledTime) > new Date() ? 'scheduled' : 'pending',
      progress: 0,
      created_at: new Date(),
      updated_at: new Date()
    });

    return id;
  }

  /**
   * 记录审计日志
   */
  private async logAudit(
    transaction: any,
    releaseId: number,
    userId: number,
    action: string,
    data: any
  ): Promise<void> {
    await transaction('release_audit_logs').insert({
      release_id: releaseId,
      user_id: userId,
      action,
      old_value: JSON.stringify({}),
      new_value: JSON.stringify(data),
      description: `用户 ${userId} ${action}了发布任务`,
      created_at: new Date()
    });
  }

  /**
   * 更新进度
   */
  private async updateProgress(
    releaseId: number,
    progress: number,
    message: string
  ): Promise<void> {
    await db('releases')
      .where({ id: releaseId })
      .update({
        progress,
        updated_at: new Date()
      });

    await db('release_logs').insert({
      release_id: releaseId,
      log_level: 'info',
      message,
      created_at: new Date()
    });
  }

  /**
   * 记录发布错误
   */
  private async logReleaseError(releaseId: number, error: string): Promise<void> {
    await db('release_logs').insert({
      release_id: releaseId,
      log_level: 'error',
      message: error,
      created_at: new Date()
    });
  }

  /**
   * 解析上传要求
   */
  private parseUploadRequirements(requirements: string): Record<string, any> {
    try {
      return requirements ? JSON.parse(requirements) : {};
    } catch {
      return {};
    }
  }

  /**
   * 确保上传目录存在
   */
  private ensureUploadDir(): void {
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  /**
   * 记录发布事件
   */
  private async logReleaseEvent(
    releaseId: number,
    level: 'info' | 'warning' | 'error',
    message: string
  ): Promise<void> {
    try {
      await db('release_logs').insert({
        release_id: releaseId,
        log_level: level,
        message: message,
        created_at: new Date()
      });
    } catch (error) {
      console.error('记录发布事件失败:', error);
    }
  }
}

export default new ReleaseService();