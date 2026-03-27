import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import db from '../config/database';

export interface PublishAssetCollection {
  icon?: AssetFile;
  phoneScreenshots: AssetFile[];
  tabletScreenshots: AssetFile[];
  oppoCopyright?: AssetFile;
  vivoCopyrights: AssetFile[];
}

export interface AssetFile {
  id?: number;
  fileName: string;
  absolutePath: string;
  relativePath: string;
  md5: string;
  size: number;
}

export class StoreAssetService {
  private readonly uploadsRoot = path.resolve(__dirname, '../../../uploads');

  async collectPublishAssets(appId: number): Promise<PublishAssetCollection> {
    const [app, screenshots] = await Promise.all([
      db('apps').where({ id: appId }).first(),
      db('app_assets')
        .where({ app_id: appId })
        .whereIn('asset_type', ['screenshot_phone', 'screenshot_tablet', 'oppo_copyright', 'vivo_copyright'])
        .orderBy(['asset_type', 'sort_order', 'id']),
    ]);

    const oppoCopyrightRow = screenshots
      .filter((item: any) => item.asset_type === 'oppo_copyright')
      .slice(-1)[0];

    return {
      icon: app?.icon_path ? await this.resolveAssetPath(app.icon_path) : undefined,
      phoneScreenshots: await this.resolveAssetRows(
        screenshots.filter((item: any) => item.asset_type === 'screenshot_phone')
      ),
      tabletScreenshots: await this.resolveAssetRows(
        screenshots.filter((item: any) => item.asset_type === 'screenshot_tablet')
      ),
      oppoCopyright: oppoCopyrightRow
        ? await this.resolveAssetPath(oppoCopyrightRow.file_path)
        : undefined,
      vivoCopyrights: await this.resolveAssetRows(
        screenshots.filter((item: any) => item.asset_type === 'vivo_copyright')
      ),
    };
  }

  async resolveAssetPath(uploadRelativePath: string): Promise<AssetFile> {
    const relativePath = uploadRelativePath.replace(/^\/+/, '');
    const absolutePath = path.join(this.uploadsRoot, relativePath.replace(/^uploads\//, ''));

    if (!fs.existsSync(absolutePath)) {
      throw new Error(`资源文件不存在: ${uploadRelativePath}`);
    }

    const size = fs.statSync(absolutePath).size;
    const md5 = await this.calculateFileMd5(absolutePath);

    return {
      fileName: path.basename(absolutePath),
      absolutePath,
      relativePath: uploadRelativePath,
      md5,
      size,
    };
  }

  private async resolveAssetRows(rows: any[]): Promise<AssetFile[]> {
    const assets: AssetFile[] = [];

    for (const row of rows) {
      assets.push({
        id: row.id,
        ...(await this.resolveAssetPath(row.file_path)),
      });
    }

    return assets;
  }

  private async calculateFileMd5(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('md5');
      const stream = fs.createReadStream(filePath);

      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }
}

export default StoreAssetService;
