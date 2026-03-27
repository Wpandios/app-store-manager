import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import multer from 'multer';
import fs from 'fs';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { initDatabase } from './database/init';
import db from './config/database';
import ReleaseExecutionService from './services/ReleaseExecutionService';
import IconVariantService from './services/IconVariantService';
import ApkMetadataService from './services/ApkMetadataService';
import syncVersionStatus from './services/VersionStatusService';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'app_store_manager_secret_2026';
const releaseExecutionService = new ReleaseExecutionService();
const iconVariantService = new IconVariantService();
const apkMetadataService = new ApkMetadataService();

// ─────────────────── 中间件 ───────────────────
app.use(cors({ origin: '*', credentials: true }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(morgan('dev'));

// 静态资源目录
const uploadsDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
['apks', 'icons', 'screenshots'].forEach(d => {
  const p = path.join(uploadsDir, d);
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
});
app.use('/uploads', express.static(uploadsDir));

// ─────────────────── 文件上传配置 ───────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    let subDir = 'screenshots';
    if (ext === '.apk') subDir = 'apks';
    else if (file.fieldname === 'icon') subDir = 'icons';
    cb(null, path.join(uploadsDir, subDir));
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    cb(null, `${timestamp}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 2 * 1024 * 1024 * 1024 } }); // 2GB

// ─────────────────── JWT 中间件 ───────────────────
const authMiddleware = (req: any, res: any, next: any) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: '未授权' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Token无效或已过期' });
  }
};

// 统一响应
const ok = (res: any, data: any, message = 'success') => res.json({ success: true, message, data });
const err = (res: any, message: string, status = 400) => res.status(status).json({ success: false, message });

const normalizeStoreStatus = (row: any) => ({
  ...row,
  current_version: row.current_version || row.published_version || null,
  last_sync_at: row.last_sync_at || row.last_synced_at || null,
  store_status: row.store_status || row.status || null,
});

// ─────────────────── 健康检查 ───────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString(), service: 'app-store-manager' });
});

// ─────────────────── AUTH ───────────────────
app.post('/api/v1/auth/register', async (req, res) => {
  try {
    const { username, email, password, role = 'developer' } = req.body;
    if (!username || !email || !password) return err(res, '用户名、邮箱和密码必填');
    const exists = await db('users').where('email', email).orWhere('username', username).first();
    if (exists) return err(res, '用户名或邮箱已存在');
    const hash = await bcrypt.hash(password, 10);
    const [id] = await db('users').insert({ username, email, password_hash: hash, role });
    const user = await db('users').where('id', id).first();
    const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    ok(res, { token, user: { id: user.id, username, email, role: user.role } }, '注册成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.post('/api/v1/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return err(res, '邮箱和密码必填');
    const user = await db('users').where('email', email).orWhere('username', email).first();
    if (!user) return err(res, '用户不存在', 404);
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return err(res, '密码错误');
    const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    ok(res, { token, user: { id: user.id, username: user.username, email: user.email, role: user.role } }, '登录成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.get('/api/v1/auth/me', authMiddleware, async (req: any, res) => {
  try {
    const user = await db('users').where('id', req.user.id).first();
    if (!user) return err(res, '用户不存在', 404);
    ok(res, { id: user.id, username: user.username, email: user.email, role: user.role });
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 商店 ───────────────────
app.get('/api/v1/stores', authMiddleware, async (req, res) => {
  try {
    const stores = await db('stores').orderBy('id');
    ok(res, stores);
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 开发者/公司 ───────────────────
app.get('/api/v1/developers', authMiddleware, async (req, res) => {
  try {
    const list = await db('developers').orderBy('created_at', 'desc');
    ok(res, list);
  } catch (e: any) { err(res, e.message, 500); }
});

app.post('/api/v1/developers', authMiddleware, async (req: any, res) => {
  try {
    const { name, company_name, email, phone, website, business_license, legal_person, notes } = req.body;
    if (!name) return err(res, '名称必填');
    const [id] = await db('developers').insert({ name, company_name, email, phone, website, business_license, legal_person, notes, created_by: req.user.id });
    const row = await db('developers').where('id', id).first();
    ok(res, row, '创建成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.get('/api/v1/developers/:id', authMiddleware, async (req, res) => {
  try {
    const row = await db('developers').where('id', req.params.id).first();
    if (!row) return err(res, '不存在', 404);
    ok(res, row);
  } catch (e: any) { err(res, e.message, 500); }
});

app.put('/api/v1/developers/:id', authMiddleware, async (req, res) => {
  try {
    const { name, company_name, email, phone, website, business_license, legal_person, notes, status } = req.body;
    await db('developers').where('id', req.params.id).update({ name, company_name, email, phone, website, business_license, legal_person, notes, status, updated_at: db.fn.now() });
    const row = await db('developers').where('id', req.params.id).first();
    ok(res, row, '更新成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.delete('/api/v1/developers/:id', authMiddleware, async (req, res) => {
  try {
    await db('developers').where('id', req.params.id).delete();
    ok(res, null, '删除成功');
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 应用 ───────────────────
app.get('/api/v1/apps', authMiddleware, async (req, res) => {
  try {
    const { developer_id } = req.query;
    let query = db('apps')
      .leftJoin('developers', 'apps.developer_id', 'developers.id')
      .select('apps.*', 'developers.name as developer_name', 'developers.company_name')
      .orderBy('apps.created_at', 'desc');
    if (developer_id) query = query.where('apps.developer_id', developer_id);
    const list = await query;
    // 附带各商店状态
    for (const app of list) {
      const statuses = await db('app_store_status')
        .join('stores', 'app_store_status.store_id', 'stores.id')
        .where('app_store_status.app_id', app.id)
        .select('app_store_status.*', 'stores.name as store_name', 'stores.code as store_code');
      app.store_statuses = statuses.map(normalizeStoreStatus);
    }
    ok(res, list);
  } catch (e: any) { err(res, e.message, 500); }
});

app.post('/api/v1/apps', authMiddleware, async (req: any, res) => {
  try {
    const {
      developer_id,
      name,
      package_name,
      category,
      description,
      brief_description,
      website_url,
      support_url,
      privacy_policy_url,
      content_rating,
      has_advertising,
      has_in_app_purchases,
      device_compatibility,
      min_android_version,
      target_android_version,
      supports_64bit,
      review_login_type,
      review_account,
      review_password,
      review_phone_number,
      review_verification_code,
      review_login_path,
      review_notes,
    } = req.body;
    if (!developer_id || !name || !package_name) return err(res, 'developer_id、应用名称和包名必填');
    const exists = await db('apps').where('package_name', package_name).first();
    if (exists) return err(res, '包名已存在');
    const [id] = await db('apps').insert({
      developer_id,
      name,
      package_name,
      category,
      description,
      brief_description,
      website_url,
      support_url,
      privacy_policy_url,
      content_rating: content_rating || 'general',
      has_advertising: has_advertising ? 1 : 0,
      has_in_app_purchases: has_in_app_purchases ? 1 : 0,
      device_compatibility: device_compatibility || 'phone',
      min_android_version: min_android_version || 21,
      target_android_version: target_android_version || 34,
      supports_64bit: supports_64bit !== false ? 1 : 0,
      review_login_type: review_login_type || 1,
      review_account,
      review_password,
      review_phone_number,
      review_verification_code,
      review_login_path,
      review_notes,
    });
    const row = await db('apps').where('id', id).first();
    ok(res, row, '创建成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.get('/api/v1/apps/:id', authMiddleware, async (req, res) => {
  try {
    const app = await db('apps')
      .leftJoin('developers', 'apps.developer_id', 'developers.id')
      .where('apps.id', req.params.id)
      .select('apps.*', 'developers.name as developer_name', 'developers.company_name')
      .first();
    if (!app) return err(res, '应用不存在', 404);
    // 商店状态
    const statuses = await db('app_store_status')
      .join('stores', 'app_store_status.store_id', 'stores.id')
      .where('app_store_status.app_id', app.id)
      .select('app_store_status.*', 'stores.name as store_name', 'stores.code as store_code');
    app.store_statuses = statuses.map(normalizeStoreStatus);
    // 商店凭证（不返回密钥，只返回是否已配置）
    const creds = await db('store_credentials').where('app_id', app.id);
    app.store_credentials_summary = creds.map(c => ({
      store_id: c.store_id,
      huawei_configured: !!(c.huawei_client_id),
      xiaomi_configured: !!(c.xiaomi_username && c.xiaomi_private_key && c.xiaomi_public_key),
      oppo_configured: !!(c.oppo_client_id),
      vivo_configured: !!(c.vivo_app_key),
    }));
    // 最新版本
    app.latest_version = await db('versions').where('app_id', app.id).orderBy('id', 'desc').first();
    ok(res, app);
  } catch (e: any) { err(res, e.message, 500); }
});

app.put('/api/v1/apps/:id', authMiddleware, async (req, res) => {
  try {
    const fields = [
      'name',
      'category',
      'description',
      'brief_description',
      'website_url',
      'support_url',
      'privacy_policy_url',
      'content_rating',
      'has_advertising',
      'has_in_app_purchases',
      'device_compatibility',
      'min_android_version',
      'target_android_version',
      'supports_64bit',
      'review_login_type',
      'review_account',
      'review_password',
      'review_phone_number',
      'review_verification_code',
      'review_login_path',
      'review_notes',
      'status',
    ];
    const data: any = {};
    for (const f of fields) { if (req.body[f] !== undefined) data[f] = req.body[f]; }
    await db('apps').where('id', req.params.id).update({ ...data, updated_at: db.fn.now() });
    const row = await db('apps').where('id', req.params.id).first();
    ok(res, row, '更新成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.delete('/api/v1/apps/:id', authMiddleware, async (req, res) => {
  try {
    await db('apps').where('id', req.params.id).delete();
    ok(res, null, '删除成功');
  } catch (e: any) { err(res, e.message, 500); }
});

// 上传应用图标
app.post('/api/v1/apps/:id/icon', authMiddleware, upload.single('icon'), async (req: any, res) => {
  try {
    if (!req.file) return err(res, '请上传图标文件');
    const iconAsset = await iconVariantService.createMasterIcon(req.file.path, Number(req.params.id));
    await db('apps').where('id', req.params.id).update({ icon_path: iconAsset.relativePath, updated_at: db.fn.now() });
    ok(res, { icon_path: iconAsset.relativePath }, '图标上传成功，已自动生成标准图标');
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 版本 ───────────────────
app.get('/api/v1/apps/:appId/versions', authMiddleware, async (req, res) => {
  try {
    const list = await db('versions').where('app_id', req.params.appId).orderBy('id', 'desc');
    ok(res, list);
  } catch (e: any) { err(res, e.message, 500); }
});

app.post('/api/v1/apps/:appId/versions', authMiddleware, async (req, res) => {
  try {
    const { version_name, update_description } = req.body;
    if (!version_name) return err(res, '版本名必填');
    const normalizedUpdateDescription = String(update_description || '').trim();
    if (!normalizedUpdateDescription) {
      return err(res, '更新说明必填，小米与 OPPO 发布时必须提供');
    }
    // version_code 自动递增：取该应用最大 version_code + 1，默认从 1 开始
    const lastVersion = await db('versions').where('app_id', req.params.appId).orderBy('version_code', 'desc').first();
    const version_code = lastVersion ? Number(lastVersion.version_code) + 1 : 1;
    const [id] = await db('versions').insert({
      app_id: req.params.appId,
      version_name,
      version_code,
      update_description: normalizedUpdateDescription,
      status: 'draft',
    });
    const row = await db('versions').where('id', id).first();
    ok(res, row, '创建成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.put('/api/v1/versions/:versionId', authMiddleware, async (req, res) => {
  try {
    const version = await db('versions').where('id', req.params.versionId).first();
    if (!version) return err(res, '版本不存在', 404);
    if (version.status !== 'draft') {
      return err(res, '仅草稿版本支持修改更新说明和 APK，请基于当前版本新建草稿后再编辑');
    }

    const patch: Record<string, any> = {
      updated_at: db.fn.now(),
    };

    if (req.body.version_name !== undefined) {
      const versionName = String(req.body.version_name || '').trim();
      if (!versionName) return err(res, '版本名不能为空');
      patch.version_name = versionName;
    }

    if (req.body.update_description !== undefined) {
      const updateDescription = String(req.body.update_description || '').trim();
      if (!updateDescription) return err(res, '更新说明不能为空');
      patch.update_description = updateDescription;
    }

    if (Object.keys(patch).length === 1) {
      return err(res, '没有可更新的字段');
    }

    await db('versions').where('id', req.params.versionId).update(patch);
    const row = await db('versions').where('id', req.params.versionId).first();
    ok(res, row, '更新成功');
  } catch (e: any) { err(res, e.message, 500); }
});

// 上传 APK（64位包必传，32位包可选）
app.post('/api/v1/versions/:versionId/upload-apk', authMiddleware, upload.fields([{ name: 'apk', maxCount: 1 }, { name: 'apk_64', maxCount: 1 }]), async (req: any, res) => {
  try {
    const files = req.files as any;
    // 校验：至少要有 apk_64（64位包）
    if (!files || (!files.apk_64 && !files.apk)) {
      return err(res, '请上传 APK 文件');
    }
    // 如果是单独上传64位，必须是 .apk 扩展名
    const allFiles = [...(files.apk || []), ...(files.apk_64 || [])];
    for (const f of allFiles) {
      if (!f.originalname.toLowerCase().endsWith('.apk')) {
        fs.unlinkSync(f.path); // 删除非法文件
        return err(res, '只支持 .apk 格式文件');
      }
    }
    const version = await db('versions').where('id', req.params.versionId).first();
    if (!version) return err(res, '版本不存在', 404);
    if (version.status !== 'draft') {
      return err(res, '仅草稿版本支持替换 APK，请基于当前版本新建草稿后再上传');
    }

    const appRow = await db('apps').where('id', version.app_id).first();
    if (!appRow) return err(res, '应用不存在', 404);

    const uploadedFiles = {
      apk: files.apk?.[0],
      apk_64: files.apk_64?.[0],
    };

    const parseTargets = [];
    if (uploadedFiles.apk) {
      parseTargets.push({ key: 'apk', file: uploadedFiles.apk });
    }
    if (uploadedFiles.apk_64) {
      parseTargets.push({ key: 'apk_64', file: uploadedFiles.apk_64 });
    }

    const parsedMetas = await Promise.all(
      parseTargets.map(async ({ file }) => ({
        file,
        meta: await apkMetadataService.parse(file.path),
      }))
    );

    const referenceMeta = parsedMetas[0]?.meta;
    if (!referenceMeta) {
      return err(res, '未解析到 APK 元数据');
    }

    if (referenceMeta.packageName !== appRow.package_name) {
      parseTargets.forEach(({ file }) => fs.unlinkSync(file.path));
      return err(res, `APK 包名不匹配，期望 ${appRow.package_name}，实际 ${referenceMeta.packageName}`);
    }

    parsedMetas.forEach(({ meta }) => {
      if (
        meta.packageName !== referenceMeta.packageName ||
        meta.versionCode !== referenceMeta.versionCode ||
        meta.versionName !== referenceMeta.versionName
      ) {
        throw new Error('32位与64位 APK 的包名或版本信息不一致');
      }
    });

    const existingTargets = [version.apk_path, version.apk_path_64].filter(Boolean) as string[];
    for (const existingPath of existingTargets) {
      const fullPath = path.join(uploadsDir, existingPath.replace('/uploads/', ''));
      if (!fs.existsSync(fullPath)) continue;
      const existingMeta = await apkMetadataService.parse(fullPath);
      if (
        !uploadedFiles.apk ||
        !uploadedFiles.apk_64
      ) {
        if (
          existingMeta.packageName !== referenceMeta.packageName ||
          existingMeta.versionCode !== referenceMeta.versionCode ||
          existingMeta.versionName !== referenceMeta.versionName
        ) {
          parseTargets.forEach(({ file }) => fs.unlinkSync(file.path));
          return err(res, '新上传的 APK 与已存在 APK 的版本信息不一致');
        }
      }
    }

    const update: any = {
      updated_at: db.fn.now(),
      version_name: referenceMeta.versionName,
      version_code: referenceMeta.versionCode,
    };
    if (files.apk && files.apk[0]) {
      update.apk_path = `/uploads/apks/${files.apk[0].filename}`;
      update.apk_size = files.apk[0].size;
    }
    if (files.apk_64 && files.apk_64[0]) {
      update.apk_path_64 = `/uploads/apks/${files.apk_64[0].filename}`;
      update.apk_size_64 = files.apk_64[0].size;
    }
    await db('versions').where('id', req.params.versionId).update(update);
    const row = await db('versions').where('id', req.params.versionId).first();
    ok(res, row, `APK上传成功，已同步为 APK 实际版本 v${referenceMeta.versionName} (${referenceMeta.versionCode})`);
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 商店凭证 ───────────────────
app.get('/api/v1/apps/:appId/store-credentials', authMiddleware, async (req, res) => {
  try {
    const rows = await db('store_credentials')
      .join('stores', 'store_credentials.store_id', 'stores.id')
      .where('store_credentials.app_id', req.params.appId)
      .select('store_credentials.*', 'stores.name as store_name', 'stores.code as store_code');
    // 脱敏处理
    const safe = rows.map((r: any) => ({
      ...r,
      xiaomi_private_key: r.xiaomi_private_key ? '******' : null,
      xiaomi_public_key: r.xiaomi_public_key ? '******' : null,
      oppo_client_secret: r.oppo_client_secret ? '******' : null,
      oppo_access_token: r.oppo_access_token ? '******' : null,
      huawei_client_secret: r.huawei_client_secret ? '******' : null,
      vivo_app_secret: r.vivo_app_secret ? '******' : null,
    }));
    ok(res, safe);
  } catch (e: any) { err(res, e.message, 500); }
});

app.put('/api/v1/apps/:appId/store-credentials/:storeId', authMiddleware, async (req, res) => {
  try {
    const { appId, storeId } = req.params;
    const exists = await db('store_credentials').where({ app_id: appId, store_id: storeId }).first();
    const data = { ...req.body, app_id: appId, store_id: storeId };
    // 脱敏字段：如果是 ******* 则不更新
    ['xiaomi_private_key', 'xiaomi_public_key', 'oppo_client_secret', 'oppo_access_token', 'huawei_client_secret', 'vivo_app_secret'].forEach(k => {
      if (data[k] === '******') delete data[k];
    });
    if (exists) {
      await db('store_credentials').where({ app_id: appId, store_id: storeId }).update({ ...data, updated_at: db.fn.now() });
    } else {
      await db('store_credentials').insert(data);
    }
    const row = await db('store_credentials').where({ app_id: appId, store_id: storeId }).first();
    ok(res, row, '保存成功');
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 商店特定配置 ───────────────────
app.get('/api/v1/apps/:appId/store-configs', authMiddleware, async (req, res) => {
  try {
    const rows = await db('store_app_configs')
      .join('stores', 'store_app_configs.store_id', 'stores.id')
      .where('store_app_configs.app_id', req.params.appId)
      .select('store_app_configs.*', 'stores.name as store_name', 'stores.code as store_code');
    ok(res, rows);
  } catch (e: any) { err(res, e.message, 500); }
});

app.put('/api/v1/apps/:appId/store-configs/:storeId', authMiddleware, async (req, res) => {
  try {
    const { appId, storeId } = req.params;
    const exists = await db('store_app_configs').where({ app_id: appId, store_id: storeId }).first();
    const data = { ...req.body, app_id: appId, store_id: storeId };
    if (exists) {
      await db('store_app_configs').where({ app_id: appId, store_id: storeId }).update({ ...data, updated_at: db.fn.now() });
    } else {
      await db('store_app_configs').insert(data);
    }
    const row = await db('store_app_configs').where({ app_id: appId, store_id: storeId }).first();
    ok(res, row, '保存成功');
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 商店状态 ───────────────────
app.get('/api/v1/apps/:appId/store-status', authMiddleware, async (req, res) => {
  try {
    const rows = await db('app_store_status')
      .join('stores', 'app_store_status.store_id', 'stores.id')
      .where('app_store_status.app_id', req.params.appId)
      .select('app_store_status.*', 'stores.name as store_name', 'stores.code as store_code');
    ok(res, rows.map(normalizeStoreStatus));
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 发布 ───────────────────
app.get('/api/v1/releases', authMiddleware, async (req, res) => {
  try {
    const { app_id, store_id, store_code, status, terminal, q } = req.query;
    const terminalStatuses = ['published', 'failed', 'rejected', 'approved', 'cancelled'];
    const ongoingStatuses = ['pending', 'uploading', 'submitted', 'reviewing'];
    let query = db('releases')
      .join('apps', 'releases.app_id', 'apps.id')
      .join('versions', 'releases.version_id', 'versions.id')
      .join('stores', 'releases.store_id', 'stores.id')
      .leftJoin('users', 'releases.submitted_by', 'users.id')
      .select('releases.*', 'apps.name as app_name', 'apps.package_name', 'versions.version_name', 'versions.version_code', 'stores.name as store_name', 'stores.code as store_code', 'users.username as submitted_by_name')
      .orderBy('releases.created_at', 'desc');
    if (app_id) query = query.where('releases.app_id', app_id);
    if (store_id) query = query.where('releases.store_id', store_id);
    if (store_code) query = query.where('stores.code', store_code);
    if (status) {
      const statusList = String(status)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      if (statusList.length > 1) query = query.whereIn('releases.status', statusList);
      else if (statusList.length === 1) query = query.where('releases.status', statusList[0]);
    }
    if (terminal === 'true') query = query.whereIn('releases.status', terminalStatuses);
    if (terminal === 'false') query = query.whereIn('releases.status', ongoingStatuses);
    if (q) {
      const keyword = `%${String(q).trim()}%`;
      query = query.where((builder: any) => {
        builder
          .where('apps.name', 'like', keyword)
          .orWhere('apps.package_name', 'like', keyword)
          .orWhere('versions.version_name', 'like', keyword)
          .orWhere('releases.current_step', 'like', keyword)
          .orWhere('stores.name', 'like', keyword)
          .orWhere('users.username', 'like', keyword);
      });
    }
    const list = await query.limit(100);
    ok(res, list);
  } catch (e: any) { err(res, e.message, 500); }
});

app.post('/api/v1/releases', authMiddleware, async (req: any, res) => {
  try {
    const { app_id, version_id, store_ids } = req.body;
    if (!app_id || !version_id || !store_ids?.length) return err(res, 'app_id、version_id 和 store_ids 必填');

    const storeList = await db('stores').whereIn('id', store_ids).select('id', 'code', 'name');
    const unsupportedStores = storeList.filter((store: any) => !['xiaomi', 'oppo', 'huawei', 'vivo'].includes(store.code));
    if (unsupportedStores.length > 0) {
      return err(
        res,
        `当前仅支持真实对接华为、小米、OPPO、vivo，以下商店暂未开放自动发布：${unsupportedStores.map((s: any) => s.name).join('、')}`
      );
    }

    const created: any[] = [];
    for (const store_id of store_ids) {
      // 检查是否已有进行中的发布
      const ongoing = await db('releases').where({ app_id, version_id, store_id }).whereIn('status', ['pending', 'uploading', 'submitted', 'reviewing']).first();
      if (ongoing) continue;

      const [id] = await db('releases').insert({
        app_id,
        version_id,
        store_id,
        submitted_by: req.user.id,
        status: 'pending',
        progress: 0,
        current_step: '等待执行',
        submitted_at: new Date()
      });
      created.push(await db('releases').where('id', id).first());

      releaseExecutionService.enqueue(id);
    }
    await syncVersionStatus(Number(version_id));
    ok(res, created, `已提交 ${created.length} 个商店发布任务`);
  } catch (e: any) { err(res, e.message, 500); }
});

app.get('/api/v1/releases/:id', authMiddleware, async (req, res) => {
  try {
    const row = await db('releases')
      .join('apps', 'releases.app_id', 'apps.id')
      .join('versions', 'releases.version_id', 'versions.id')
      .join('stores', 'releases.store_id', 'stores.id')
      .where('releases.id', req.params.id)
      .select('releases.*', 'apps.name as app_name', 'versions.version_name', 'stores.name as store_name', 'stores.code as store_code')
      .first();
    if (!row) return err(res, '不存在', 404);
    ok(res, row);
  } catch (e: any) { err(res, e.message, 500); }
});

app.get('/api/v1/releases/:id/logs', authMiddleware, async (req, res) => {
  try {
    const logs = await db('release_logs')
      .where('release_id', req.params.id)
      .orderBy('created_at', 'asc');
    ok(res, logs);
  } catch (e: any) { err(res, e.message, 500); }
});

app.post('/api/v1/releases/:id/refresh', authMiddleware, async (req, res) => {
  try {
    await releaseExecutionService.refresh(Number(req.params.id));
    const row = await db('releases').where('id', req.params.id).first();
    ok(res, row, '刷新成功');
  } catch (e: any) { err(res, e.message, 500); }
});

// 撤销发布
app.post('/api/v1/releases/:id/cancel', authMiddleware, async (req, res) => {
  try {
    const row = await db('releases')
      .join('stores', 'releases.store_id', 'stores.id')
      .join('apps', 'releases.app_id', 'apps.id')
      .where('releases.id', req.params.id)
      .select('releases.*', 'stores.name as store_name', 'stores.code as store_code', 'apps.package_name')
      .first();
    if (!row) return err(res, '不存在', 404);

    if (['published', 'failed', 'rejected', 'approved', 'cancelled'].includes(row.status)) {
      return err(res, '当前状态不能撤销', 400);
    }

    if (row.status === 'pending') {
      await db('releases')
        .where('id', req.params.id)
        .update({
          status: 'cancelled',
          current_step: '用户取消任务',
          error_message: '用户在提交前取消',
          completed_at: new Date(),
          updated_at: db.fn.now(),
        });
      await syncVersionStatus(Number(row.version_id));
      return ok(res, null, '任务已取消');
    }

    if (row.status === 'uploading') {
      return err(res, '任务已开始执行，当前不支持中断上传，请等待执行完成后再查看商店结果', 400);
    }

    if (['submitted', 'reviewing'].includes(row.status)) {
      return err(
        res,
        `${row.store_name} 当前未接入官方 API 撤回审核能力，请前往商店后台手动撤回。`,
        400
      );
    }

    return err(res, '当前状态不能撤销', 400);
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 截图/资源 ───────────────────
app.get('/api/v1/apps/:appId/assets', authMiddleware, async (req, res) => {
  try {
    const { store_id, asset_type } = req.query;
    let query = db('app_assets').where('app_id', req.params.appId).orderBy(['asset_type', 'sort_order']);
    if (store_id) query = query.where('store_id', store_id);
    if (asset_type) query = query.where('asset_type', asset_type);
    ok(res, await query);
  } catch (e: any) { err(res, e.message, 500); }
});

app.post('/api/v1/apps/:appId/assets', authMiddleware, upload.single('file'), async (req: any, res) => {
  try {
    if (!req.file) return err(res, '请上传文件');
    const { asset_type = 'screenshot_phone', store_id, sort_order = 0, locale = 'zh_CN' } = req.body;
    const subDir = req.file.fieldname === 'icon' ? 'icons' : 'screenshots';
    const file_path = `/uploads/${subDir}/${req.file.filename}`;
    const [id] = await db('app_assets').insert({
      app_id: req.params.appId,
      store_id: store_id || null,
      asset_type,
      file_path,
      file_name: req.file.originalname,
      file_size: req.file.size,
      sort_order,
      locale
    });
    const row = await db('app_assets').where('id', id).first();
    ok(res, row, '上传成功');
  } catch (e: any) { err(res, e.message, 500); }
});

app.delete('/api/v1/assets/:id', authMiddleware, async (req, res) => {
  try {
    const row = await db('app_assets').where('id', req.params.id).first();
    if (!row) return err(res, '不存在', 404);
    // 删除文件
    const fullPath = path.join(uploadsDir, row.file_path.replace('/uploads/', ''));
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    await db('app_assets').where('id', req.params.id).delete();
    ok(res, null, '删除成功');
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 统计 ───────────────────
app.get('/api/v1/stats', authMiddleware, async (req, res) => {
  try {
    const [totalApps] = await db('apps').count('* as c');
    const [totalDevelopers] = await db('developers').count('* as c');
    const [totalReleases] = await db('releases').count('* as c');
    const [publishedReleases] = await db('releases').where('status', 'published').count('* as c');
    const recentReleases = await db('releases')
      .join('apps', 'releases.app_id', 'apps.id')
      .join('versions', 'releases.version_id', 'versions.id')
      .join('stores', 'releases.store_id', 'stores.id')
      .select(
        'releases.id',
        'releases.status',
        'releases.created_at',
        'releases.submitted_at',
        'releases.completed_at',
        'releases.current_step',
        'releases.error_message',
        'apps.name as app_name',
        'versions.version_name',
        'stores.name as store_name',
        'stores.code as store_code'
      )
      .orderByRaw('COALESCE(releases.submitted_at, releases.created_at) desc')
      .limit(10);
    ok(res, {
      total_apps: Number((totalApps as any).c),
      total_developers: Number((totalDevelopers as any).c),
      total_releases: Number((totalReleases as any).c),
      published_releases: Number((publishedReleases as any).c),
      recent_releases: recentReleases
    });
  } catch (e: any) { err(res, e.message, 500); }
});

// ─────────────────── 启动 ───────────────────
async function start() {
  try {
    await initDatabase();
    await releaseExecutionService.resumeIncompleteReleases();
    app.listen(PORT, () => {
      console.log('\n╔══════════════════════════════════════════╗');
      console.log(`║  多应用市场发包管理后台 启动成功         ║`);
      console.log(`║  http://localhost:${PORT}                    ║`);
      console.log('╚══════════════════════════════════════════╝\n');
    });
  } catch (e) {
    console.error('启动失败:', e);
    process.exit(1);
  }
}

start();
export default app;
