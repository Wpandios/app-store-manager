import db from '../config/database';

export async function initDatabase() {
  console.log('初始化数据库...');

  const ensureColumn = async (
    tableName: string,
    columnName: string,
    creator: (table: any) => void
  ) => {
    const hasColumn = await db.schema.hasColumn(tableName, columnName);
    if (!hasColumn) {
      try {
        await db.schema.alterTable(tableName, creator);
        console.log(`  ✓ ${tableName}.${columnName}`);
      } catch (error: any) {
        if (!String(error?.message || '').includes('duplicate column name')) {
          throw error;
        }
      }
    }
  };

  // 用户表
  const hasUsers = await db.schema.hasTable('users');
  if (!hasUsers) {
    await db.schema.createTable('users', (t) => {
      t.increments('id').primary();
      t.string('username', 50).notNullable().unique();
      t.string('email', 100).notNullable().unique();
      t.string('password_hash', 255).notNullable();
      t.string('role', 20).defaultTo('developer'); // admin, developer, operator, viewer
      t.boolean('is_active').defaultTo(true);
      t.timestamps(true, true);
    });
    console.log('  ✓ users');
  }

  // 公司/开发者主体表
  const hasDevelopers = await db.schema.hasTable('developers');
  if (!hasDevelopers) {
    await db.schema.createTable('developers', (t) => {
      t.increments('id').primary();
      t.string('name', 100).notNullable();
      t.string('company_name', 200);
      t.string('email', 100);
      t.string('phone', 30);
      t.string('website', 200);
      t.string('business_license', 100);
      t.string('legal_person', 50);
      t.string('status', 20).defaultTo('active'); // active, suspended
      t.text('notes');
      t.integer('created_by').references('id').inTable('users');
      t.timestamps(true, true);
    });
    console.log('  ✓ developers');
  }

  // 应用商店表
  const hasStores = await db.schema.hasTable('stores');
  if (!hasStores) {
    await db.schema.createTable('stores', (t) => {
      t.increments('id').primary();
      t.string('name', 100).notNullable();
      t.string('code', 30).notNullable().unique(); // huawei, xiaomi, oppo, vivo
      t.string('api_endpoint', 255);
      t.boolean('is_active').defaultTo(true);
      t.timestamps(true, true);
    });
    // 插入默认商店
    await db('stores').insert([
      { name: '华为应用市场', code: 'huawei', api_endpoint: 'https://developer.huawei.com' },
      { name: '小米应用商店', code: 'xiaomi', api_endpoint: 'https://api.developer.xiaomi.com/devupload' },
      { name: 'OPPO软件商店', code: 'oppo', api_endpoint: 'https://open-api.oppomobile.com' },
      { name: 'vivo应用商店', code: 'vivo', api_endpoint: 'https://open-api.vivo.com.cn' },
    ]);
    console.log('  ✓ stores + 默认数据');
  }

  // 应用表
  const hasApps = await db.schema.hasTable('apps');
  if (!hasApps) {
    await db.schema.createTable('apps', (t) => {
      t.increments('id').primary();
      t.integer('developer_id').notNullable().references('id').inTable('developers').onDelete('CASCADE');
      t.string('name', 100).notNullable();
      t.string('package_name', 200).notNullable().unique();
      t.string('icon_path', 500);
      t.string('category', 50);
      t.text('description');
      t.string('brief_description', 200);
      t.string('website_url', 200);
      t.string('support_url', 200);
      t.string('privacy_policy_url', 200);
      t.string('content_rating', 20).defaultTo('general'); // general, teenager, adult
      t.boolean('has_advertising').defaultTo(false);
      t.boolean('has_in_app_purchases').defaultTo(false);
      t.string('device_compatibility', 50).defaultTo('phone'); // phone, tablet, both
      t.integer('min_android_version').defaultTo(21);
      t.integer('target_android_version').defaultTo(34);
      t.boolean('supports_64bit').defaultTo(true);
      t.integer('review_login_type').defaultTo(1); // 1=账号密码,2=短信验证码
      t.string('review_account', 120);
      t.string('review_password', 120);
      t.string('review_phone_number', 30);
      t.string('review_verification_code', 30);
      t.text('review_login_path');
      t.text('review_notes');
      t.string('status', 20).defaultTo('active'); // active, suspended
      t.timestamps(true, true);
    });
    console.log('  ✓ apps');
  }

  await ensureColumn('apps', 'review_login_type', (t) => t.integer('review_login_type').defaultTo(1));
  await ensureColumn('apps', 'review_account', (t) => t.string('review_account', 120));
  await ensureColumn('apps', 'review_password', (t) => t.string('review_password', 120));
  await ensureColumn('apps', 'review_phone_number', (t) => t.string('review_phone_number', 30));
  await ensureColumn('apps', 'review_verification_code', (t) => t.string('review_verification_code', 30));
  await ensureColumn('apps', 'review_login_path', (t) => t.text('review_login_path'));
  await ensureColumn('apps', 'review_notes', (t) => t.text('review_notes'));

  // 版本表
  const hasVersions = await db.schema.hasTable('versions');
  if (!hasVersions) {
    await db.schema.createTable('versions', (t) => {
      t.increments('id').primary();
      t.integer('app_id').notNullable().references('id').inTable('apps').onDelete('CASCADE');
      t.string('version_name', 50).notNullable(); // 如 1.2.3
      t.integer('version_code').notNullable();
      t.string('apk_path', 500);
      t.string('apk_path_64', 500); // 64位包
      t.string('apk_md5', 64);
      t.bigInteger('apk_size'); // 32位包大小
      t.bigInteger('apk_size_64'); // 64位包大小
      t.text('update_description');
      t.string('status', 20).defaultTo('draft'); // draft, submitted, approved, rejected, published
      t.timestamp('release_time');
      t.timestamps(true, true);
    });
    console.log('  ✓ versions');
  }

  // 商店凭证表（每个应用在每个商店的API凭证）
  const hasCredentials = await db.schema.hasTable('store_credentials');
  if (!hasCredentials) {
    await db.schema.createTable('store_credentials', (t) => {
      t.increments('id').primary();
      t.integer('app_id').notNullable().references('id').inTable('apps').onDelete('CASCADE');
      t.integer('store_id').notNullable().references('id').inTable('stores').onDelete('CASCADE');
      // 小米
      t.string('xiaomi_api_key', 200);
      t.string('xiaomi_username', 100); // 开发者邮箱
      t.text('xiaomi_private_key');
      t.text('xiaomi_public_key');
      // OPPO
      t.string('oppo_client_id', 100);
      t.text('oppo_client_secret');
      t.text('oppo_access_token');
      t.timestamp('oppo_token_expiry');
      t.string('oppo_app_id', 100);
      // 华为
      t.string('huawei_client_id', 100);
      t.text('huawei_client_secret');
      t.string('huawei_app_id', 100);
      // vivo
      t.string('vivo_app_key', 100);
      t.text('vivo_app_secret');
      t.string('vivo_app_id', 100);
      t.unique(['app_id', 'store_id']);
      t.timestamps(true, true);
    });
    console.log('  ✓ store_credentials');
  }

  await ensureColumn('store_credentials', 'xiaomi_api_key', (t) => t.string('xiaomi_api_key', 200));
  await ensureColumn('store_credentials', 'xiaomi_public_key', (t) => t.text('xiaomi_public_key'));

  // 商店特定配置表（各商店上传的差异化配置）
  const hasStoreConfigs = await db.schema.hasTable('store_app_configs');
  if (!hasStoreConfigs) {
    await db.schema.createTable('store_app_configs', (t) => {
      t.increments('id').primary();
      t.integer('app_id').notNullable().references('id').inTable('apps').onDelete('CASCADE');
      t.integer('store_id').notNullable().references('id').inTable('stores').onDelete('CASCADE');
      // 小米专属
      t.integer('xiaomi_synchro_type').defaultTo(1); // 0=新增,1=更新包,2=内容更新
      t.integer('xiaomi_suitable_type').defaultTo(0); // 0=手机,1=平板,2=手机+平板
      t.string('xiaomi_keywords', 500);
      t.bigInteger('xiaomi_online_time'); // 定时上线时间戳（毫秒）
      t.text('xiaomi_test_account'); // JSON: 测试账号配置
      // OPPO专属
      t.string('oppo_second_category', 100); // 二级分类
      t.string('oppo_tags', 300); // 应用标签
      t.string('oppo_third_category', 100); // 三级分类
      t.integer('oppo_online_type').defaultTo(1); // 1=审核后立即发布,2=定时发布
      t.timestamp('oppo_scheduled_time');
      t.text('oppo_test_desc');
      t.string('oppo_copyright_url', 500);
      t.integer('oppo_age_level').defaultTo(3);
      t.integer('oppo_adaptive_equipment').defaultTo(4); // 4=手机,5=平板,6=手机和平板
      t.integer('oppo_adaptive_type');
      // 华为专属
      t.string('huawei_sub_category', 100);
      t.boolean('huawei_is_free').defaultTo(true);
      t.string('huawei_release_time', 40);
      t.string('huawei_release_lang', 20).defaultTo('zh-CN');
      t.string('huawei_publish_country', 500);
      // vivo专属
      t.string('vivo_sub_type', 50);
      t.integer('vivo_online_type').defaultTo(1);
      t.timestamp('vivo_scheduled_time');
      t.integer('vivo_compatible_device').defaultTo(1);
      t.integer('vivo_rate_age');
      t.text('vivo_remark');
      t.string('vivo_customer_service', 200);
      t.string('vivo_app_classify', 100);
      t.string('vivo_sub_app_classify', 100);
      t.string('vivo_private_self_check', 500);
      // 通用
      t.boolean('auto_publish').defaultTo(false); // 审核通过后自动发布
      t.unique(['app_id', 'store_id']);
      t.timestamps(true, true);
    });
    console.log('  ✓ store_app_configs');
  }

  await ensureColumn('store_app_configs', 'oppo_third_category', (t) => t.string('oppo_third_category', 100));
  await ensureColumn('store_app_configs', 'oppo_online_type', (t) => t.integer('oppo_online_type').defaultTo(1));
  await ensureColumn('store_app_configs', 'oppo_scheduled_time', (t) => t.timestamp('oppo_scheduled_time'));
  await ensureColumn('store_app_configs', 'oppo_test_desc', (t) => t.text('oppo_test_desc'));
  await ensureColumn('store_app_configs', 'oppo_copyright_url', (t) => t.string('oppo_copyright_url', 500));
  await ensureColumn('store_app_configs', 'oppo_age_level', (t) => t.integer('oppo_age_level').defaultTo(3));
  await ensureColumn('store_app_configs', 'oppo_adaptive_equipment', (t) => t.integer('oppo_adaptive_equipment').defaultTo(4));
  await ensureColumn('store_app_configs', 'oppo_adaptive_type', (t) => t.integer('oppo_adaptive_type'));
  await ensureColumn('store_app_configs', 'huawei_release_time', (t) => t.string('huawei_release_time', 40));
  await ensureColumn('store_app_configs', 'huawei_release_lang', (t) => t.string('huawei_release_lang', 20).defaultTo('zh-CN'));
  await ensureColumn('store_app_configs', 'huawei_publish_country', (t) => t.string('huawei_publish_country', 500));
  await ensureColumn('store_app_configs', 'vivo_online_type', (t) => t.integer('vivo_online_type').defaultTo(1));
  await ensureColumn('store_app_configs', 'vivo_scheduled_time', (t) => t.timestamp('vivo_scheduled_time'));
  await ensureColumn('store_app_configs', 'vivo_compatible_device', (t) => t.integer('vivo_compatible_device').defaultTo(1));
  await ensureColumn('store_app_configs', 'vivo_rate_age', (t) => t.integer('vivo_rate_age'));
  await ensureColumn('store_app_configs', 'vivo_remark', (t) => t.text('vivo_remark'));
  await ensureColumn('store_app_configs', 'vivo_customer_service', (t) => t.string('vivo_customer_service', 200));
  await ensureColumn('store_app_configs', 'vivo_app_classify', (t) => t.string('vivo_app_classify', 100));
  await ensureColumn('store_app_configs', 'vivo_sub_app_classify', (t) => t.string('vivo_sub_app_classify', 100));
  await ensureColumn('store_app_configs', 'vivo_private_self_check', (t) => t.string('vivo_private_self_check', 500));

  // 商店状态表（应用在各商店的当前状态）
  const hasStoreStatus = await db.schema.hasTable('app_store_status');
  if (!hasStoreStatus) {
    await db.schema.createTable('app_store_status', (t) => {
      t.increments('id').primary();
      t.integer('app_id').notNullable().references('id').inTable('apps').onDelete('CASCADE');
      t.integer('store_id').notNullable().references('id').inTable('stores').onDelete('CASCADE');
      t.string('status', 30).defaultTo('not_submitted'); // not_submitted, reviewing, approved, rejected, published
      t.string('published_version', 50);
      t.string('review_notes', 500);
      t.integer('download_count').defaultTo(0);
      t.decimal('rating', 3, 1);
      t.integer('rating_count').defaultTo(0);
      t.timestamp('last_synced_at');
      t.unique(['app_id', 'store_id']);
      t.timestamps(true, true);
    });
    console.log('  ✓ app_store_status');
  }

  // 发布记录表
  const hasReleases = await db.schema.hasTable('releases');
  if (!hasReleases) {
    await db.schema.createTable('releases', (t) => {
      t.increments('id').primary();
      t.integer('app_id').notNullable().references('id').inTable('apps').onDelete('CASCADE');
      t.integer('version_id').notNullable().references('id').inTable('versions').onDelete('CASCADE');
      t.integer('store_id').notNullable().references('id').inTable('stores').onDelete('CASCADE');
      t.integer('submitted_by').references('id').inTable('users');
      t.string('status', 30).defaultTo('pending'); // pending, uploading, submitted, reviewing, approved, rejected, published, failed
      t.integer('progress').defaultTo(0);
      t.string('current_step', 100);
      t.text('error_message');
      t.text('store_response'); // 商店返回的原始响应
      t.string('store_release_id', 100); // 商店系统中的发布ID
      t.integer('retry_count').defaultTo(0);
      t.timestamp('submitted_at');
      t.timestamp('completed_at');
      t.timestamps(true, true);
    });
    console.log('  ✓ releases');
  }

  await ensureColumn('releases', 'progress', (t) => t.integer('progress').defaultTo(0));
  await ensureColumn('releases', 'current_step', (t) => t.string('current_step', 100));

  // 发布日志表
  const hasReleaseLogs = await db.schema.hasTable('release_logs');
  if (!hasReleaseLogs) {
    await db.schema.createTable('release_logs', (t) => {
      t.increments('id').primary();
      t.integer('release_id').notNullable().references('id').inTable('releases').onDelete('CASCADE');
      t.string('log_level', 20).notNullable().defaultTo('info');
      t.string('step', 100);
      t.text('message').notNullable();
      t.text('raw_data');
      t.timestamps(true, true);
    });
    console.log('  ✓ release_logs');
  }

  // 截图/图片资源表
  const hasAssets = await db.schema.hasTable('app_assets');
  if (!hasAssets) {
    await db.schema.createTable('app_assets', (t) => {
      t.increments('id').primary();
      t.integer('app_id').notNullable().references('id').inTable('apps').onDelete('CASCADE');
      t.integer('store_id').references('id').inTable('stores'); // null = 通用
      t.string('asset_type', 30).notNullable(); // icon, screenshot_phone, screenshot_tablet, feature_graphic
      t.string('file_path', 500).notNullable();
      t.string('file_name', 200);
      t.integer('file_size');
      t.integer('width');
      t.integer('height');
      t.integer('sort_order').defaultTo(0);
      t.string('locale', 10).defaultTo('zh_CN');
      t.timestamps(true, true);
    });
    console.log('  ✓ app_assets');
  }

  console.log('数据库初始化完成！');
}
