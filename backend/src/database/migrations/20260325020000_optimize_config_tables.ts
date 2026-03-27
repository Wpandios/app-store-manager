import { Knex } from 'knex';

/**
 * 优化配置表格，支持生产级多应用市场发包管理
 * 1. 每个公司管理独立的包
 * 2. 基础信息统一管理
 * 3. 各应用商店差异配置分离
 * 4. 支持上传APK包的完整流程
 */
export async function up(knex: Knex): Promise<void> {
  // 1. 增强开发者表 - 支持多公司/多主体管理
  await knex.schema.alterTable('developers', (table) => {
    table.string('company_name').notNullable().defaultTo('').comment('公司名称');
    table.string('business_license').comment('营业执照号');
    table.string('tax_number').comment('税号');
    table.string('legal_person').comment('法人代表');
    table.string('legal_person_id').comment('法人身份证号');
    table.json('certification_files').comment('资质证明文件路径列表');
    table.string('status').defaultTo('active').comment('状态：active, pending, suspended');
    table.timestamp('verified_at').comment('认证通过时间');
    table.text('notes').comment('备注信息');
  });

  // 2. 创建开发者联系人表
  await knex.schema.createTable('developer_contacts', (table) => {
    table.increments('id').primary();
    table.integer('developer_id').unsigned().notNullable().references('id').inTable('developers').onDelete('CASCADE');
    table.string('type').notNullable().comment('联系人类型：tech, business, legal, emergency');
    table.string('name').notNullable().comment('联系人姓名');
    table.string('position').comment('职位');
    table.string('phone').comment('联系电话');
    table.string('email').comment('电子邮箱');
    table.string('wechat').comment('微信号');
    table.text('notes').comment('备注信息');
    table.timestamps(true, true);
    table.index(['developer_id', 'type']);
  });

  // 3. 增强应用表 - 支持详细配置管理
  await knex.schema.alterTable('apps', (table) => {
    table.string('brief_description').comment('一句话简介');
    table.string('website_url').comment('官方网站');
    table.string('support_url').comment('客服支持链接');
    table.json('keywords').comment('搜索关键词列表');
    table.string('content_rating').defaultTo('general').comment('内容分级：general, teenager, adult');
    table.boolean('has_advertising').defaultTo(false).comment('是否包含广告');
    table.boolean('has_in_app_purchases').defaultTo(false).comment('是否包含应用内购买');
    table.json('device_compatibility').comment('设备兼容性：["phone", "tablet", "wearable"]');
    table.integer('min_android_version').defaultTo(21).comment('最低Android版本');
    table.integer('target_android_version').defaultTo(34).comment('目标Android版本');
    table.boolean('supports_64bit').defaultTo(true).comment('是否支持64位');
    table.string('status').defaultTo('draft').comment('状态：draft, submitted, approved, rejected, published');
    table.timestamp('last_submitted_at').comment('最后提交时间');
    table.timestamp('approved_at').comment('审核通过时间');
    table.integer('current_version_id').unsigned().comment('当前版本ID');
    table.foreign('current_version_id').references('id').inTable('versions');
  });

  // 4. 创建应用配置表 - 管理应用级别的详细配置
  await knex.schema.createTable('app_configs', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable().references('id').inTable('apps').onDelete('CASCADE');
    table.string('config_type').notNullable().comment('配置类型：base, screenshots, age_rating, privacy');
    table.string('config_key').notNullable().comment('配置键名');
    table.text('config_value').comment('配置值');
    table.json('config_json').comment('JSON格式的配置值');
    table.string('locale').defaultTo('zh_CN').comment('语言环境');
    table.integer('sort_order').defaultTo(0).comment('排序顺序');
    table.text('description').comment('配置说明');
    table.timestamps(true, true);
    table.index(['app_id', 'config_type', 'config_key', 'locale'], 'idx_app_config_composite');
  });

  // 5. 创建应用商店状态表 - 同步各商店的状态信息
  await knex.schema.createTable('app_store_status', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable().references('id').inTable('apps').onDelete('CASCADE');
    table.integer('store_id').unsigned().notNullable().references('id').inTable('stores').onDelete('CASCADE');
    table.string('status').defaultTo('pending').comment('状态：pending, submitted, reviewing, approved, rejected, published, suspended');
    table.string('review_notes').comment('审核意见');
    table.string('current_version').comment('商店中的当前版本号');
    table.integer('download_count').defaultTo(0).comment('下载量');
    table.decimal('rating', 3, 1).comment('评分');
    table.integer('rating_count').defaultTo(0).comment('评分人数');
    table.string('approval_time').comment('审核用时');
    table.timestamp('last_synced_at').comment('最后同步时间');
    table.text('sync_notes').comment('同步备注');
    table.timestamps(true, true);
    table.unique(['app_id', 'store_id'], 'idx_app_store_unique');
    table.index(['store_id', 'status']);
    table.index(['app_id', 'last_synced_at']);
  });

  // 6. 创建测试账号配置表 - 支持小米等商店的测试账号要求
  await knex.schema.createTable('app_test_accounts', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable().references('id').inTable('apps').onDelete('CASCADE');
    table.integer('store_id').unsigned().notNullable().references('id').inTable('stores').onDelete('CASCADE');
    table.string('locale').defaultTo('zh_CN').comment('语言环境');
    table.integer('login_type').defaultTo(1).comment('登录方式：1=账号密码，2=短信验证码');
    table.string('account').comment('测试账号');
    table.string('password').comment('测试密码');
    table.string('phone_number').comment('测试手机号');
    table.string('verification_code').comment('验证码');
    table.json('extra_info').comment('额外信息');
    table.boolean('is_active').defaultTo(true).comment('是否激活');
    table.timestamp('expires_at').comment('过期时间');
    table.timestamps(true, true);
    table.index(['app_id', 'store_id', 'locale']);
  });

  // 7. 创建商店特定配置表 - 各商店的专属字段配置
  await knex.schema.createTable('store_specific_configs', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable().references('id').inTable('apps').onDelete('CASCADE');
    table.integer('store_id').unsigned().notNullable().references('id').inTable('stores').onDelete('CASCADE');
    
    // 小米商店专属字段
    table.string('xiaomi_user_name').comment('开发者邮箱（小米）');
    table.integer('xiaomi_synchro_type').defaultTo(0).comment('更新类型：0=新增，1=更新包，2=内容更新');
    table.integer('xiaomi_suitable_type').defaultTo(0).comment('设备类型：0=手机，1=平板，2=手机+平板');
    table.bigInteger('xiaomi_online_time').comment('定时上线时间戳（毫秒）');
    table.string('xiaomi_public_key').comment('小米公钥');
    table.string('xiaomi_private_key').comment('小米私钥（加密存储）');
    
    // OPPO商店专属字段
    table.string('oppo_client_id').comment('API客户端ID');
    table.string('oppo_client_secret').comment('API客户端密钥（加密存储）');
    table.string('oppo_access_token').comment('访问令牌');
    table.timestamp('oppo_token_expiry').comment('令牌过期时间');
    table.string('oppo_app_id').comment('OPPO平台的应用ID');
    
    // 华为商店专属字段
    table.string('huawei_client_id').comment('客户端ID');
    table.string('huawei_client_secret').comment('客户端密钥（加密存储）');
    table.string('huawei_app_id').comment('华为应用ID');
    table.string('huawei_package_name').comment('华为包名');
    
    // vivo商店专属字段
    table.string('vivo_app_key').comment('应用Key');
    table.string('vivo_app_secret').comment('应用Secret（加密存储）');
    table.string('vivo_app_id').comment('vivo应用ID');
    
    // 通用配置
    table.string('sync_frequency').defaultTo('daily').comment('同步频率：hourly, daily, weekly');
    table.boolean('auto_retry').defaultTo(true).comment('自动重试失败的操作');
    table.integer('max_retry_count').defaultTo(3).comment('最大重试次数');
    table.json('upload_requirements').comment('上传要求配置');
    table.json('review_requirements').comment('审核要求配置');
    
    table.timestamps(true, true);
    table.unique(['app_id', 'store_id'], 'idx_app_store_config_unique');
    table.index(['store_id']);
  });

  // 8. 创建应用元数据表 - 多语言元数据管理
  await knex.schema.createTable('app_metadata', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable().references('id').inTable('apps').onDelete('CASCADE');
    table.string('locale').defaultTo('zh_CN').comment('语言环境');
    table.string('app_name').comment('应用名称（本地化）');
    table.text('description').comment('应用描述（本地化）');
    table.text('update_description').comment('更新说明（本地化）');
    table.string('privacy_policy_url').comment('隐私政策链接（本地化）');
    table.string('terms_of_service_url').comment('服务条款链接（本地化）');
    table.json('screenshot_paths').comment('截图路径（本地化）');
    table.json('feature_descriptions').comment('功能描述列表（本地化）');
    table.json('keywords_localized').comment('本地化关键词');
    table.timestamps(true, true);
    table.unique(['app_id', 'locale'], 'idx_app_metadata_unique');
  });

  // 9. 创建发布排期表 - 支持定时发布
  await knex.schema.createTable('release_schedules', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable().references('id').inTable('apps').onDelete('CASCADE');
    table.integer('version_id').unsigned().notNullable().references('id').inTable('versions').onDelete('CASCADE');
    table.json('store_ids').comment('目标商店ID列表');
    table.string('release_type').defaultTo('immediate').comment('发布类型：immediate, scheduled');
    table.timestamp('scheduled_time').comment('定时发布时间');
    table.string('status').defaultTo('pending').comment('状态：pending, processing, completed, failed');
    table.text('notes').comment('排期备注');
    table.timestamps(true, true);
    table.index(['app_id', 'scheduled_time']);
    table.index(['status', 'scheduled_time']);
  });

  // 10. 创建文件上传记录表 - 管理APK等文件上传
  await knex.schema.createTable('upload_records', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable().references('id').inTable('apps').onDelete('CASCADE');
    table.string('file_type').notNullable().comment('文件类型：apk, icon, screenshot, other');
    table.string('file_name').notNullable().comment('文件名');
    table.string('file_path').notNullable().comment('文件存储路径');
    table.string('file_md5').comment('文件MD5值');
    table.integer('file_size').comment('文件大小（字节）');
    table.string('upload_status').defaultTo('pending').comment('上传状态：pending, uploading, completed, failed');
    table.text('upload_notes').comment('上传备注');
    table.integer('upload_attempts').defaultTo(0).comment('上传尝试次数');
    table.timestamp('uploaded_at').comment('上传完成时间');
    table.timestamps(true, true);
    table.index(['app_id', 'file_type']);
    table.index(['upload_status', 'created_at']);
  });

  // 11. 创建发布审计日志表 - 记录详细发布操作
  await knex.schema.createTable('release_audit_logs', (table) => {
    table.increments('id').primary();
    table.integer('release_id').unsigned().notNullable().references('id').inTable('releases').onDelete('CASCADE');
    table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.string('action').notNullable().comment('操作类型：submit, approve, reject, publish, rollback');
    table.json('action_details').comment('操作详情（JSON格式）');
    table.text('notes').comment('操作备注');
    table.string('ip_address').comment('操作IP地址');
    table.string('user_agent').comment('用户代理');
    table.timestamps(true, true);
    table.index(['release_id', 'created_at']);
    table.index(['user_id', 'action']);
  });

  // 12. 插入默认的应用商店配置
  const stores = [
    { name: '华为应用市场', code: 'huawei', api_endpoint: 'https://developer.huawei.com/consumer/cn/service/hms/catalog/upload.html' },
    { name: '小米应用商店', code: 'xiaomi', api_endpoint: 'https://api.developer.xiaomi.com/devupload' },
    { name: 'OPPO软件商店', code: 'oppo', api_endpoint: 'https://open-api.oppomobile.com' },
    { name: 'vivo应用商店', code: 'vivo', api_endpoint: 'https://open-api.vivo.com.cn' }
  ];

  for (const store of stores) {
    const exists = await knex('stores').where('code', store.code).first();
    if (!exists) {
      await knex('stores').insert(store);
    }
  }

  console.log('✅ 配置表格优化完成！');
}

export async function down(knex: Knex): Promise<void> {
  // 按创建顺序逆序删除表
  await knex.schema.dropTableIfExists('release_audit_logs');
  await knex.schema.dropTableIfExists('upload_records');
  await knex.schema.dropTableIfExists('release_schedules');
  await knex.schema.dropTableIfExists('app_metadata');
  await knex.schema.dropTableIfExists('store_specific_configs');
  await knex.schema.dropTableIfExists('app_test_accounts');
  await knex.schema.dropTableIfExists('app_store_status');
  await knex.schema.dropTableIfExists('app_configs');
  await knex.schema.dropTableIfExists('developer_contacts');

  // 恢复原有表的字段
  await knex.schema.alterTable('apps', (table) => {
    table.dropColumn('brief_description');
    table.dropColumn('website_url');
    table.dropColumn('support_url');
    table.dropColumn('keywords');
    table.dropColumn('content_rating');
    table.dropColumn('has_advertising');
    table.dropColumn('has_in_app_purchases');
    table.dropColumn('device_compatibility');
    table.dropColumn('min_android_version');
    table.dropColumn('target_android_version');
    table.dropColumn('supports_64bit');
    table.dropColumn('status');
    table.dropColumn('last_submitted_at');
    table.dropColumn('approved_at');
    table.dropColumn('current_version_id');
  });

  await knex.schema.alterTable('developers', (table) => {
    table.dropColumn('company_name');
    table.dropColumn('business_license');
    table.dropColumn('tax_number');
    table.dropColumn('legal_person');
    table.dropColumn('legal_person_id');
    table.dropColumn('certification_files');
    table.dropColumn('status');
    table.dropColumn('verified_at');
    table.dropColumn('notes');
  });

  console.log('✅ 配置表格回滚完成！');
}