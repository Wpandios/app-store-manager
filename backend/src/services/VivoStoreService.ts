import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import db from '../config/database';
import type { PublishAssetCollection } from './StoreAssetService';
import IconVariantService from './IconVariantService';
import ScreenshotVariantService from './ScreenshotVariantService';
import ReviewAccountService from './ReviewAccountService';

/**
 * vivo 应用商店 API 服务
 * 参考文档:
 * - API 接入说明: https://dev.vivo.com.cn/documentCenter/doc/327
 * - 应用更新（同步）: https://dev.vivo.com.cn/documentCenter/doc/343
 * - APK 上传: https://dev.vivo.com.cn/documentCenter/doc/332
 * - icon 上传: https://dev.vivo.com.cn/documentCenter/doc/329
 * - 截图上传: https://dev.vivo.com.cn/documentCenter/doc/331
 * - 版权证明上传: https://dev.vivo.com.cn/documentCenter/doc/488
 */
export class VivoStoreService {
  private readonly apiBaseUrl = 'https://developer-api.vivo.com.cn/router/rest';
  private readonly iconVariantService = new IconVariantService();
  private readonly screenshotVariantService = new ScreenshotVariantService();
  private readonly reviewAccountService = new ReviewAccountService();

  async queryAppDetail(appId: number, storeId: number, packageName: string) {
    const response = await this.request(appId, storeId, 'app.query.details', {
      packageName,
    });

    if (Number(response?.code ?? -1) !== 0) {
      throw new Error(response?.msg || '查询 vivo 应用详情失败');
    }

    return response.data || null;
  }

  async publishVersion(params: VivoPublishParams): Promise<VivoPublishResult> {
    const credential = await this.getStoreCredential(params.appId, params.storeId);
    if (!credential) {
      throw new Error('未配置 vivo API 传包 access_key / accessSecret');
    }

    if (params.version.apk_path && params.version.apk_path_64) {
      throw new Error('当前 vivo 真实更新暂未接入分包更新接口，请先使用单包 APK 发布');
    }

    const assets = await this.preparePublishAssets(params);
    const apkPath = this.resolveUploadPath(params.version.apk_path_64 || params.version.apk_path);
    const apkMd5 = await this.calculateFileMd5(apkPath);
    const apkUpload = await this.uploadFile(
      params.appId,
      params.storeId,
      'app.upload.apk.app',
      params.app.package_name,
      apkPath,
      { fileMd5: apkMd5 }
    );

    const iconSerial = assets.icon
      ? (await this.uploadFile(
          params.appId,
          params.storeId,
          'app.upload.icon',
          params.app.package_name,
          assets.icon.absolutePath
        )).serialnumber
      : undefined;

    const screenshotSerials: string[] = [];
    for (const screenshot of assets.phoneScreenshots) {
      const uploaded = await this.uploadFile(
        params.appId,
        params.storeId,
        'app.upload.screenshot',
        params.app.package_name,
        screenshot.absolutePath
      );
      screenshotSerials.push(uploaded.serialnumber);
    }

    const copyrightSerials: string[] = [];
    for (const file of assets.vivoCopyrights) {
      const uploaded = await this.uploadFile(
        params.appId,
        params.storeId,
        'app.upload.copyright',
        params.app.package_name,
        file.absolutePath
      );
      copyrightSerials.push(uploaded.serialnumber);
    }

    const requestBody = this.buildPublishBody({
      app: params.app,
      developer: params.developer,
      version: params.version,
      config: params.config,
      apkSerial: apkUpload.serialnumber,
      apkMd5,
      iconSerial,
      screenshotSerials,
      copyrightSerials,
    });

    const response = await this.request(
      params.appId,
      params.storeId,
      'app.sync.update.app',
      requestBody
    );

    if (Number(response?.code ?? -1) !== 0 || String(response?.subCode ?? '') !== '0') {
      throw new Error(response?.msg || 'vivo 应用更新失败');
    }

    return {
      response,
      requestBody,
      versionCode: String(params.version.version_code),
      packageName: params.app.package_name,
    };
  }

  private async preparePublishAssets(params: VivoPublishParams): Promise<PublishAssetCollection> {
    return {
      ...params.assets,
      icon: params.assets.icon
        ? await this.iconVariantService.ensureStoreVariant(
            params.appId,
            params.assets.icon.relativePath,
            'vivo'
          )
        : undefined,
      phoneScreenshots: await Promise.all(
        params.assets.phoneScreenshots.map((asset, index) =>
          this.screenshotVariantService.ensureStoreVariant(
            params.appId,
            asset.relativePath,
            'vivo',
            'phone',
            index + 1
          )
        )
      ),
    };
  }

  private buildPublishBody(params: {
    app: any;
    developer: any;
    version: any;
    config: any;
    apkSerial: string;
    apkMd5: string;
    iconSerial?: string;
    screenshotSerials: string[];
    copyrightSerials: string[];
  }) {
    const { app, developer, version, config, apkSerial, apkMd5, iconSerial, screenshotSerials, copyrightSerials } = params;
    const onlineType = this.normalizeOptionalNumber(config?.vivo_online_type) ?? 1;
    const compatibleDevice =
      this.normalizeOptionalNumber(config?.vivo_compatible_device) ?? this.mapCompatibleDevice(app.device_compatibility);

    const body: Record<string, string> = {
      packageName: app.package_name,
      versionCode: String(version.version_code),
      apk: apkSerial,
      fileMd5: apkMd5,
      onlineType: String(onlineType),
      compatibleDevice: String(compatibleDevice),
    };

    const updateDesc = String(version.update_description || '').trim();
    if (updateDesc.length >= 5) {
      body.updateDesc = updateDesc;
    }
    const detailDesc = String(app.description || '').trim();
    if (detailDesc.length >= 50) {
      body.detailDesc = detailDesc;
    }
    const simpleDesc = String(app.brief_description || '').trim();
    if (simpleDesc) {
      body.simpleDesc = simpleDesc;
    }
    if (iconSerial) {
      body.icon = iconSerial;
    }
    if (screenshotSerials.length >= 3) {
      body.screenshot = screenshotSerials.slice(0, 5).join(',');
    }
    if (copyrightSerials.length > 0) {
      body.copyrightList = copyrightSerials.slice(0, 5).join(',');
    }

    const appClassify = this.normalizeOptionalNumber(config?.vivo_app_classify);
    const subAppClassify = this.normalizeOptionalNumber(config?.vivo_sub_app_classify);
    const rateAge = this.normalizeOptionalNumber(config?.vivo_rate_age);

    if (appClassify !== undefined) {
      body.appClassify = String(appClassify);
    }
    if (subAppClassify !== undefined) {
      body.subAppClassify = String(subAppClassify);
    }
    if (rateAge !== undefined) {
      body.rateAge = String(rateAge);
    }

    const generatedRemark = this.reviewAccountService.buildReviewNote(app, undefined, {
      fallbackText: version.update_description,
    });
    const remark = String(
      this.firstNonEmpty(config?.vivo_remark, generatedRemark, version.update_description) || ''
    ).trim();
    if (remark.length >= 10) {
      body.remark = remark.slice(0, 200);
    }

    const customerService = this.firstNonEmpty(
      config?.vivo_customer_service,
      developer?.phone ? `电话 ${developer.phone}` : undefined,
      developer?.email ? `邮箱 ${developer.email}` : undefined
    );
    if (customerService) {
      body.customerService = String(customerService).trim();
    }

    if (config?.vivo_private_self_check) {
      body.privateSelfCheck = String(config.vivo_private_self_check).trim();
    }

    if (onlineType === 2) {
      if (!config?.vivo_scheduled_time) {
        throw new Error('vivo 定时上架时必须填写计划上架时间');
      }
      body.scheOnlineTime = this.formatDateTime(config.vivo_scheduled_time);
    }

    return body;
  }

  private async uploadFile(
    appId: number,
    storeId: number,
    methodName: string,
    packageName: string,
    filePath: string,
    extraParams: Record<string, string> = {}
  ) {
    const commonParams = this.buildCommonParams(methodName);
    const credential = await this.getStoreCredential(appId, storeId);
    if (!credential) {
      throw new Error('未配置 vivo API 传包 access_key / accessSecret');
    }
    const params = {
      ...commonParams,
      access_key: credential.access_key,
      packageName,
      ...extraParams,
    };
    const sign = this.createSign(params, credential.access_secret);

    const formData = new FormData();
    Object.entries({
      ...params,
      sign,
    }).forEach(([key, value]) => formData.append(key, String(value)));
    formData.append('file', new Blob([await fs.promises.readFile(filePath)]), path.basename(filePath));

    const response = await fetch(this.apiBaseUrl, {
      method: 'POST',
      body: formData,
    });
    const data = await this.parseJsonResponse(response);

    if (Number(data?.code ?? -1) !== 0 || String(data?.subCode ?? '') !== '0') {
      throw new Error(data?.msg || `vivo 上传 ${path.basename(filePath)} 失败`);
    }

    if (!data?.data?.serialnumber) {
      throw new Error(`vivo 上传 ${path.basename(filePath)} 成功但未返回流水号`);
    }

    return data.data;
  }

  private async request(appId: number, storeId: number, methodName: string, businessParams: Record<string, string>) {
    const credential = await this.getStoreCredential(appId, storeId);
    if (!credential) {
      throw new Error('未配置 vivo API 传包 access_key / accessSecret');
    }

    const params = {
      ...this.buildCommonParams(methodName),
      access_key: credential.access_key,
      ...businessParams,
    };
    const sign = this.createSign(params, credential.access_secret);
    const body = new URLSearchParams();

    Object.entries({
      ...params,
      sign,
    }).forEach(([key, value]) => body.append(key, String(value)));

    const response = await fetch(this.apiBaseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: body.toString(),
    });

    return this.parseJsonResponse(response);
  }

  private buildCommonParams(methodName: string) {
    return {
      method: methodName,
      timestamp: String(Date.now()),
      format: 'json',
      v: '1.0',
      sign_method: 'hmac',
      target_app_key: 'developer',
    };
  }

  private createSign(params: Record<string, string>, accessSecret: string) {
    const content = Object.entries(params)
      .filter(([key]) => key !== 'file')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value}`)
      .join('&');

    return crypto.createHmac('sha256', accessSecret).update(content, 'utf-8').digest('hex');
  }

  private async getStoreCredential(appId: number, storeId: number): Promise<VivoCredential | null> {
    const credential = await db('store_credentials')
      .where({ app_id: appId, store_id: storeId })
      .first();

    if (!credential?.vivo_app_key || !credential?.vivo_app_secret) {
      return null;
    }

    return {
      access_key: credential.vivo_app_key,
      access_secret: credential.vivo_app_secret,
      app_id: credential.vivo_app_id,
    };
  }

  private resolveUploadPath(uploadPath: string) {
    const cleanPath = uploadPath.replace(/^\/+/, '');
    return path.resolve(__dirname, '../../../', cleanPath);
  }

  private async calculateFileMd5(filePath: string) {
    return crypto.createHash('md5').update(await fs.promises.readFile(filePath)).digest('hex');
  }

  private async parseJsonResponse(response: Response) {
    const text = await response.text();
    if (!text) {
      return { http_status: response.status };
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

  private normalizeOptionalNumber(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    const normalized = Number(value);
    return Number.isFinite(normalized) ? normalized : undefined;
  }

  private mapCompatibleDevice(value?: string) {
    if (value === 'tablet') {
      return 3;
    }
    if (value === 'phone_tablet') {
      return 2;
    }
    return 1;
  }

  private formatDateTime(value: string) {
    return String(value).replace('T', ' ').slice(0, 19);
  }

  private firstNonEmpty(...values: any[]) {
    return values.find((value) => value !== undefined && value !== null && value !== '');
  }
}

export interface VivoPublishParams {
  appId: number;
  storeId: number;
  app: any;
  developer: any;
  version: any;
  config: any;
  assets: PublishAssetCollection;
}

interface VivoCredential {
  access_key: string;
  access_secret: string;
  app_id?: string;
}

export interface VivoPublishResult {
  response: any;
  requestBody: Record<string, string>;
  versionCode: string;
  packageName: string;
}

export default VivoStoreService;
