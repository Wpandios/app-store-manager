import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import db from '../config/database';
import type { AssetFile } from './StoreAssetService';
import IconVariantService from './IconVariantService';
import ReviewAccountService from './ReviewAccountService';

/**
 * 小米商店 API 服务
 * 参考文档: https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1134
 */
export class XiaomiStoreService {
  private readonly apiBaseUrl = 'https://api.developer.xiaomi.com/devupload';
  private readonly queryUrl = `${this.apiBaseUrl}/dev/query`;
  private readonly pushUrl = `${this.apiBaseUrl}/dev/push`;
  private readonly iconVariantService = new IconVariantService();
  private readonly reviewAccountService = new ReviewAccountService();

  async publishVersion(params: XiaomiPublishParams): Promise<UploadResult> {
    const credential = await this.getStoreCredential(params.appId, params.storeId);
    if (!credential) {
      throw new Error('未找到小米商店凭证');
    }

    const publishAssets = await this.preparePublishAssets(params);
    const requestPayload = this.buildPushRequestData({
      credential,
      app: params.app,
      developer: params.developer,
      version: params.version,
      config: params.config,
    });

    const requestData = JSON.stringify(requestPayload);
    const signature = await this.encryptSigPayload(
      {
        password: credential.password,
        sig: await this.buildSignatureEntries(requestData, publishAssets, params.version),
      },
      credential.public_key
    );

    const formData = new FormData();
    formData.append('RequestData', requestData);
    formData.append('SIG', signature);

    await this.appendVersionFiles(formData, params.version, publishAssets);

    const response = await fetch(this.pushUrl, {
      method: 'POST',
      body: formData,
    });

    const data = await this.parseJsonResponse(response);
    const resultCode = Number(data?.result ?? data?.code ?? -1);

    if (resultCode !== 0) {
      return {
        success: false,
        error: data?.message || '小米商店返回失败',
        data,
      };
    }

    return {
      success: true,
      message: data?.message || '已提交到小米应用商店',
      data,
    };
  }

  private async preparePublishAssets(params: XiaomiPublishParams): Promise<XiaomiPublishAssets> {
    return {
      ...params.assets,
      icon: params.assets.icon
        ? await this.iconVariantService.ensureStoreVariant(
            params.appId,
            params.assets.icon.relativePath,
            'xiaomi'
          )
        : undefined,
    };
  }

  async queryPackageName(appId: number, storeId: number, packageName: string): Promise<QueryResult> {
    const credential = await this.getStoreCredential(appId, storeId);
    if (!credential) {
      return {
        exists: false,
        packageName,
        error: '未找到小米商店凭证',
      };
    }

    const requestData = JSON.stringify({
      packageName,
      userName: credential.user_name,
    });
    const signature = await this.encryptSigPayload(
      {
        password: credential.password,
        sig: [
          {
            name: 'RequestData',
            hash: this.calculateMd5(Buffer.from(requestData, 'utf-8')),
          },
        ],
      },
      credential.public_key
    );

    const formData = new FormData();
    formData.append('RequestData', requestData);
    formData.append('SIG', signature);

    const response = await fetch(this.queryUrl, {
      method: 'POST',
      body: formData,
    });
    const data = await this.parseJsonResponse(response);
    const resultCode = Number(data?.result ?? data?.code ?? -1);

    if (resultCode === 0) {
      return {
        exists: true,
        packageName,
        message: data?.message || '包名已存在',
        packageInfo: this.normalizePackageInfo(data?.packageInfo),
        data,
      };
    }

    return {
      exists: false,
      packageName,
      error: data?.message || '包名不存在或查询失败',
      data,
    };
  }

  async validateCredential(appId: number, storeId: number): Promise<ValidationResult> {
    const credential = await this.getStoreCredential(appId, storeId);
    if (!credential) {
      return {
        valid: false,
        message: '未找到有效的小米商店凭证',
      };
    }

    const missingFields = [];
    if (!credential.user_name) missingFields.push('开发者邮箱');
    if (!credential.password) missingFields.push('访问私钥');
    if (!credential.public_key) missingFields.push('平台公钥/证书');

    if (missingFields.length > 0) {
      return {
        valid: false,
        message: `凭证缺少必要字段: ${missingFields.join('、')}`,
      };
    }

    return {
      valid: true,
      message: '凭证格式正确，可以用于小米应用商店自动发布',
      credential,
    };
  }

  private buildPushRequestData(params: {
    credential: XiaomiCredential;
    app: any;
    developer: any;
    version: any;
    config: any;
  }) {
    const { credential, app, developer, version, config } = params;
    const synchroType = Number(config?.xiaomi_synchro_type ?? 1);
    const updateDescription = String(version?.update_description || '').trim();

    if (!updateDescription) {
      throw new Error('小米发布必须填写更新说明，请先在版本管理中补充更新说明');
    }

    const appInfo: Record<string, any> = {
      appName: app.name,
      packageName: app.package_name,
      publisherName: developer?.company_name || developer?.name || undefined,
      versionName: version.version_name,
      updateDesc: updateDescription,
      privacyUrl: app.privacy_policy_url || undefined,
      suitableType: Number(config?.xiaomi_suitable_type ?? 0),
      onlineTime: config?.xiaomi_online_time ? Number(config.xiaomi_online_time) : undefined,
      testAccount: this.reviewAccountService.buildXiaomiTestAccount(app, config?.xiaomi_test_account),
      web: app.website_url || undefined,
      brief: app.brief_description || undefined,
      desc: app.description || undefined,
      keyWords: config?.xiaomi_keywords || undefined,
    };

    if (synchroType === 0) {
      appInfo.category = this.normalizeOptionalNumber(config?.xiaomi_category_id);
    }

    Object.keys(appInfo).forEach((key) => {
      if (appInfo[key] === undefined || appInfo[key] === null || appInfo[key] === '') {
        delete appInfo[key];
      }
    });

    return {
      userName: credential.user_name,
      synchroType,
      appInfo: JSON.stringify(appInfo),
    };
  }

  private async appendVersionFiles(formData: FormData, version: any, assets: XiaomiPublishAssets) {
    if (!version?.apk_path_64 && !version?.apk_path) {
      throw new Error('未找到可发布的 APK 文件');
    }

    const primaryApk = version.apk_path_64 || version.apk_path;
    const secondaryApk = version.apk_path_64 && version.apk_path ? version.apk_path : undefined;

    if (primaryApk) {
      const primaryPath = this.resolveUploadPath(primaryApk);
      formData.append('apk', await this.toBlob(primaryPath), path.basename(primaryPath));
    }

    if (secondaryApk) {
      const secondaryPath = this.resolveUploadPath(secondaryApk);
      formData.append('secondApk', await this.toBlob(secondaryPath), path.basename(secondaryPath));
    }

    if (assets.icon) {
      formData.append('icon', await this.toBlob(assets.icon.absolutePath), assets.icon.fileName);
    }

    for (let index = 0; index < assets.phoneScreenshots.length; index += 1) {
      const screenshot = assets.phoneScreenshots[index];
      formData.append(`screenshot_${index + 1}`, await this.toBlob(screenshot.absolutePath), screenshot.fileName);
    }

    for (let index = 0; index < assets.tabletScreenshots.length; index += 1) {
      const screenshot = assets.tabletScreenshots[index];
      formData.append(`screenshot_pad_${index + 1}`, await this.toBlob(screenshot.absolutePath), screenshot.fileName);
    }
  }

  private async buildSignatureEntries(
    requestData: string,
    assets: XiaomiPublishAssets,
    version: any
  ): Promise<XiaomiSigEntry[]> {
    const entries: XiaomiSigEntry[] = [
      {
        name: 'RequestData',
        hash: this.calculateMd5(Buffer.from(requestData, 'utf-8')),
      },
    ];

    const primaryApk = version.apk_path_64 || version.apk_path;
    const secondaryApk = version.apk_path_64 && version.apk_path ? version.apk_path : undefined;

    if (primaryApk) {
      const filePath = this.resolveUploadPath(primaryApk);
      entries.push({
        name: 'apk',
        hash: await this.calculateFileMd5(filePath),
      });
    }

    if (secondaryApk) {
      const filePath = this.resolveUploadPath(secondaryApk);
      entries.push({
        name: 'secondApk',
        hash: await this.calculateFileMd5(filePath),
      });
    }

    if (assets.icon) {
      entries.push({
        name: 'icon',
        hash: assets.icon.md5,
      });
    }

    assets.phoneScreenshots.forEach((item, index) => {
      entries.push({
        name: `screenshot_${index + 1}`,
        hash: item.md5,
      });
    });

    assets.tabletScreenshots.forEach((item, index) => {
      entries.push({
        name: `screenshot_pad_${index + 1}`,
        hash: item.md5,
      });
    });

    return entries;
  }

  private async encryptSigPayload(payload: { password: string; sig: XiaomiSigEntry[] }, publicKey: string) {
    const plaintext = JSON.stringify(payload);
    const keyObject = crypto.createPublicKey(publicKey);
    const modulusBits = keyObject.asymmetricKeyDetails?.modulusLength || 1024;
    const groupSize = Math.floor(modulusBits / 8);
    const chunkSize = groupSize - 11;
    const input = Buffer.from(plaintext, 'utf-8');
    const chunks: Buffer[] = [];

    for (let offset = 0; offset < input.length; offset += chunkSize) {
      const slice = input.subarray(offset, offset + chunkSize);
      chunks.push(
        crypto.publicEncrypt(
          {
            key: keyObject,
            padding: crypto.constants.RSA_PKCS1_PADDING,
          },
          slice
        )
      );
    }

    return Buffer.concat(chunks).toString('hex');
  }

  private async getStoreCredential(appId: number, storeId: number): Promise<XiaomiCredential | null> {
    const credential = await db('store_credentials')
      .where({
        app_id: appId,
        store_id: storeId,
      })
      .first();

    if (!credential) {
      return null;
    }

    return {
      user_name: credential.xiaomi_username,
      password: credential.xiaomi_private_key,
      public_key: credential.xiaomi_public_key,
      api_key: credential.xiaomi_api_key,
    };
  }

  private resolveUploadPath(uploadPath: string) {
    const cleanPath = uploadPath.replace(/^\/+/, '');
    return path.resolve(__dirname, '../../../', cleanPath);
  }

  private async toBlob(filePath: string) {
    return new Blob([await fs.promises.readFile(filePath)]);
  }

  private async parseJsonResponse(response: Response) {
    const text = await response.text();

    if (!text) {
      return {
        http_status: response.status,
      };
    }

    try {
      return JSON.parse(text);
    } catch {
      return {
        http_status: response.status,
        raw_text: text,
      };
    }
  }

  private async calculateFileMd5(filePath: string): Promise<string> {
    return this.calculateMd5(await fs.promises.readFile(filePath));
  }

  private calculateMd5(input: Buffer) {
    return crypto.createHash('md5').update(input).digest('hex');
  }

  private normalizeOptionalNumber(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    const normalized = Number(value);
    return Number.isFinite(normalized) ? normalized : undefined;
  }

  private normalizePackageInfo(packageInfo: any): XiaomiPackageInfo | undefined {
    if (!packageInfo || typeof packageInfo !== 'object') {
      return undefined;
    }

    const versionCode = this.normalizeOptionalNumber(packageInfo.versionCode);
    const onlineVersionCode = this.normalizeOptionalNumber(packageInfo.onlineVersionCode);

    return {
      appName: packageInfo.appName,
      packageName: packageInfo.packageName,
      versionName: packageInfo.versionName,
      versionCode: versionCode === undefined ? undefined : Number(versionCode),
      onlineVersionCode: onlineVersionCode === undefined ? undefined : Number(onlineVersionCode),
    };
  }
}

export interface XiaomiCredential {
  user_name: string;
  password: string;
  public_key: string;
  api_key?: string;
}

export interface XiaomiPublishAssets {
  icon?: AssetFile;
  phoneScreenshots: AssetFile[];
  tabletScreenshots: AssetFile[];
}

export interface XiaomiPublishParams {
  appId: number;
  storeId: number;
  app: any;
  developer: any;
  version: any;
  config: any;
  assets: XiaomiPublishAssets;
}

interface XiaomiSigEntry {
  name: string;
  hash: string;
}

export interface UploadResult {
  success: boolean;
  message?: string;
  error?: string;
  data?: any;
}

export interface QueryResult {
  exists: boolean;
  packageName: string;
  message?: string;
  error?: string;
  packageInfo?: XiaomiPackageInfo;
  data?: any;
}

export interface XiaomiPackageInfo {
  appName?: string;
  packageName?: string;
  versionName?: string;
  versionCode?: number;
  onlineVersionCode?: number;
}

export interface ValidationResult {
  valid: boolean;
  message: string;
  credential?: XiaomiCredential;
}

export default XiaomiStoreService;
