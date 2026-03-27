import { BaseModel } from './BaseModel';

/**
 * 增强的应用配置模型
 * 支持生产级多应用市场发包管理
 */
export interface IAppConfigEnhanced {
  id?: number;
  app_id: number;
  config_type: 'base' | 'screenshots' | 'age_rating' | 'privacy' | 'store_specific' | 'test_account' | 'upload';
  config_key: string;
  config_value?: string;
  config_json?: any;
  locale: string;
  sort_order: number;
  description?: string;
  created_at?: Date;
  updated_at?: Date;
}

/**
 * 应用测试账号配置接口
 */
export interface IAppTestAccount {
  id?: number;
  app_id: number;
  store_id: number;
  locale: string;
  login_type: 1 | 2; // 1=账号密码，2=短信验证码
  account?: string;
  password?: string;
  phone_number?: string;
  verification_code?: string;
  extra_info?: any;
  is_active: boolean;
  expires_at?: Date;
  created_at?: Date;
  updated_at?: Date;
}

/**
 * 商店特定配置接口
 */
export interface IStoreSpecificConfig {
  id?: number;
  app_id: number;
  store_id: number;
  
  // 小米商店专属字段
  xiaomi_user_name?: string;
  xiaomi_synchro_type?: 0 | 1 | 2; // 0=新增，1=更新包，2=内容更新
  xiaomi_suitable_type?: 0 | 1 | 2; // 0=手机，1=平板，2=手机+平板
  xiaomi_online_time?: number;
  xiaomi_public_key?: string;
  xiaomi_private_key?: string;
  
  // OPPO商店专属字段
  oppo_client_id?: string;
  oppo_client_secret?: string;
  oppo_access_token?: string;
  oppo_token_expiry?: Date;
  oppo_app_id?: string;
  
  // 华为商店专属字段
  huawei_client_id?: string;
  huawei_client_secret?: string;
  huawei_app_id?: string;
  huawei_package_name?: string;
  
  // vivo商店专属字段
  vivo_app_key?: string;
  vivo_app_secret?: string;
  vivo_app_id?: string;
  
  // 通用配置
  sync_frequency: 'hourly' | 'daily' | 'weekly';
  auto_retry: boolean;
  max_retry_count: number;
  upload_requirements?: any;
  review_requirements?: any;
  
  created_at?: Date;
  updated_at?: Date;
}

/**
 * 应用商店状态接口
 */
export interface IAppStoreStatus {
  id?: number;
  app_id: number;
  store_id: number;
  status: 'pending' | 'submitted' | 'reviewing' | 'approved' | 'rejected' | 'published' | 'suspended';
  review_notes?: string;
  current_version?: string;
  download_count: number;
  rating?: number;
  rating_count: number;
  approval_time?: string;
  last_synced_at?: Date;
  sync_notes?: string;
  created_at?: Date;
  updated_at?: Date;
}

/**
 * 应用元数据接口（多语言支持）
 */
export interface IAppMetadata {
  id?: number;
  app_id: number;
  locale: string;
  app_name?: string;
  description?: string;
  update_description?: string;
  privacy_policy_url?: string;
  terms_of_service_url?: string;
  screenshot_paths?: string[];
  feature_descriptions?: string[];
  keywords_localized?: string[];
  created_at?: Date;
  updated_at?: Date;
}

/**
 * 发布排期接口
 */
export interface IReleaseSchedule {
  id?: number;
  app_id: number;
  version_id: number;
  store_ids: number[];
  release_type: 'immediate' | 'scheduled';
  scheduled_time?: Date;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  notes?: string;
  created_at?: Date;
  updated_at?: Date;
}

/**
 * 文件上传记录接口
 */
export interface IUploadRecord {
  id?: number;
  app_id: number;
  file_type: 'apk' | 'icon' | 'screenshot' | 'other';
  file_name: string;
  file_path: string;
  file_md5?: string;
  file_size?: number;
  upload_status: 'pending' | 'uploading' | 'completed' | 'failed';
  upload_notes?: string;
  upload_attempts: number;
  uploaded_at?: Date;
  created_at?: Date;
  updated_at?: Date;
}

export class AppConfigEnhancedModel extends BaseModel {
  protected tableName = 'app_configs';

  /**
   * 获取应用的所有配置
   */
  async getAppConfigs(appId: number): Promise<IAppConfigEnhanced[]> {
    return this.query()
      .where('app_id', appId)
      .orderBy(['config_type', 'sort_order', 'locale']);
  }

  /**
   * 获取特定类型的配置
   */
  async getConfigByType(appId: number, configType: string, locale?: string): Promise<IAppConfigEnhanced[]> {
    const query = this.query()
      .where('app_id', appId)
      .where('config_type', configType);
    
    if (locale) {
      query.where('locale', locale);
    }
    
    return query.orderBy(['sort_order', 'locale']);
  }

  /**
   * 更新应用配置
   */
  async updateAppConfig(config: IAppConfigEnhanced): Promise<IAppConfigEnhanced> {
    const { id, ...data } = config;
    return this.update(id!, data);
  }

  /**
   * 批量更新配置
   */
  async batchUpdateConfigs(configs: IAppConfigEnhanced[]): Promise<IAppConfigEnhanced[]> {
    const results: IAppConfigEnhanced[] = [];
    
    for (const config of configs) {
      if (config.id) {
        const updated = await this.update(config.id, config);
        results.push(updated);
      } else {
        const created = await this.create(config);
        results.push(created);
      }
    }
    
    return results;
  }
}

export class AppTestAccountModel extends BaseModel {
  protected tableName = 'app_test_accounts';

  /**
   * 获取应用的测试账号配置
   */
  async getTestAccounts(appId: number, storeId?: number): Promise<IAppTestAccount[]> {
    const query = this.query().where('app_id', appId);
    
    if (storeId) {
      query.where('store_id', storeId);
    }
    
    return query.orderBy(['store_id', 'locale']);
  }

  /**
   * 获取特定商店和语言的测试账号
   */
  async getTestAccountByStoreAndLocale(appId: number, storeId: number, locale: string): Promise<IAppTestAccount | null> {
    return this.query()
      .where('app_id', appId)
      .where('store_id', storeId)
      .where('locale', locale)
      .where('is_active', true)
      .first();
  }

  /**
   * 更新测试账号配置
   */
  async updateTestAccount(account: IAppTestAccount): Promise<IAppTestAccount> {
    const { id, ...data } = account;
    return this.update(id!, data);
  }
}

export class StoreSpecificConfigModel extends BaseModel {
  protected tableName = 'store_specific_configs';

  /**
   * 获取应用的商店特定配置
   */
  async getStoreConfigs(appId: number, storeId?: number): Promise<IStoreSpecificConfig[]> {
    const query = this.query().where('app_id', appId);
    
    if (storeId) {
      query.where('store_id', storeId);
    }
    
    return query.orderBy('store_id');
  }

  /**
   * 获取特定商店的配置
   */
  async getConfigByStore(appId: number, storeId: number): Promise<IStoreSpecificConfig | null> {
    return this.query()
      .where('app_id', appId)
      .where('store_id', storeId)
      .first();
  }

  /**
   * 更新商店特定配置
   */
  async updateStoreConfig(config: IStoreSpecificConfig): Promise<IStoreSpecificConfig> {
    const { id, ...data } = config;
    return this.update(id!, data);
  }

  /**
   * 获取商店的API凭证
   */
  async getStoreCredentials(appId: number, storeId: number): Promise<{
    client_id?: string;
    client_secret?: string;
    access_token?: string;
    token_expiry?: Date;
  }> {
    const config = await this.getConfigByStore(appId, storeId);
    
    if (!config) {
      return {};
    }
    
    // 根据商店类型返回对应的凭证
    switch (config.store_id) {
      case 2: // 小米
        return {
          client_id: config.xiaomi_user_name,
          client_secret: config.xiaomi_private_key
        };
      case 3: // OPPO
        return {
          client_id: config.oppo_client_id,
          client_secret: config.oppo_client_secret,
          access_token: config.oppo_access_token,
          token_expiry: config.oppo_token_expiry
        };
      case 1: // 华为
        return {
          client_id: config.huawei_client_id,
          client_secret: config.huawei_client_secret
        };
      case 4: // vivo
        return {
          client_id: config.vivo_app_key,
          client_secret: config.vivo_app_secret
        };
      default:
        return {};
    }
  }
}

export class AppStoreStatusModel extends BaseModel {
  protected tableName = 'app_store_status';

  /**
   * 获取应用在各商店的状态
   */
  async getAppStatuses(appId: number): Promise<IAppStoreStatus[]> {
    return this.query()
      .where('app_id', appId)
      .orderBy('store_id');
  }

  /**
   * 获取特定商店的状态
   */
  async getStatusByStore(appId: number, storeId: number): Promise<IAppStoreStatus | null> {
    return this.query()
      .where('app_id', appId)
      .where('store_id', storeId)
      .first();
  }

  /**
   * 更新商店状态
   */
  async updateStoreStatus(status: IAppStoreStatus): Promise<IAppStoreStatus> {
    const { id, ...data } = status;
    return this.update(id!, data);
  }

  /**
   * 批量更新状态
   */
  async batchUpdateStatuses(statuses: IAppStoreStatus[]): Promise<IAppStoreStatus[]> {
    const results: IAppStoreStatus[] = [];
    
    for (const status of statuses) {
      const existing = await this.getStatusByStore(status.app_id, status.store_id);
      
      if (existing && existing.id) {
        const updated = await this.update(existing.id, {
          ...status,
          last_synced_at: new Date()
        });
        results.push(updated);
      } else {
        const created = await this.create({
          ...status,
          last_synced_at: new Date()
        });
        results.push(created);
      }
    }
    
    return results;
  }
}

export class AppMetadataModel extends BaseModel {
  protected tableName = 'app_metadata';

  /**
   * 获取应用的多语言元数据
   */
  async getAppMetadata(appId: number, locale?: string): Promise<IAppMetadata[]> {
    const query = this.query().where('app_id', appId);
    
    if (locale) {
      query.where('locale', locale);
    }
    
    return query.orderBy('locale');
  }

  /**
   * 获取特定语言的元数据
   */
  async getMetadataByLocale(appId: number, locale: string): Promise<IAppMetadata | null> {
    return this.query()
      .where('app_id', appId)
      .where('locale', locale)
      .first();
  }

  /**
   * 更新多语言元数据
   */
  async updateMetadata(metadata: IAppMetadata): Promise<IAppMetadata> {
    const { id, ...data } = metadata;
    return this.update(id!, data);
  }
}

export class ReleaseScheduleModel extends BaseModel {
  protected tableName = 'release_schedules';

  /**
   * 获取应用的发布排期
   */
  async getReleaseSchedules(appId: number, status?: string): Promise<IReleaseSchedule[]> {
    const query = this.query().where('app_id', appId);
    
    if (status) {
      query.where('status', status);
    }
    
    return query.orderBy('scheduled_time', 'asc');
  }

  /**
   * 获取待处理的定时发布任务
   */
  async getPendingSchedules(): Promise<IReleaseSchedule[]> {
    return this.query()
      .where('status', 'pending')
      .where('release_type', 'scheduled')
      .where('scheduled_time', '<=', new Date())
      .orderBy('scheduled_time', 'asc');
  }

  /**
   * 更新发布排期状态
   */
  async updateScheduleStatus(id: number, status: string, notes?: string): Promise<IReleaseSchedule> {
    return this.update(id, {
      status,
      notes,
      updated_at: new Date()
    });
  }
}

export class UploadRecordModel extends BaseModel {
  protected tableName = 'upload_records';

  /**
   * 获取应用的文件上传记录
   */
  async getUploadRecords(appId: number, fileType?: string): Promise<IUploadRecord[]> {
    const query = this.query().where('app_id', appId);
    
    if (fileType) {
      query.where('file_type', fileType);
    }
    
    return query.orderBy('created_at', 'desc');
  }

  /**
   * 获取待上传的文件
   */
  async getPendingUploads(appId: number): Promise<IUploadRecord[]> {
    return this.query()
      .where('app_id', appId)
      .where('upload_status', 'pending')
      .orderBy('created_at', 'asc');
  }

  /**
   * 更新上传状态
   */
  async updateUploadStatus(id: number, status: string, notes?: string, fileMd5?: string): Promise<IUploadRecord> {
    const updateData: any = {
      upload_status: status,
      updated_at: new Date()
    };
    
    if (notes) {
      updateData.upload_notes = notes;
    }
    
    if (fileMd5) {
      updateData.file_md5 = fileMd5;
    }
    
    if (status === 'completed') {
      updateData.uploaded_at = new Date();
    } else if (status === 'failed') {
      updateData.upload_attempts = this.knex.raw('upload_attempts + 1');
    }
    
    return this.update(id, updateData);
  }
}