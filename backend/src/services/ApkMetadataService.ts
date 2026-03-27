export interface ApkMetadata {
  packageName: string;
  versionName: string;
  versionCode: number;
}

export class ApkMetadataService {
  async parse(filePath: string): Promise<ApkMetadata> {
    // The package does not ship TS types, so we load it lazily at runtime.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const AppInfoParser = require('app-info-parser');
    const parser = new AppInfoParser(filePath);
    const info = await parser.parse();

    const packageName = String(info.packageName || info.package || '').trim();
    const versionName = String(info.versionName || '').trim();
    const versionCode = Number(info.versionCode);

    if (!packageName || !versionName || !Number.isFinite(versionCode)) {
      throw new Error('无法从 APK 解析有效的包名或版本信息');
    }

    return {
      packageName,
      versionName,
      versionCode,
    };
  }
}

export default ApkMetadataService;
