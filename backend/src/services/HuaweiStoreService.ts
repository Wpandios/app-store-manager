import fs from 'fs';
import path from 'path';
import db from '../config/database';
import type { PublishAssetCollection } from './StoreAssetService';

/**
 * 华为 AppGallery Connect 发布 API
 * 参考文档:
 * - 获取 Access Token: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-obtain_token-0000001158365043
 * - 查询 App ID: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-appid-list-0000001111845086
 * - 获取上传地址: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-upload-url-0000001158365047
 * - 上传文件: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-upload-file-0000001158245059
 * - 更新包信息: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-app-file-info-0000001111685202
 * - 更新语言信息: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-language-info-update-0000001158245057
 * - 提交审核: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-app-submit-0000001158245061
 * - 更新应用信息: https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-app-info-update-0000001111685198
 */
export class HuaweiStoreService {
  private readonly apiBaseUrl = 'https://connect-api.cloud.huawei.com/api';
  private readonly publishEntryPoint = `${this.apiBaseUrl}/publish/v2`;

  async queryAppInfo(appId: number, storeId: number, packageName: string) {
    const credential = await this.getStoreCredential(appId, storeId);
    if (!credential) {
      throw new Error('未配置华为 Client ID / Client Secret');
    }

    const accessToken = await this.getAccessToken(credential.client_id, credential.client_secret);
    const huaweiAppId =
      credential.huawei_app_id || (await this.queryAppId(credential.client_id, accessToken, packageName));

    const response = await this.requestJson(
      'GET',
      `/publish/v2/app-info?appId=${encodeURIComponent(huaweiAppId)}&releaseType=1`,
      undefined,
      credential.client_id,
      accessToken
    );
    this.ensureHuaweiRet(response, '查询华为应用信息失败');

    return {
      appId: huaweiAppId,
      appInfo: response?.appInfo || {},
      response,
    };
  }

  async publishVersion(params: HuaweiPublishParams): Promise<HuaweiPublishResult> {
    const credential = await this.getStoreCredential(params.appId, params.storeId);
    if (!credential) {
      throw new Error('未配置华为 Client ID / Client Secret');
    }

    const accessToken = await this.getAccessToken(credential.client_id, credential.client_secret);
    const huaweiAppId =
      credential.huawei_app_id || (await this.queryAppId(credential.client_id, accessToken, params.app.package_name));

    const buildPath = this.resolveUploadPath(params.version.apk_path_64 || params.version.apk_path);
    const suffix = path.extname(buildPath).replace('.', '') || 'apk';
    const uploadConfig = await this.getUploadUrl(credential.client_id, accessToken, huaweiAppId, suffix);
    const uploadedFile = await this.uploadBuildFile(uploadConfig.uploadUrl, uploadConfig.authCode, buildPath);

    const fileInfo = uploadedFile?.result?.uploadFileRsp?.fileInfoList?.[0];
    if (!fileInfo?.fileDestUlr) {
      throw new Error('华为上传文件成功，但未返回 fileDestUrl');
    }

    const releaseType = 1;
    const updateFileResponse = await this.requestJson(
      'PUT',
      `/publish/v2/app-file-info?appId=${encodeURIComponent(huaweiAppId)}&releaseType=${releaseType}`,
      {
        fileType: 5,
        files: [
          {
            fileName: path.basename(buildPath),
            fileDestUrl: fileInfo.fileDestUlr,
            size: fileInfo.size,
          },
        ],
      },
      credential.client_id,
      accessToken
    );

    this.ensureHuaweiRet(updateFileResponse, '更新华为包信息失败');

    const releaseLang = String(params.config?.huawei_release_lang || 'zh-CN');
    if (params.version.update_description) {
      const languageResponse = await this.requestJson(
        'PUT',
        `/publish/v2/app-language-info?appId=${encodeURIComponent(huaweiAppId)}`,
        {
          lang: releaseLang,
          newFeatures: String(params.version.update_description).trim(),
        },
        credential.client_id,
        accessToken
      );
      this.ensureHuaweiRet(languageResponse, '更新华为版本说明失败');
    }

    let appInfoResponse: any = null;
    if (params.config?.huawei_publish_country) {
      appInfoResponse = await this.requestJson(
        'PUT',
        `/publish/v2/app-info?appId=${encodeURIComponent(huaweiAppId)}&releaseType=${releaseType}`,
        {
          publishCountry: String(params.config.huawei_publish_country).trim(),
        },
        credential.client_id,
        accessToken
      );
      this.ensureHuaweiRet(appInfoResponse, '更新华为应用信息失败');
    }

    const submitQuery = new URLSearchParams({
      appId: huaweiAppId,
      releaseType: String(releaseType),
    });
    if (params.config?.huawei_release_time) {
      submitQuery.set('releaseTime', String(params.config.huawei_release_time).trim());
    }

    const submitResponse = await this.requestJson(
      'POST',
      `/publish/v2/app-submit?${submitQuery.toString()}`,
      {},
      credential.client_id,
      accessToken
    );
    this.ensureHuaweiRet(submitResponse, '提交华为审核失败');

    return {
      response: submitResponse,
      requestBody: {
        appId: huaweiAppId,
        releaseType,
        releaseTime: params.config?.huawei_release_time || null,
        releaseLang,
        publishCountry: params.config?.huawei_publish_country || null,
      },
      uploadResponse: uploadedFile,
      appInfoResponse,
      appId: huaweiAppId,
      packageName: params.app.package_name,
      versionCode: String(params.version.version_code),
    };
  }

  private async getAccessToken(clientId: string, clientSecret: string) {
    const response = await this.requestJson(
      'POST',
      '/oauth2/v1/token',
      {
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials',
      }
    );

    if (!response?.access_token) {
      throw new Error(response?.ret?.msg || '获取华为 Access Token 失败');
    }

    return response.access_token as string;
  }

  private async queryAppId(clientId: string, accessToken: string, packageName: string) {
    const response = await this.requestJson(
      'GET',
      `/publish/v2/appid-list?packageName=${encodeURIComponent(packageName)}`,
      undefined,
      clientId,
      accessToken
    );
    this.ensureHuaweiRet(response, '查询华为应用 ID 失败');

    const appId = response?.appids?.[0]?.value;
    if (!appId) {
      throw new Error('华为平台未找到该包名，请先在 AppGallery Connect 中创建应用');
    }
    return String(appId);
  }

  private async getUploadUrl(clientId: string, accessToken: string, appId: string, suffix: string) {
    const response = await this.requestJson(
      'GET',
      `/publish/v2/upload-url?appId=${encodeURIComponent(appId)}&suffix=${encodeURIComponent(suffix)}`,
      undefined,
      clientId,
      accessToken
    );
    this.ensureHuaweiRet(response, '获取华为上传地址失败');
    return response;
  }

  private async uploadBuildFile(uploadUrl: string, authCode: string, filePath: string) {
    const formData = new FormData();
    formData.append('file', new Blob([await fs.promises.readFile(filePath)]), path.basename(filePath));
    formData.append('authCode', authCode);
    formData.append('fileCount', '1');
    formData.append('parseType', '1');

    const response = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        accept: 'application/json',
      },
      body: formData,
    });
    const data = await this.parseJsonResponse(response);

    const resultCode = Number(data?.result?.resultCode ?? -1);
    const uploadSuccess = Number(data?.result?.uploadFileRsp?.ifSuccess ?? 0);
    if (resultCode !== 0 || uploadSuccess !== 1) {
      throw new Error('上传华为安装包失败');
    }

    return data;
  }

  private async requestJson(
    method: 'GET' | 'POST' | 'PUT',
    route: string,
    body?: any,
    clientId?: string,
    accessToken?: string
  ) {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (clientId) {
      headers.client_id = clientId;
    }
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const response = await fetch(`${this.apiBaseUrl}${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    return this.parseJsonResponse(response);
  }

  private ensureHuaweiRet(response: any, fallbackMessage: string) {
    const code = Number(response?.ret?.code ?? response?.ret?.resultCode ?? 0);
    if (code !== 0) {
      throw new Error(response?.ret?.msg || fallbackMessage);
    }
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

  private async getStoreCredential(appId: number, storeId: number): Promise<HuaweiCredential | null> {
    const credential = await db('store_credentials')
      .where({ app_id: appId, store_id: storeId })
      .first();

    if (!credential?.huawei_client_id || !credential?.huawei_client_secret) {
      return null;
    }

    return {
      client_id: credential.huawei_client_id,
      client_secret: credential.huawei_client_secret,
      huawei_app_id: credential.huawei_app_id,
    };
  }

  private resolveUploadPath(uploadPath: string) {
    const cleanPath = uploadPath.replace(/^\/+/, '');
    return path.resolve(__dirname, '../../../', cleanPath);
  }
}

export interface HuaweiPublishParams {
  appId: number;
  storeId: number;
  app: any;
  developer: any;
  version: any;
  config: any;
  assets: PublishAssetCollection;
}

interface HuaweiCredential {
  client_id: string;
  client_secret: string;
  huawei_app_id?: string;
}

export interface HuaweiPublishResult {
  response: any;
  requestBody: any;
  uploadResponse: any;
  appInfoResponse: any;
  appId: string;
  packageName: string;
  versionCode: string;
}

export default HuaweiStoreService;
