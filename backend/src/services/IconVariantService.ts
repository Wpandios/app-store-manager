import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import crypto from 'crypto';
import type { AssetFile } from './StoreAssetService';

type StoreCode = 'xiaomi' | 'oppo' | 'vivo';

interface IconSpec {
  sizes: number[];
  maxBytes?: number;
  background?: sharp.Color;
}

const MASTER_ICON_SPEC: IconSpec = {
  sizes: [1024],
  maxBytes: 2 * 1024 * 1024,
};

const STORE_ICON_SPECS: Record<StoreCode, IconSpec> = {
  xiaomi: {
    sizes: [512],
    maxBytes: 1024 * 1024,
  },
  oppo: {
    sizes: [512],
    maxBytes: 1024 * 1024,
  },
  vivo: {
    sizes: [512, 384, 256],
    maxBytes: 50 * 1024,
    background: { r: 255, g: 255, b: 255, alpha: 1 },
  },
};

const PNG_ATTEMPTS = [
  { palette: false, compressionLevel: 9, effort: 10 },
  { palette: true, quality: 90, colors: 256, compressionLevel: 9, effort: 10 },
  { palette: true, quality: 80, colors: 128, compressionLevel: 9, effort: 10 },
  { palette: true, quality: 70, colors: 64, compressionLevel: 9, effort: 10 },
];

export class IconVariantService {
  private readonly uploadsRoot = path.resolve(__dirname, '../../../uploads');
  private readonly iconsRoot = path.join(this.uploadsRoot, 'icons');
  private readonly generatedRoot = path.join(this.iconsRoot, 'generated');

  async createMasterIcon(sourcePath: string, appId: number): Promise<AssetFile> {
    await this.ensureDirectories();
    await this.validateSource(sourcePath);

    const outputPath = path.join(this.iconsRoot, `app_${appId}_master.png`);
    const buffer = await this.renderIcon(sourcePath, MASTER_ICON_SPEC);

    await fs.promises.writeFile(outputPath, buffer);
    await fs.promises.rm(sourcePath, { force: true });

    return this.toAssetFile(outputPath);
  }

  async ensureStoreVariant(appId: number, masterRelativePath: string, storeCode: StoreCode): Promise<AssetFile> {
    await this.ensureDirectories();
    const spec = STORE_ICON_SPECS[storeCode];
    const masterAsset = await this.resolveAsset(masterRelativePath);
    const outputPath = path.join(this.generatedRoot, `app_${appId}_${storeCode}.png`);

    const shouldRegenerate = await this.shouldRegenerate(outputPath, masterAsset.absolutePath);
    if (shouldRegenerate) {
      const buffer = await this.renderIcon(masterAsset.absolutePath, spec);
      await fs.promises.writeFile(outputPath, buffer);
    }

    return this.toAssetFile(outputPath);
  }

  private async shouldRegenerate(outputPath: string, sourcePath: string) {
    if (!fs.existsSync(outputPath)) {
      return true;
    }

    const [outputStat, sourceStat] = await Promise.all([
      fs.promises.stat(outputPath),
      fs.promises.stat(sourcePath),
    ]);

    return outputStat.mtimeMs < sourceStat.mtimeMs;
  }

  private async renderIcon(sourcePath: string, spec: IconSpec) {
    let bestBuffer: Buffer | null = null;

    for (const size of spec.sizes) {
      for (const attempt of PNG_ATTEMPTS) {
        const buffer = await sharp(sourcePath)
          .resize(size, size, {
            fit: 'contain',
            background: spec.background || { r: 0, g: 0, b: 0, alpha: 0 },
            withoutEnlargement: false,
          })
          .png(attempt as sharp.PngOptions)
          .toBuffer();

        bestBuffer = buffer;
        if (!spec.maxBytes || buffer.byteLength <= spec.maxBytes) {
          return buffer;
        }
      }
    }

    throw new Error(
      `图标处理后仍超过限制：${Math.ceil((bestBuffer?.byteLength || 0) / 1024)}KB，请上传更简洁的 PNG 图标`
    );
  }

  private async validateSource(sourcePath: string) {
    const metadata = await sharp(sourcePath).metadata();
    if (!metadata.width || !metadata.height) {
      throw new Error('无法识别图标尺寸，请上传有效的 PNG/JPG/WebP 图片');
    }

    if (Math.min(metadata.width, metadata.height) < 512) {
      throw new Error('图标原图至少需要 512x512，建议上传 1024x1024 PNG');
    }
  }

  private async resolveAsset(relativePath: string) {
    const cleanPath = relativePath.replace(/^\/+/, '');
    const absolutePath = path.join(this.uploadsRoot, cleanPath.replace(/^uploads\//, ''));
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`图标文件不存在: ${relativePath}`);
    }
    return this.toAssetFile(absolutePath);
  }

  private async ensureDirectories() {
    await fs.promises.mkdir(this.iconsRoot, { recursive: true });
    await fs.promises.mkdir(this.generatedRoot, { recursive: true });
  }

  private async toAssetFile(absolutePath: string): Promise<AssetFile> {
    const stat = await fs.promises.stat(absolutePath);
    const relativePath = `/${path.relative(this.uploadsRoot, absolutePath).replace(/\\/g, '/')}`;
    const fileBuffer = await fs.promises.readFile(absolutePath);

    return {
      fileName: path.basename(absolutePath),
      absolutePath,
      relativePath: `/uploads${relativePath}`,
      md5: crypto.createHash('md5').update(fileBuffer).digest('hex'),
      size: stat.size,
    };
  }
}

export default IconVariantService;
