import { BaseModel } from './BaseModel';
import db from '../config/database';

export interface AppConfig {
  id?: number;
  app_id: number;
  config_type: string;
  config_key: string;
  config_value?: string;
  description?: string;
  is_encrypted: boolean;
  status: 'active' | 'inactive' | 'deleted';
  created_at?: Date;
  updated_at?: Date;
}

export interface StoreSpecificConfig {
  id?: number;
  store_id: number;
  app_id: number;
  config_group: string;
  config_name: string;
  config_value?: string;
  data_type: 'string' | 'number' | 'boolean' | 'json' | 'array';
  is_required: boolean;
  default_value?: string;
  validation_rules?: string;
  description?: string;
  created_at?: Date;
  updated_at?: Date;
}

export class AppConfigModel extends BaseModel<AppConfig> {
  constructor() {
    super('app_configs');
  }

  /**
   * 获取应用的所有配置
   */
  async findByAppId(appId: number): Promise<AppConfig[]> {
    return db(this.tableName)
      .where({ app_id: appId, status: 'active' })
      .orderBy('config_type', 'asc')
      .orderBy('config_key', 'asc');
  }

  /**
   * 按类型获取应用配置
   */
  async findByAppAndType(appId: number, configType: string): Promise<AppConfig[]> {
    return db(this.tableName)
      .where({ app_id: appId, config_type: configType, status: 'active' })
      .orderBy('config_key', 'asc');
  }

  /**
   * 获取特定配置项
   */
  async findByKey(appId: number, configKey: string): Promise<AppConfig | null> {
    return db(this.tableName)
      .where({ app_id: appId, config_key: configKey, status: 'active' })
      .first();
  }

  /**
   * 批量设置应用配置
   */
  async setConfigs(appId: number, configs: Array<{
    config_type: string;
    config_key: string;
    config_value: string;
    description?: string;
    is_encrypted?: boolean;
  }>): Promise<void> {
    const transaction = await db.transaction();
    
    try {
      // 删除现有的配置
      await transaction(this.tableName)
        .where({ app_id: appId })
        .delete();

      // 插入新的配置
      const configsToInsert = configs.map(config => ({
        app_id: appId,
        config_type: config.config_type,
        config_key: config.config_key,
        config_value: config.config_value,
        description: config.description,
        is_encrypted: config.is_encrypted || false,
        status: 'active'
      }));

      if (configsToInsert.length > 0) {
        await transaction(this.tableName).insert(configsToInsert);
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  /**
   * 获取应用配置映射
   */
  async getConfigMap(appId: number): Promise<Record<string, string>> {
    const configs = await this.findByAppId(appId);
    const configMap: Record<string, string> = {};
    
    configs.forEach(config => {
      configMap[config.config_key] = config.config_value || '';
    });

    return configMap;
  }

  /**
   * 获取加密配置项的值（需要解密）
   */
  async getEncryptedConfig(appId: number, configKey: string): Promise<string | null> {
    const config = await this.findByKey(appId, configKey);
    if (!config || !config.is_encrypted) {
      return null;
    }

    // TODO: 实现解密逻辑
    // 暂时返回原始值
    return config.config_value || null;
  }

  /**
   * 导入商店特定配置模板
   */
  async importStoreConfigTemplate(storeCode: string): Promise<StoreSpecificConfig[]> {
    const templates: Record<string, StoreSpecificConfig[]> = {
      huawei: [
        {
          config_group: 'huawei_upload',
          config_name: 'app_id',
          data_type: 'string',
          is_required: true,
          description: '华为应用ID'
        },
        {
          config_group: 'huawei_upload',
          config_name: 'app_secret',
          data_type: 'string',
          is_required: true,
          description: '华为应用密钥'
        },
        {
          config_group: 'huawei_upload',
          config_name: 'package_type',
          data_type: 'string',
          is_required: false,
          default_value: 'full_package',
          description: '应用包类型'
        },
        {
          config_group: 'huawei_upload',
          config_name: 'sensitive_permission_desc',
          data_type: 'string',
          is_required: true,
          description: '敏感权限说明'
        },
        {
          config_group: 'huawei_metadata',
          config_name: 'privacy_url',
          data_type: 'string',
          is_required: true,
          description: '隐私政策URL'
        },
        {
          config_group: 'huawei_metadata',
          config_name: 'service_url',
          data_type: 'string',
          is_required: true,
          description: '服务条款URL'
        },
        {
          config_group: 'huawei_metadata',
          config_name: 'developer_statement',
          data_type: 'string',
          is_required: true,
          description: '开发者声明'
        }
      ],
      xiaomi: [
        {
          config_group: 'xiaomi_upload',
          config_name: 'developer_id',
          data_type: 'string',
          is_required: true,
          description: '小米开发者ID'
        },
        {
          config_group: 'xiaomi_upload',
          config_name: 'developer_key',
          data_type: 'string',
          is_required: true,
          description: '小米开发者密钥'
        },
        {
          config_group: 'xiaomi_upload',
          config_name: 'app_secret',
          data_type: 'string',
          is_required: true,
          description: '小米应用密钥'
        },
        {
          config_group: 'xiaomi_metadata',
          config_name: 'privacy_policy_url',
          data_type: 'string',
          is_required: true,
          description: '隐私政策URL'
        },
        {
          config_group: 'xiaomi_metadata',
          config_name: 'user_agreement_url',
          data_type: 'string',
          is_required: true,
          description: '用户协议URL'
        },
        {
          config_group: 'xiaomi_metadata',
          config_name: 'sensitive_permission_explain',
          data_type: 'string',
          is_required: true,
          description: '敏感权限说明'
        }
      ],
      oppo: [
        {
          config_group: 'oppo_upload',
          config_name: 'access_key',
          data_type: 'string',
          is_required: true,
          description: 'OPPO访问密钥'
        },
        {
          config_group: 'oppo_upload',
          config_name: 'secret_key',
          data_type: 'string',
          is_required: true,
          description: 'OPPO密钥'
        },
        {
          config_group: 'oppo_upload',
          config_name: 'app_key',
          data_type: 'string',
          is_required: true,
          description: 'OPPO应用密钥'
        },
        {
          config_group: 'oppo_metadata',
          config_name: 'privacy_agreement_url',
          data_type: 'string',
          is_required: true,
          description: '隐私协议URL'
        },
        {
          config_group: 'oppo_metadata',
          config_name: 'user_agreement_url',
          data_type: 'string',
          is_required: true,
          description: '用户协议URL'
        },
        {
          config_group: 'oppo_metadata',
          config_name: 'sdk_usage_description',
          data_type: 'string',
          is_required: true,
          description: 'SDK使用说明'
        }
      ],
      vivo: [
        {
          config_group: 'vivo_upload',
          config_name: 'app_key',
          data_type: 'string',
          is_required: true,
          description: 'vivo应用密钥'
        },
        {
          config_group: 'vivo_upload',
          config_name: 'app_secret',
          data_type: 'string',
          is_required: true,
          description: 'vivo应用密钥'
        },
        {
          config_group: 'vivo_metadata',
          config_name: 'privacy_policy_url',
          data_type: 'string',
          is_required: true,
          description: '隐私政策URL'
        },
        {
          config_group: 'vivo_metadata',
          config_name: 'service_agreement_url',
          data_type: 'string',
          is_required: true,
          description: '服务协议URL'
        },
        {
          config_group: 'vivo_metadata',
          config_name: 'permission_explanation',
          data_type: 'string',
          is_required: true,
          description: '权限说明'
        }
      ]
    };

    return templates[storeCode] || [];
  }

  /**
   * 获取应用的上传配置
   */
  async getUploadConfigs(appId: number, storeId?: number): Promise<Record<string, any>> {
    const result: Record<string, any> = {};
    
    // 获取应用通用配置
    const appConfigs = await this.findByAppAndType(appId, 'upload');
    appConfigs.forEach(config => {
      result[config.config_key] = config.config_value;
    });

    // 如果指定了商店，获取商店特定配置
    if (storeId) {
      const storeConfigs = await db('store_specific_configs')
        .where({ app_id: appId, store_id: storeId })
        .andWhere('config_group', 'like', '%_upload');
      
      storeConfigs.forEach(config => {
        result[`store_${storeId}_${config.config_name}`] = config.config_value;
      });
    }

    return result;
  }

  /**
   * 验证配置值
   */
  async validateConfig(config: AppConfig): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];
    
    if (!config.app_id) {
      errors.push('app_id不能为空');
    }
    
    if (!config.config_type) {
      errors.push('config_type不能为空');
    }
    
    if (!config.config_key) {
      errors.push('config_key不能为空');
    }
    
    // 检查配置键的唯一性
    const existing = await db(this.tableName)
      .where({
        app_id: config.app_id,
        config_key: config.config_key,
        status: 'active'
      })
      .whereNot('id', config.id || 0)
      .first();
    
    if (existing) {
      errors.push(`配置键 ${config.config_key} 已存在`);
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }
}

export default new AppConfigModel();