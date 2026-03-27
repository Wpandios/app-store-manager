import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import crypto from 'crypto';
import type { AssetFile } from './StoreAssetService';

type StoreCode = 'oppo' | 'vivo';
type ScreenshotKind = 'phone' | 'tablet';

interface ScreenshotSpec {
  width: number;
  height: number;
  maxBytes: number;
}

const STORE_SCREENSHOT_SPECS: Record<StoreCode, Record<ScreenshotKind, ScreenshotSpec>> = {
  oppo: {
    phone: {
      width: 1080,
      height: 1920,
      maxBytes: 1024 * 1024,
    },
    tablet: {
      width: 1915,
      height: 1080,
      maxBytes: 1024 * 1024,
    },
  },
  vivo: {
    phone: {
      width: 1080,
      height: 1920,
      maxBytes: 2 * 1024 * 1024,
    },
    tablet: {
      width: 1915,
      height: 1080,
      maxBytes: 2 * 1024 * 1024,
    },
  },
};

const JPEG_QUALITIES = [90, 84, 78, 72, 66, 60];

export class ScreenshotVariantService {
  private readonly uploadsRoot = path.resolve(__dirname, '../../../uploads');
  private readonly screenshotsRoot = path.join(this.uploadsRoot, 'screenshots');
  private readonly generatedRoot = path.join(this.screenshotsRoot, 'generated');

  async ensureStoreVariant(
    appId: number,
    sourceRelativePath: string,
    storeCode: StoreCode,
    kind: ScreenshotKind,
    index: number
  ): Promise<AssetFile> {
    await this.ensureDirectories();
    const spec = STORE_SCREENSHOT_SPECS[storeCode][kind];
    const sourceAsset = await this.resolveAsset(sourceRelativePath);
    const outputPath = path.join(
      this.generatedRoot,
      `app_${appId}_${storeCode}_${kind}_${index}.jpg`
    );

    const shouldRegenerate = await this.shouldRegenerate(outputPath, sourceAsset.absolutePath);
    if (shouldRegenerate) {
      const buffer = await this.renderScreenshot(sourceAsset.absolutePath, spec);
      await fs.promises.writeFile(outputPath, buffer);
    }

    return this.toAssetFile(outputPath);
  }

  private async renderScreenshot(sourcePath: string, spec: ScreenshotSpec) {
    let bestBuffer: Buffer | null = null;
    const foreground = await sharp(sourcePath)
      .resize(spec.width, spec.height, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
        withoutEnlargement: false,
      })
      .png()
      .toBuffer();

    for (const quality of JPEG_QUALITIES) {
      const background = await sharp(sourcePath)
        .resize(spec.width, spec.height, {
          fit: 'cover',
          position: 'centre',
          withoutEnlargement: false,
        })
        .blur(20)
        .modulate({ brightness: 0.82, saturation: 1.05 })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();

      const buffer = await sharp(background)
        .composite([{ input: foreground, gravity: 'center' }])
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();

      bestBuffer = buffer;
      if (buffer.byteLength <= spec.maxBytes) {
        return buffer;
      }
    }

    throw new Error(
      `截图处理后仍超过限制：${Math.ceil((bestBuffer?.byteLength || 0) / 1024)}KB，请上传更简洁的截图原图`
    );
  }

  private async resolveAsset(relativePath: string) {
    const cleanPath = relativePath.replace(/^\/+/, '');
    const absolutePath = path.join(this.uploadsRoot, cleanPath.replace(/^uploads\//, ''));
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`截图文件不存在: ${relativePath}`);
    }
    return this.toAssetFile(absolutePath);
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

  private async ensureDirectories() {
    await fs.promises.mkdir(this.screenshotsRoot, { recursive: true });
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

export default ScreenshotVariantService;
