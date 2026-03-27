import db from '../config/database';
import XiaomiStoreService from './XiaomiStoreService';
import OppoStoreService from './OppoStoreService';
import StoreAssetService from './StoreAssetService';
import HuaweiStoreService from './HuaweiStoreService';
import VivoStoreService from './VivoStoreService';
import syncVersionStatus from './VersionStatusService';

const RUNNING_RELEASES = new Set<number>();

export class ReleaseExecutionService {
  private readonly xiaomiStoreService = new XiaomiStoreService();
  private readonly oppoStoreService = new OppoStoreService();
  private readonly huaweiStoreService = new HuaweiStoreService();
  private readonly vivoStoreService = new VivoStoreService();
  private readonly assetService = new StoreAssetService();

  enqueue(releaseId: number) {
    setTimeout(() => {
      void this.execute(releaseId);
    }, 0);
  }

  async resumeIncompleteReleases() {
    const releases = await db('releases')
      .whereIn('status', ['pending', 'uploading'])
      .select('id');

    releases.forEach((release: any) => this.enqueue(release.id));
  }

  async refresh(releaseId: number) {
    const release = await this.loadRelease(releaseId);
    if (!release) {
      throw new Error('发布记录不存在');
    }

    if (release.store_code === 'oppo') {
      await this.refreshOppoRelease(release);
      return;
    }

    if (release.store_code === 'xiaomi') {
      await this.refreshXiaomiRelease(release);
      return;
    }

    if (release.store_code === 'huawei') {
      await this.refreshHuaweiRelease(release);
      return;
    }

    if (release.store_code === 'vivo') {
      await this.refreshVivoRelease(release);
      return;
    }

    throw new Error('当前商店暂未实现状态刷新');
  }

  async execute(releaseId: number) {
    if (RUNNING_RELEASES.has(releaseId)) {
      return;
    }

    RUNNING_RELEASES.add(releaseId);

    try {
      const release = await this.loadRelease(releaseId);
      if (!release) {
        return;
      }

      if (['published', 'failed', 'rejected', 'approved', 'cancelled'].includes(release.status)) {
        return;
      }

      await this.updateRelease(releaseId, {
        status: 'uploading',
        progress: 10,
        current_step: '准备发布上下文',
        error_message: null,
      });
      await this.log(releaseId, 'prepare', 'info', '开始准备发布上下文');

      const [app, version, developer, config, assets] = await Promise.all([
        db('apps').where({ id: release.app_id }).first(),
        db('versions').where({ id: release.version_id }).first(),
        db('developers').where({ id: release.developer_id }).first(),
        db('store_app_configs').where({ app_id: release.app_id, store_id: release.store_id }).first(),
        this.assetService.collectPublishAssets(release.app_id),
      ]);

      if (!app || !version) {
        throw new Error('应用或版本不存在');
      }

      if (!version.apk_path_64 && !version.apk_path) {
        throw new Error('当前版本未上传 APK 文件');
      }

      await this.log(
        releaseId,
        'prepare',
        'info',
        `上下文准备完成，目标商店：${release.store_name}，版本：v${version.version_name}`
      );

      if (release.store_code === 'xiaomi') {
        await this.publishToXiaomi(release, { app, version, developer, config, assets });
        return;
      }

      if (release.store_code === 'oppo') {
        await this.publishToOppo(release, { app, version, developer, config, assets });
        return;
      }

      if (release.store_code === 'huawei') {
        await this.publishToHuawei(release, { app, version, developer, config, assets });
        return;
      }

      if (release.store_code === 'vivo') {
        await this.publishToVivo(release, { app, version, developer, config, assets });
        return;
      }

      throw new Error(`暂未实现 ${release.store_name} 的真实发布对接`);
    } catch (error: any) {
      await this.updateRelease(releaseId, {
        status: 'failed',
        progress: 100,
        current_step: '发布失败',
        error_message: error.message,
      });
      await this.log(releaseId, 'failed', 'error', error.message, {
        stack: error.stack,
      });
      await this.upsertStoreStatusFromRelease(releaseId, {
        status: 'failed',
        review_notes: error.message,
      });
    } finally {
      RUNNING_RELEASES.delete(releaseId);
    }
  }

  private async publishToXiaomi(release: any, context: any) {
    await this.updateRelease(release.id, {
      progress: 30,
      current_step: '检查小米包名',
    });
    await this.log(release.id, 'xiaomi.query', 'info', '开始校验小米应用包名是否已创建');

    const queryResult = await this.xiaomiStoreService.queryPackageName(
      release.app_id,
      release.store_id,
      context.app.package_name
    );

    await this.log(release.id, 'xiaomi.query', 'info', queryResult.message || queryResult.error || '查询完成', queryResult.data);

    if (!queryResult.exists) {
      throw new Error('小米开放平台未找到该包名，请先在开发者后台手动创建应用');
    }

    await this.updateRelease(release.id, {
      progress: 60,
      current_step: '上传小米版本',
    });
    await this.log(release.id, 'xiaomi.push', 'info', '开始上传版本到小米应用商店');

    const result = await this.xiaomiStoreService.publishVersion({
      appId: release.app_id,
      storeId: release.store_id,
      app: context.app,
      developer: context.developer,
      version: context.version,
      config: context.config,
      assets: context.assets,
    });

    if (!result.success) {
      throw new Error(result.error || '小米发布失败');
    }

    await this.updateRelease(release.id, {
      status: 'reviewing',
      progress: 100,
      current_step: '小米已提交审核',
      store_response: JSON.stringify(result.data || {}),
      completed_at: new Date(),
    });
    await this.log(release.id, 'xiaomi.push', 'info', result.message || '小米发布成功，等待商店审核', result.data);

    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status: 'reviewing',
      publishedVersion: context.version.version_name,
      reviewNotes: '已提交到小米应用商店，平台暂不提供审核状态查询接口',
    });
  }

  private async publishToOppo(release: any, context: any) {
    await this.updateRelease(release.id, {
      progress: 35,
      current_step: '上传 OPPO 发布资源',
    });
    await this.log(release.id, 'oppo.upload', 'info', '开始上传 OPPO 所需文件并提交版本');

    const result = await this.oppoStoreService.publishVersion({
      appId: release.app_id,
      storeId: release.store_id,
      app: context.app,
      developer: context.developer,
      version: context.version,
      config: context.config,
      assets: context.assets,
    });

    await this.updateRelease(release.id, {
      status: 'submitted',
      progress: 70,
      current_step: '等待 OPPO 任务处理',
      store_response: JSON.stringify(result.response || {}),
      store_release_id: `${result.packageName}:${result.versionCode}`,
    });
    await this.log(release.id, 'oppo.submit', 'info', 'OPPO 已受理发布请求，开始轮询任务状态', {
      requestBody: result.requestBody,
      response: result.response,
    });

    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status: 'submitted',
      publishedVersion: context.version.version_name,
      reviewNotes: '已提交到 OPPO，等待任务处理',
    });

    await this.pollOppoTaskState(release, result.packageName, result.versionCode, context.version.version_name);
  }

  private async publishToHuawei(release: any, context: any) {
    await this.updateRelease(release.id, {
      progress: 40,
      current_step: '上传华为安装包',
    });
    await this.log(release.id, 'huawei.upload', 'info', '开始上传版本到华为 AppGallery Connect');

    const result = await this.huaweiStoreService.publishVersion({
      appId: release.app_id,
      storeId: release.store_id,
      app: context.app,
      developer: context.developer,
      version: context.version,
      config: context.config,
      assets: context.assets,
    });

    await this.updateRelease(release.id, {
      status: 'reviewing',
      progress: 100,
      current_step: '华为已提交审核',
      completed_at: new Date(),
      store_release_id: result.appId,
      store_response: JSON.stringify(result.response || {}),
    });
    await this.log(release.id, 'huawei.submit', 'info', '华为发布请求已提交，等待商店审核', {
      requestBody: result.requestBody,
      uploadResponse: result.uploadResponse,
      response: result.response,
    });

    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status: 'reviewing',
      publishedVersion: context.version.version_name,
      reviewNotes: '已提交到华为 AppGallery Connect，等待平台审核',
    });
  }

  private async publishToVivo(release: any, context: any) {
    await this.updateRelease(release.id, {
      progress: 40,
      current_step: '上传 vivo 发布资源',
    });
    await this.log(release.id, 'vivo.upload', 'info', '开始上传版本到 vivo 开放平台');

    const result = await this.vivoStoreService.publishVersion({
      appId: release.app_id,
      storeId: release.store_id,
      app: context.app,
      developer: context.developer,
      version: context.version,
      config: context.config,
      assets: context.assets,
    });

    await this.updateRelease(release.id, {
      status: 'reviewing',
      progress: 100,
      current_step: 'vivo 已提交审核',
      completed_at: new Date(),
      store_release_id: `${result.packageName}:${result.versionCode}`,
      store_response: JSON.stringify(result.response || {}),
    });
    await this.log(release.id, 'vivo.submit', 'info', 'vivo 已受理更新请求，等待商店审核', {
      requestBody: result.requestBody,
      response: result.response,
    });

    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status: 'reviewing',
      publishedVersion: context.version.version_name,
      reviewNotes: '已提交到 vivo 开放平台，等待平台审核',
    });
  }

  private async pollOppoTaskState(
    release: any,
    packageName: string,
    versionCode: string,
    versionName: string
  ) {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      await this.delay(15000);
      await this.log(release.id, 'oppo.poll', 'info', `第 ${attempt} 次查询 OPPO 任务状态`);

      try {
        const taskState = await this.oppoStoreService.queryTaskState(
          release.app_id,
          release.store_id,
          packageName,
          versionCode
        );

        await this.log(release.id, 'oppo.poll', 'info', '获取到 OPPO 任务状态', taskState);

        if (String(taskState.task_state) === '1') {
          await this.updateRelease(release.id, {
            status: 'submitted',
            progress: 80,
            current_step: 'OPPO 任务处理中',
            store_response: JSON.stringify({
              taskState,
              detail: null,
            }),
          });
          continue;
        }

        if (String(taskState.task_state) === '3') {
          throw new Error(taskState.err_msg || 'OPPO 处理失败');
        }

        if (String(taskState.task_state) === '2') {
          await this.finishOppoRelease(release, packageName, versionName, taskState);
          return;
        }
      } catch (error: any) {
        await this.updateRelease(release.id, {
          status: 'failed',
          progress: 100,
          current_step: 'OPPO 处理失败',
          error_message: error.message,
          completed_at: new Date(),
        });
        await this.log(release.id, 'oppo.poll', 'error', error.message);
        await this.upsertStoreStatus({
          appId: release.app_id,
          storeId: release.store_id,
          status: 'failed',
          publishedVersion: versionName,
          reviewNotes: error.message,
        });
        return;
      }
    }

    await this.updateRelease(release.id, {
      status: 'reviewing',
      progress: 90,
      current_step: '已提交 OPPO 审核',
    });
    await this.log(
      release.id,
      'oppo.poll',
      'info',
      '轮询超时，已保留为审核中状态，可稍后手动刷新结果'
    );
    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status: 'reviewing',
      publishedVersion: versionName,
      reviewNotes: 'OPPO 任务处理完成，等待商店审核',
    });
  }

  private async finishOppoRelease(
    release: any,
    packageName: string,
    versionName: string,
    taskState?: any
  ) {
    const detail = await this.oppoStoreService.queryAppDetail(release.app_id, release.store_id, packageName, false);
    const mappedStatus = this.mapOppoAuditStatus(detail);
    const reviewNotes = this.describeOppoReviewResult(detail, mappedStatus);

    await this.updateRelease(release.id, {
      status: mappedStatus.releaseStatus,
      progress: 100,
      current_step: `OPPO ${mappedStatus.label}`,
      completed_at: new Date(),
      error_message: mappedStatus.releaseStatus === 'rejected' ? reviewNotes : null,
      store_response: JSON.stringify({
        taskState: taskState || null,
        detail: detail || null,
      }),
    });

    await this.log(release.id, 'oppo.finish', 'info', `OPPO 状态：${mappedStatus.label}`, {
      taskState,
      detail,
    });
    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status: mappedStatus.storeStatus,
      publishedVersion: versionName,
      reviewNotes,
    });
  }

  private async refreshOppoRelease(release: any) {
    const version = await db('versions').where({ id: release.version_id }).first();
    if (!version) {
      throw new Error('版本不存在');
    }

    const taskState = await this.oppoStoreService.queryTaskState(
      release.app_id,
      release.store_id,
      release.package_name,
      String(version.version_code)
    );

    await this.log(release.id, 'oppo.refresh', 'info', '手动刷新 OPPO 任务状态', taskState);

    if (String(taskState.task_state) === '1') {
      await this.updateRelease(release.id, {
        status: 'submitted',
        current_step: 'OPPO 任务处理中',
        progress: Math.max(Number(release.progress || 0), 80),
        store_response: JSON.stringify({
          taskState,
          detail: null,
        }),
      });
      await this.upsertStoreStatus({
        appId: release.app_id,
        storeId: release.store_id,
        status: 'submitted',
        publishedVersion: version.version_name,
        reviewNotes: 'OPPO 文件处理任务执行中，等待进入审核阶段',
      });
      return;
    }

    if (String(taskState.task_state) === '3') {
      await this.updateRelease(release.id, {
        status: 'failed',
        current_step: 'OPPO 处理失败',
        progress: 100,
        error_message: taskState.err_msg || 'OPPO 处理失败',
        completed_at: new Date(),
        store_response: JSON.stringify({
          taskState,
          detail: null,
        }),
      });
      await this.upsertStoreStatus({
        appId: release.app_id,
        storeId: release.store_id,
        status: 'failed',
        publishedVersion: version.version_name,
        reviewNotes: taskState.err_msg || 'OPPO 处理失败',
      });
      return;
    }

    await this.finishOppoRelease(release, release.package_name, version.version_name, taskState);
  }

  private async refreshXiaomiRelease(release: any) {
    const version = await db('versions').where({ id: release.version_id }).first();
    if (!version) {
      throw new Error('版本不存在');
    }

    await this.log(release.id, 'xiaomi.refresh', 'info', '开始通过小米应用包查询接口刷新版本状态');

    const queryResult = await this.xiaomiStoreService.queryPackageName(
      release.app_id,
      release.store_id,
      release.package_name
    );

    await this.log(
      release.id,
      'xiaomi.refresh',
      queryResult.exists ? 'info' : 'warn',
      queryResult.message || queryResult.error || '小米状态刷新完成',
      queryResult.data
    );

    if (!queryResult.exists) {
      await this.updateRelease(release.id, {
        status: 'failed',
        current_step: '小米未查询到应用包',
        progress: 100,
        error_message: queryResult.error || '小米开放平台未查询到该包名',
        completed_at: new Date(),
        store_response: JSON.stringify(queryResult.data || {}),
      });
      await this.upsertStoreStatus({
        appId: release.app_id,
        storeId: release.store_id,
        status: 'failed',
        publishedVersion: version.version_name,
        reviewNotes: queryResult.error || '小米开放平台未查询到该包名',
      });
      return;
    }

    const targetVersionCode = Number(version.version_code);
    const packageInfo = queryResult.packageInfo || queryResult.data?.packageInfo || {};
    const remoteVersionCode = Number(packageInfo.versionCode);
    const onlineVersionCode = Number(packageInfo.onlineVersionCode);
    const remoteVersionName = packageInfo.versionName ? String(packageInfo.versionName) : '';
    const hasRemoteVersion = Number.isFinite(remoteVersionCode);
    const hasOnlineVersion = Number.isFinite(onlineVersionCode);

    let status = 'submitted';
    let progress = 80;
    let currentStep = '小米尚未返回目标版本';
    let reviewNotes =
      '小米官方未开放审核状态查询接口，当前只能结合包查询结果判断目标版本是否被商店接收。';

    if (Number.isFinite(targetVersionCode) && hasOnlineVersion && onlineVersionCode >= targetVersionCode) {
      status = 'published';
      progress = 100;
      currentStep = '小米版本已上线';
      reviewNotes = `小米包查询显示线上版本号已达到 ${onlineVersionCode}，目标版本 ${version.version_name}(${targetVersionCode}) 已上线，可视为终态。`;
    } else if (Number.isFinite(targetVersionCode) && hasRemoteVersion && remoteVersionCode >= targetVersionCode) {
      status = 'reviewing';
      progress = 95;
      currentStep = '小米已接收目标版本';
      reviewNotes =
        `小米包查询显示最新版本号 ${remoteVersionCode}` +
        (hasOnlineVersion ? `，线上版本号 ${onlineVersionCode}` : '') +
        `。目标版本 ${version.version_name}(${targetVersionCode}) 已被小米记录，但线上版本仍未切换到该版本，当前按“审核中 / 待上线”处理，暂不收口终态。`;
    } else if (hasRemoteVersion) {
      currentStep = '小米仍返回旧版本';
      reviewNotes =
        `小米包查询当前仍返回旧版本 ${remoteVersionCode}` +
        (remoteVersionName ? `（${remoteVersionName}）` : '') +
        (hasOnlineVersion ? `，线上版本号为 ${onlineVersionCode}` : '') +
        `。目标版本 ${version.version_name}(${targetVersionCode}) 尚未出现在官方查询结果中，通常表示商店还没接收到新版本，或者仍在处理队列中，暂不收口终态。`;
    }

    await this.updateRelease(release.id, {
      status,
      current_step: currentStep,
      progress,
      error_message: null,
      completed_at: status === 'published' ? new Date() : release.completed_at,
      store_response: JSON.stringify(queryResult.data || {}),
    });
    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status,
      publishedVersion: version.version_name,
      reviewNotes,
    });
  }

  private async refreshHuaweiRelease(release: any) {
    const version = await db('versions').where({ id: release.version_id }).first();
    if (!version) {
      throw new Error('版本不存在');
    }

    await this.log(release.id, 'huawei.refresh', 'info', '开始通过华为应用信息接口刷新版本状态');
    const result = await this.huaweiStoreService.queryAppInfo(release.app_id, release.store_id, release.package_name);
    const appInfo = result.appInfo || {};

    const targetVersionCode = Number(version.version_code);
    const targetVersionName = String(version.version_name || '');
    const remoteVersionCode = Number(appInfo.versionCode);
    const onShelfVersionCode = Number(appInfo.onShelfVersionCode);
    const remoteVersionName = String(appInfo.versionNumber || '');
    const onShelfVersionName = String(appInfo.onShelfVersionNumber || '');
    const releaseState = appInfo.releaseState;
    const hasRemoteVersion = Number.isFinite(remoteVersionCode);
    const hasOnShelfVersion = Number.isFinite(onShelfVersionCode);

    let status = 'submitted';
    let progress = 80;
    let currentStep = '华为仍返回旧版本';
    let reviewNotes =
      `华为应用信息接口返回 releaseState=${releaseState ?? '-'}（${this.describeHuaweiReleaseState(releaseState)}）` +
      (hasRemoteVersion ? `，最新版本 ${remoteVersionName || remoteVersionCode}(${remoteVersionCode})` : '') +
      (hasOnShelfVersion ? `，线上版本 ${onShelfVersionName || onShelfVersionCode}(${onShelfVersionCode})` : '') +
      '。';

    if (Number.isFinite(targetVersionCode) && hasOnShelfVersion && onShelfVersionCode >= targetVersionCode) {
      status = 'published';
      progress = 100;
      currentStep = '华为版本已上线';
      reviewNotes += ` 目标版本 ${targetVersionName}(${targetVersionCode}) 已达到线上版本，可视为终态。`;
    } else if (Number.isFinite(targetVersionCode) && hasRemoteVersion && remoteVersionCode >= targetVersionCode) {
      status = 'reviewing';
      progress = 95;
      currentStep = `华为已接收目标版本（releaseState=${releaseState ?? '-'})`;
      reviewNotes += ` 目标版本 ${targetVersionName}(${targetVersionCode}) 已被华为记录，但线上版本仍未切换到该版本，当前按“审核中 / 待上线”处理，暂不收口终态。`;
    } else {
      reviewNotes += ` 目标版本 ${targetVersionName}(${targetVersionCode}) 暂未出现在华为返回的最新版本信息中，说明华为当前仍只识别到旧版本，暂不收口终态。`;
    }

    await this.updateRelease(release.id, {
      status,
      current_step: currentStep,
      progress,
      error_message: null,
      completed_at: status === 'published' ? new Date() : release.completed_at,
      store_response: JSON.stringify(result.response || {}),
    });
    await this.log(release.id, 'huawei.refresh', 'info', currentStep, result.response);
    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status,
      publishedVersion: version.version_name,
      reviewNotes,
    });
  }

  private async refreshVivoRelease(release: any) {
    const version = await db('versions').where({ id: release.version_id }).first();
    if (!version) {
      throw new Error('版本不存在');
    }

    await this.log(release.id, 'vivo.refresh', 'info', '开始通过 vivo 应用详情接口刷新版本状态');
    const detail = await this.vivoStoreService.queryAppDetail(release.app_id, release.store_id, release.package_name);

    if (!detail) {
      throw new Error('vivo 开放平台未返回应用详情');
    }

    const targetVersionCode = Number(version.version_code);
    const targetVersionName = String(version.version_name || '');
    const remoteVersionCode = Number(detail.versionCode);
    const remoteVersionName = String(detail.versionName || '');
    const statusCode = detail.status;
    const saleStatus = detail.saleStatus;
    const hasRemoteVersion = Number.isFinite(remoteVersionCode);

    let status = 'submitted';
    let progress = 80;
    let currentStep = 'vivo 仍在处理目标版本';
    let reviewNotes =
      `vivo 应用详情接口返回 status=${statusCode ?? '-'}（${this.describeVivoWorkflowStatus(statusCode)}）` +
      `，saleStatus=${saleStatus ?? '-'}（${this.describeVivoSaleStatus(saleStatus)}）` +
      (hasRemoteVersion ? `，最新版本 ${remoteVersionName || remoteVersionCode}(${remoteVersionCode})` : '') +
      '。';

    if (Number.isFinite(targetVersionCode) && hasRemoteVersion && remoteVersionCode >= targetVersionCode) {
      if (String(saleStatus ?? '') === '1') {
        status = 'published';
        progress = 100;
        currentStep = 'vivo 版本已上线';
        reviewNotes += ` 目标版本 ${targetVersionName}(${targetVersionCode}) 已处于上架状态，可视为终态。`;
      } else {
        status = 'reviewing';
        progress = 95;
        currentStep = 'vivo 已记录目标版本（待审核 / 待上架）';
        reviewNotes += ` 目标版本 ${targetVersionName}(${targetVersionCode}) 已被 vivo 记录，但 saleStatus=${saleStatus ?? '-'} 表示当前仍未上架，因此按“审核中 / 待上架”处理，暂不收口终态。`;
      }
    } else {
      reviewNotes += ` 目标版本 ${targetVersionName}(${targetVersionCode}) 暂未出现在 vivo 返回的最新版本信息中，暂不收口终态。`;
    }

    await this.updateRelease(release.id, {
      status,
      current_step: currentStep,
      progress,
      error_message: null,
      completed_at: status === 'published' ? new Date() : release.completed_at,
      store_response: JSON.stringify(detail || {}),
    });
    await this.log(release.id, 'vivo.refresh', 'info', currentStep, detail);
    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status,
      publishedVersion: version.version_name,
      reviewNotes,
    });
  }

  private mapOppoAuditStatus(detail: any) {
    const auditStatus = String(detail?.audit_status ?? '');
    const auditStatusName = String(detail?.audit_status_name ?? '');
    const onlineState = String(detail?.state ?? detail?.online_state ?? '');
    const refuseReason = String(detail?.refuse_reason ?? '');

    if (refuseReason.includes('撤销审核') || refuseReason.includes('主动撤回')) {
      return {
        releaseStatus: 'cancelled',
        storeStatus: 'cancelled',
        label: '已撤回审核',
      };
    }

    if (auditStatusName.includes('上线') || onlineState === '1' || auditStatus === '111') {
      return {
        releaseStatus: 'published',
        storeStatus: 'published',
        label: '已上线',
      };
    }

    if (auditStatus === '444' || auditStatus === '3' || auditStatus === '5') {
      return {
        releaseStatus: 'rejected',
        storeStatus: 'rejected',
        label: '审核未通过',
      };
    }

    if (auditStatus === '2' || auditStatus === '6') {
      return {
        releaseStatus: 'approved',
        storeStatus: 'approved',
        label: '审核通过',
      };
    }

    return {
      releaseStatus: 'reviewing',
      storeStatus: 'reviewing',
      label: auditStatusName || '审核中',
    };
  }

  private async loadRelease(releaseId: number) {
    return db('releases')
      .join('stores', 'releases.store_id', 'stores.id')
      .join('apps', 'releases.app_id', 'apps.id')
      .select(
        'releases.*',
        'stores.name as store_name',
        'stores.code as store_code',
        'apps.package_name',
        'apps.developer_id'
      )
      .where('releases.id', releaseId)
      .first();
  }

  private async updateRelease(releaseId: number, patch: Record<string, any>) {
    await db('releases')
      .where({ id: releaseId })
      .update({
        ...patch,
        updated_at: db.fn.now(),
      });

    if (patch.status !== undefined) {
      const release = await db('releases').where({ id: releaseId }).first();
      if (release?.version_id) {
        await syncVersionStatus(Number(release.version_id));
      }
    }
  }

  private async log(releaseId: number, step: string, logLevel: string, message: string, rawData?: any) {
    await db('release_logs').insert({
      release_id: releaseId,
      step,
      log_level: logLevel,
      message,
      raw_data: rawData ? JSON.stringify(rawData) : null,
    });
  }

  private async upsertStoreStatusFromRelease(
    releaseId: number,
    patch: { status: string; review_notes?: string | null }
  ) {
    const release = await db('releases').where({ id: releaseId }).first();
    const version = release ? await db('versions').where({ id: release.version_id }).first() : null;

    if (!release) {
      return;
    }

    await this.upsertStoreStatus({
      appId: release.app_id,
      storeId: release.store_id,
      status: patch.status,
      publishedVersion: version?.version_name,
      reviewNotes: patch.review_notes,
    });
  }

  private async upsertStoreStatus(params: {
    appId: number;
    storeId: number;
    status: string;
    publishedVersion?: string;
    reviewNotes?: string | null;
  }) {
    const exists = await db('app_store_status')
      .where({
        app_id: params.appId,
        store_id: params.storeId,
      })
      .first();

    const patch = {
      status: params.status,
      published_version: params.publishedVersion,
      review_notes: params.reviewNotes,
      last_synced_at: new Date(),
      updated_at: db.fn.now(),
    };

    if (exists) {
      await db('app_store_status')
        .where({
          app_id: params.appId,
          store_id: params.storeId,
        })
        .update(patch);
      return;
    }

    await db('app_store_status').insert({
      app_id: params.appId,
      store_id: params.storeId,
      ...patch,
    });
  }

  private delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private describeVivoSaleStatus(value: unknown) {
    const normalized = String(value ?? '');
    if (normalized === '1') {
      return '已上架';
    }
    if (normalized === '0') {
      return '未上架';
    }
    return '未知';
  }

  private describeVivoWorkflowStatus(value: unknown) {
    const normalized = String(value ?? '');

    if (normalized === '2') {
      return '平台已记录目标版本，通常表示已进入审核或待发布流程，需继续结合上架状态判断';
    }

    if (normalized === '5') {
      return '平台处理中，需继续结合版本号和上架状态判断';
    }

    if (!normalized) {
      return '平台未返回明确流程状态，需结合版本号和上架状态判断';
    }

    return '平台返回的原始流程状态码，官方未公开明确释义，需结合版本号和上架状态判断';
  }

  private describeHuaweiReleaseState(value: unknown) {
    const normalized = String(value ?? '');

    if (normalized === '0') {
      return '华为已正常返回应用信息，但单看该状态码不足以判断审核结果，仍需结合版本号判断';
    }

    if (!normalized) {
      return '华为未返回明确状态码，需结合版本号判断';
    }

    return '华为返回的原始状态码，仍需结合版本号判断';
  }

  private describeOppoReviewResult(detail: any, mappedStatus: { releaseStatus: string; label: string }) {
    const auditStatusName = String(detail?.audit_status_name ?? '').trim();
    const refuseReason = String(detail?.refuse_reason ?? '').trim();

    if (mappedStatus.releaseStatus === 'cancelled') {
      return refuseReason
        ? `OPPO 返回“${refuseReason}”，说明这次提审已被主动撤回，可视为终态。`
        : 'OPPO 已确认本次提审被撤回，可视为终态。';
    }

    if (mappedStatus.releaseStatus === 'rejected') {
      return refuseReason
        ? `OPPO 审核未通过：${refuseReason}`
        : `OPPO 当前状态为“${auditStatusName || mappedStatus.label}”，可视为终态。`;
    }

    if (mappedStatus.releaseStatus === 'published') {
      return `OPPO 当前状态为“${auditStatusName || mappedStatus.label}”，目标版本已上线，可视为终态。`;
    }

    if (mappedStatus.releaseStatus === 'approved') {
      return `OPPO 当前状态为“${auditStatusName || mappedStatus.label}”，表示审核已通过，后续是否立刻上线仍取决于商店发布节奏。`;
    }

    return auditStatusName || 'OPPO 任务处理成功';
  }
}

export default ReleaseExecutionService;
