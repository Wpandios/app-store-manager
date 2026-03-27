import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import db from '../config/database';
import type { PublishAssetCollection } from './StoreAssetService';
import IconVariantService from './IconVariantService';
import ScreenshotVariantService from './ScreenshotVariantService';
import ReviewAccountService from './ReviewAccountService';

/**
 * OPPO 软件商店 API 服务
 * 参考文档:
 * - 接入鉴权: https://open.oppomobile.com/documentation/page/info?id=10998
 * - 发布版本: https://open.oppomobile.com/documentation/page/info?id=10999
 * - 文件上传: https://open.oppomobile.com/documentation/page/info?id=11003
 * - 任务状态: https://open.oppomobile.com/documentation/page/info?id=11001
 */
export class OppoStoreService {
  private readonly apiBaseUrl = 'https://oop-openapi-cn.heytapmobi.com';
  private readonly iconVariantService = new IconVariantService();
  private readonly screenshotVariantService = new ScreenshotVariantService();
  private readonly reviewAccountService = new ReviewAccountService();

  async publishVersion(params: OppoPublishParams): Promise<OppoPublishResult> {
    const credential = await this.getStoreCredential(params.appId, params.storeId);
    if (!credential) {
      throw new Error('未找到 OPPO 商店凭证');
    }

    const isMultiPackage = Boolean(params.version.apk_path && params.version.apk_path_64);
    const currentDetail = await this.queryAppDetail(
      params.appId,
      params.storeId,
      params.app.package_name,
      isMultiPackage
    );

    if (!currentDetail) {
      throw new Error('OPPO 商店中未找到该应用，请先在开放平台手动创建应用');
    }

    if (Number(currentDetail.pkg_symbol) === 1 && !(params.version.apk_path && params.version.apk_path_64)) {
      throw new Error('当前 OPPO 应用为多包模式，请同时上传 32 位和 64 位 APK');
    }

    const currentVersionCode = Number(currentDetail.version_code);
    if (Number.isFinite(currentVersionCode) && Number(params.version.version_code) <= currentVersionCode) {
      throw new Error(
        `OPPO 当前线上版本号为 ${currentVersionCode}，本次提交版本号为 ${params.version.version_code}。` +
        'OPPO 使用 APK 的 versionCode 判断升级，请上传更高 versionCode 的 APK。'
      );
    }

    const publishAssets = await this.preparePublishAssets(params);
    const uploadedFiles = await this.uploadPublishFiles(
      params.appId,
      params.storeId,
      params.version,
      publishAssets
    );
    const requestBody = this.buildPublishBody({
      app: params.app,
      developer: params.developer,
      version: params.version,
      config: params.config,
      currentDetail,
      uploadedFiles,
    });

    const response = await this.request(
      params.appId,
      params.storeId,
      'POST',
      '/resource/v1/app/upd',
      requestBody
    );

    if (Number(response?.errno ?? -1) !== 0 || response?.data?.success === false) {
      throw new Error(response?.data?.message || response?.message || 'OPPO 发布版本失败');
    }

    return {
      response,
      currentDetail,
      requestBody,
      versionCode: String(params.version.version_code),
      packageName: params.app.package_name,
    };
  }

  async queryTaskState(appId: number, storeId: number, packageName: string, versionCode: string) {
    const response = await this.request(
      appId,
      storeId,
      'POST',
      '/resource/v1/app/task-state',
      {
        pkg_name: packageName,
        version_code: versionCode,
      }
    );

    if (Number(response?.errno ?? -1) !== 0) {
      throw new Error(response?.data?.message || response?.message || '查询 OPPO 任务状态失败');
    }

    return response.data;
  }

  async queryAppDetail(appId: number, storeId: number, packageName: string, multiPackage = false) {
    const response = await this.request(
      appId,
      storeId,
      'GET',
      multiPackage ? '/resource/v1/app/multi-info' : '/resource/v1/app/info',
      {
        pkg_name: packageName,
      }
    );

    if (Number(response?.errno ?? -1) !== 0) {
      return null;
    }

    return response.data || null;
  }

  private async preparePublishAssets(params: OppoPublishParams): Promise<PublishAssetCollection> {
    return {
      ...params.assets,
      icon: params.assets.icon
        ? await this.iconVariantService.ensureStoreVariant(
            params.appId,
            params.assets.icon.relativePath,
            'oppo'
          )
        : undefined,
      phoneScreenshots: await Promise.all(
        params.assets.phoneScreenshots.map((asset, index) =>
          this.screenshotVariantService.ensureStoreVariant(
            params.appId,
            asset.relativePath,
            'oppo',
            'phone',
            index + 1
          )
        )
      ),
      tabletScreenshots: await Promise.all(
        params.assets.tabletScreenshots.map((asset, index) =>
          this.screenshotVariantService.ensureStoreVariant(
            params.appId,
            asset.relativePath,
            'oppo',
            'tablet',
            index + 1
          )
        )
      ),
    };
  }

  private async uploadPublishFiles(
    appId: number,
    storeId: number,
    version: any,
    assets: PublishAssetCollection
  ) {
    const uploaded: OppoUploadedFiles = {
      apkEntries: [],
      iconUrl: '',
      phoneScreenshotUrls: [],
      tabletScreenshotUrls: [],
      copyrightUrl: '',
    };

    const apk64Path = version.apk_path_64 ? this.resolveUploadPath(version.apk_path_64) : null;
    const apk32Path = version.apk_path ? this.resolveUploadPath(version.apk_path) : null;

    if (!apk64Path && !apk32Path) {
      throw new Error('请先上传 APK 文件');
    }

    if (apk64Path && apk32Path) {
      const [apk64, apk32] = await Promise.all([
        this.uploadFile(appId, storeId, apk64Path, 'apk'),
        this.uploadFile(appId, storeId, apk32Path, 'apk'),
      ]);
      uploaded.apkEntries = [
        { url: apk64.url, md5: apk64.md5, cpu_code: 64 },
        { url: apk32.url, md5: apk32.md5, cpu_code: 32 },
      ];
    } else {
      const apk = await this.uploadFile(appId, storeId, apk64Path || apk32Path!, 'apk');
      uploaded.apkEntries = [{ url: apk.url, md5: apk.md5, cpu_code: 0 }];
    }

    if (assets.icon) {
      uploaded.iconUrl = (await this.uploadFile(appId, storeId, assets.icon.absolutePath, 'photo')).url;
    }

    for (const item of assets.phoneScreenshots) {
      uploaded.phoneScreenshotUrls.push((await this.uploadFile(appId, storeId, item.absolutePath, 'photo')).url);
    }

    for (const item of assets.tabletScreenshots) {
      uploaded.tabletScreenshotUrls.push((await this.uploadFile(appId, storeId, item.absolutePath, 'photo')).url);
    }

    if (assets.oppoCopyright) {
      uploaded.copyrightUrl = (
        await this.uploadFile(appId, storeId, assets.oppoCopyright.absolutePath, 'resource')
      ).url;
    }

    return uploaded;
  }

  private buildPublishBody(params: {
    app: any;
    developer: any;
    version: any;
    config: any;
    currentDetail: any;
    uploadedFiles: OppoUploadedFiles;
  }) {
    const { app, developer, version, config, currentDetail, uploadedFiles } = params;
    const phoneScreenshots =
      uploadedFiles.phoneScreenshotUrls.length > 0
        ? uploadedFiles.phoneScreenshotUrls
        : this.splitUrls(currentDetail.pic_url);
    const tabletScreenshots =
      uploadedFiles.tabletScreenshotUrls.length > 0
        ? uploadedFiles.tabletScreenshotUrls
        : this.splitUrls(currentDetail.landscape_pic_url);

    const summarySource =
      this.firstNonEmpty(app.brief_description, currentDetail.summary, app.name, currentDetail.app_name) || '';
    const summary = this.sanitizeSummary(summarySource);

    const detailDesc = this.firstNonEmpty(app.description, currentDetail.detail_desc);
    const updateDesc = this.firstNonEmpty(version.update_description, currentDetail.update_desc);
    const privacyUrl = this.firstNonEmpty(app.privacy_policy_url, currentDetail.privacy_source_url);
    const iconUrl = this.firstNonEmpty(uploadedFiles.iconUrl, currentDetail.icon_url);
    const businessUserName = this.firstNonEmpty(currentDetail.business_username, developer?.name);
    const businessEmail = this.firstNonEmpty(currentDetail.business_email, developer?.email);
    const businessMobile = this.firstNonEmpty(currentDetail.business_mobile, developer?.phone);
    const secondCategory = this.normalizeRequiredNumber(
      this.firstNonEmpty(config?.oppo_second_category, currentDetail.second_category_id),
      'OPPO 二级分类'
    );
    const thirdCategory = this.normalizeRequiredNumber(
      this.firstNonEmpty(config?.oppo_third_category, currentDetail.third_category_id),
      'OPPO 三级分类'
    );
    const onlineType = this.normalizeRequiredNumber(config?.oppo_online_type || 1, 'OPPO 发布类型');
    const generatedTestDesc = this.reviewAccountService.buildReviewNote(app, undefined, {
      fallbackText: version.update_description,
    });
    const testDesc = this.firstNonEmpty(
      config?.oppo_test_desc,
      generatedTestDesc,
      currentDetail.test_desc,
      version.update_description
    );
    const copyrightUrl = this.firstNonEmpty(
      uploadedFiles.copyrightUrl,
      currentDetail.copyright_url,
      config?.oppo_copyright_url
    );
    const ageLevel = this.normalizeRequiredNumber(
      this.firstNonEmpty(config?.oppo_age_level, currentDetail.age_level, 3),
      'OPPO 年龄分级'
    );
    const adaptiveEquipment = this.normalizeRequiredNumber(
      this.firstNonEmpty(config?.oppo_adaptive_equipment, currentDetail.adaptive_equipment, 4),
      'OPPO 设备适配'
    );
    const adaptiveType = this.normalizeAdaptiveType(
      adaptiveEquipment,
      this.firstNonEmpty(config?.oppo_adaptive_type, currentDetail.adaptive_type)
    );

    const missingFields = [];
    if (!summary) missingFields.push('一句话简介');
    if (!detailDesc || detailDesc.length < 20) missingFields.push('软件介绍（至少 20 字）');
    if (!updateDesc || updateDesc.length < 5) missingFields.push('版本说明（至少 5 字）');
    if (!privacyUrl) missingFields.push('隐私政策链接');
    if (!iconUrl) missingFields.push('应用图标');
    if (phoneScreenshots.length < 2) missingFields.push('竖版截图（至少 2 张，建议 3-5 张）');
    if (!testDesc) missingFields.push('测试附加说明');
    if (!copyrightUrl) missingFields.push('软件版权证明');
    if (!businessUserName) missingFields.push('商务联系人姓名');
    if (!businessEmail) missingFields.push('商务联系人邮箱');
    if (!businessMobile) missingFields.push('商务联系人电话');

    if (missingFields.length > 0) {
      throw new Error(`OPPO 发布缺少必要信息: ${missingFields.join('、')}`);
    }

    const requestBody: Record<string, string> = {
      pkg_name: app.package_name,
      version_code: String(version.version_code),
      apk_url: JSON.stringify(uploadedFiles.apkEntries),
      app_name: this.firstNonEmpty(app.name, currentDetail.app_name) || '',
      second_category_id: String(secondCategory),
      third_category_id: String(thirdCategory),
      summary,
      detail_desc: detailDesc,
      update_desc: updateDesc,
      privacy_source_url: privacyUrl,
      icon_url: iconUrl,
      pic_url: phoneScreenshots.slice(0, 5).join(','),
      online_type: String(onlineType),
      test_desc: testDesc,
      copyright_url: copyrightUrl,
      business_username: businessUserName,
      business_email: businessEmail,
      business_mobile: businessMobile,
      age_level: String(ageLevel),
      adaptive_equipment: String(adaptiveEquipment),
    };

    if (tabletScreenshots.length > 0) {
      requestBody.landscape_pic_url = tabletScreenshots.slice(0, 5).join(',');
    }

    if (adaptiveType !== undefined) {
      requestBody.adaptive_type = String(adaptiveType);
    }

    if (onlineType === 2) {
      const scheduledTime = this.firstNonEmpty(config?.oppo_scheduled_time);
      if (!scheduledTime) {
        throw new Error('OPPO 定时发布时必须填写计划发布时间');
      }
      requestBody.sche_online_time = this.formatOppoDateTime(scheduledTime);
    }

    const optionalFields = [
      'icp_url',
      'special_url',
      'special_file_url',
      'electronic_cert_url',
      'business_qq',
      'business_position',
      'business_address',
    ];

    optionalFields.forEach((field) => {
      const value = this.firstNonEmpty(currentDetail[field], config?.[field]);
      if (value) {
        requestBody[field] = value;
      }
    });

    return requestBody;
  }

  private async uploadFile(appId: number, storeId: number, filePath: string, type: 'photo' | 'apk' | 'resource') {
    const uploadConfig = await this.request(
      appId,
      storeId,
      'GET',
      '/resource/v1/upload/get-upload-url',
      {}
    );

    if (Number(uploadConfig?.errno ?? -1) !== 0) {
      throw new Error(uploadConfig?.data?.message || uploadConfig?.message || '获取 OPPO 上传配置失败');
    }

    const formData = new FormData();
    formData.append('type', type);
    formData.append('sign', uploadConfig.data.sign);
    formData.append('file', new Blob([await fs.promises.readFile(filePath)]), path.basename(filePath));

    const response = await fetch(uploadConfig.data.upload_url, {
      method: 'POST',
      body: formData,
    });
    const data = await this.parseJsonResponse(response);

    if (Number(data?.errno ?? -1) !== 0) {
      throw new Error(data?.data?.message || data?.message || `上传 ${path.basename(filePath)} 到 OPPO 失败`);
    }

    return data.data;
  }

  private async request(
    appId: number,
    storeId: number,
    method: 'GET' | 'POST',
    route: string,
    businessParams: Record<string, any>
  ) {
    const credential = await this.ensureAccessToken(appId, storeId);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const params = this.removeEmptyValues({
      ...businessParams,
      access_token: credential.access_token,
      timestamp,
    });
    const apiSign = this.createApiSign(params, credential.client_secret);

    if (method === 'GET') {
      const searchParams = new URLSearchParams();
      Object.entries({
        ...params,
        api_sign: apiSign,
      }).forEach(([key, value]) => searchParams.append(key, String(value)));

      const response = await fetch(`${this.apiBaseUrl}${route}?${searchParams.toString()}`, {
        method: 'GET',
      });
      return this.parseJsonResponse(response);
    }

    const body = new URLSearchParams();
    Object.entries({
      ...params,
      api_sign: apiSign,
    }).forEach(([key, value]) => body.append(key, String(value)));

    const response = await fetch(`${this.apiBaseUrl}${route}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    return this.parseJsonResponse(response);
  }

  private async ensureAccessToken(appId: number, storeId: number) {
    const credential = await this.getStoreCredential(appId, storeId);
    if (!credential) {
      throw new Error('未配置 OPPO Client ID / Client Secret');
    }

    if (
      credential.access_token &&
      credential.token_expiry &&
      new Date(credential.token_expiry).getTime() > Date.now() + 5 * 60 * 1000
    ) {
      return credential;
    }

    const query = new URLSearchParams({
      client_id: credential.client_id,
      client_secret: credential.client_secret,
    });
    const response = await fetch(`${this.apiBaseUrl}/developer/v1/token?${query.toString()}`, {
      method: 'GET',
    });
    const data = await this.parseJsonResponse(response);

    if (Number(data?.errno ?? -1) !== 0 || !data?.data?.access_token) {
      throw new Error(data?.data?.message || data?.message || '获取 OPPO Access Token 失败');
    }

    const updatedCredential = {
      ...credential,
      access_token: data.data.access_token,
      token_expiry: new Date(Number(data.data.expire_in) * 1000).toISOString(),
    };

    await db('store_credentials')
      .where({ app_id: appId, store_id: storeId })
      .update({
        oppo_access_token: updatedCredential.access_token,
        oppo_token_expiry: updatedCredential.token_expiry,
        updated_at: db.fn.now(),
      });

    return updatedCredential;
  }

  private async getStoreCredential(appId: number, storeId: number): Promise<OppoCredential | null> {
    const credential = await db('store_credentials')
      .where({
        app_id: appId,
        store_id: storeId,
      })
      .first();

    if (!credential?.oppo_client_id || !credential?.oppo_client_secret) {
      return null;
    }

    return {
      client_id: credential.oppo_client_id,
      client_secret: credential.oppo_client_secret,
      access_token: credential.oppo_access_token,
      token_expiry: credential.oppo_token_expiry,
      app_id: credential.oppo_app_id,
    };
  }

  private createApiSign(params: Record<string, any>, secret: string) {
    const content = Object.keys(params)
      .sort((a, b) => a.localeCompare(b))
      .map((key) => `${key}=${params[key]}`)
      .join('&');

    return crypto.createHmac('sha256', secret).update(content, 'utf-8').digest('hex');
  }

  private removeEmptyValues(input: Record<string, any>) {
    const output: Record<string, any> = {};

    Object.entries(input).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        output[key] = value;
      }
    });

    return output;
  }

  private splitUrls(value?: string) {
    if (!value) {
      return [];
    }

    return String(value)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private sanitizeSummary(value: string) {
    return value.replace(/[\p{P}\p{S}\s]/gu, '').slice(0, 13);
  }

  private normalizeRequiredNumber(value: unknown, label: string) {
    const normalized = this.normalizeOptionalNumber(value);
    if (normalized === undefined) {
      throw new Error(`${label} 未配置`);
    }
    return normalized;
  }

  private normalizeOptionalNumber(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    const normalized = Number(value);
    return Number.isFinite(normalized) ? normalized : undefined;
  }

  private normalizeAdaptiveType(adaptiveEquipment: number, value: unknown) {
    // OPPO 普通应用在“仅手机”场景下提交 adaptive_type 容易被判为参数有误，
    // 因此只有涉及平板适配时才带上该字段。
    if (![5, 6].includes(adaptiveEquipment)) {
      return undefined;
    }

    const normalized = this.normalizeOptionalNumber(value);
    if (normalized === undefined) {
      return undefined;
    }

    return [1, 2].includes(normalized) ? normalized : undefined;
  }

  private firstNonEmpty(...values: any[]) {
    return values.find((value) => value !== undefined && value !== null && value !== '');
  }

  private formatOppoDateTime(value: string | Date) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new Error('OPPO 定时发布时间格式不正确');
    }

    const pad = (item: number) => String(item).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
      date.getHours()
    )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  private resolveUploadPath(uploadPath: string) {
    const cleanPath = uploadPath.replace(/^\/+/, '');
    return path.resolve(__dirname, '../../../', cleanPath);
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
}

interface OppoCredential {
  client_id: string;
  client_secret: string;
  access_token?: string;
  token_expiry?: string;
  app_id?: string;
}

interface OppoUploadedFiles {
  apkEntries: Array<{
    url: string;
    md5: string;
    cpu_code: number;
  }>;
  iconUrl: string;
  phoneScreenshotUrls: string[];
  tabletScreenshotUrls: string[];
  copyrightUrl: string;
}

export interface OppoPublishParams {
  appId: number;
  storeId: number;
  app: any;
  developer: any;
  version: any;
  config: any;
  assets: PublishAssetCollection;
}

export interface OppoPublishResult {
  response: any;
  currentDetail: any;
  requestBody: Record<string, string>;
  packageName: string;
  versionCode: string;
}

export default OppoStoreService;
