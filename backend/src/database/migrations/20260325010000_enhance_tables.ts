import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // 1. 为现有表添加新字段
  await knex.schema.alterTable('stores', (table) => {
    table.string('api_docs_url', 500);
    table.text('upload_requirements');
    table.string('review_timeline', 100);
    table.integer('max_file_size_mb').defaultTo(200);
  });

  await knex.schema.alterTable('apps', (table) => {
    table.string('website_url', 500);
    table.string('support_email', 100);
    table.string('support_phone', 20);
    table.string('privacy_policy_url', 500);
    table.string('terms_of_service_url', 500);
  });

  await knex.schema.alterTable('versions', (table) => {
    table.string('release_channel', 50).defaultTo('production');
    table.string('build_variant', 50);
    table.string('signature_hash', 255);
    table.string('md5_hash', 32);
    table.string('sha256_hash', 64);
  });

  await knex.schema.alterTable('releases', (table) => {
    table.integer('retry_count').defaultTo(0);
    table.integer('max_retries').defaultTo(3);
    table.timestamp('next_retry_at');
    table.string('store_release_id', 100);
    table.string('store_review_id', 100);
  });

  await knex.schema.alterTable('store_credentials', (table) => {
    table.text('access_token');
    table.text('refresh_token');
    table.timestamp('token_expires_at');
    table.string('app_key', 200);
    table.string('app_secret', 200);
    table.string('developer_name', 100);
    table.string('company_name', 100);
    table.text('certification_info');
    table.timestamp('validated_at');
    table.string('validation_status', 20).defaultTo('pending');
  });

  // 2. 创建应用配置表
  await knex.schema.createTable('app_configs', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable();
    table.string('config_type', 50).notNullable();
    table.string('config_key', 100).notNullable();
    table.text('config_value');
    table.text('description');
    table.boolean('is_encrypted').defaultTo(false);
    table.string('status', 20).defaultTo('active');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.foreign('app_id').references('id').inTable('apps').onDelete('CASCADE');
    table.index(['app_id', 'config_type', 'config_key']);
  });

  // 3. 创建商店特定配置表
  await knex.schema.createTable('store_specific_configs', (table) => {
    table.increments('id').primary();
    table.integer('store_id').unsigned().notNullable();
    table.integer('app_id').unsigned().notNullable();
    table.string('config_group', 50).notNullable();
    table.string('config_name', 100).notNullable();
    table.text('config_value');
    table.string('data_type', 20).defaultTo('string');
    table.boolean('is_required').defaultTo(false);
    table.text('default_value');
    table.text('validation_rules');
    table.text('description');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.foreign('store_id').references('id').inTable('stores').onDelete('CASCADE');
    table.foreign('app_id').references('id').inTable('apps').onDelete('CASCADE');
    table.index(['store_id', 'app_id', 'config_group']);
  });

  // 4. 创建开发者联系人表
  await knex.schema.createTable('developer_contacts', (table) => {
    table.increments('id').primary();
    table.integer('developer_id').unsigned().notNullable();
    table.string('contact_type', 50).notNullable();
    table.string('name', 50);
    table.string('phone', 20);
    table.string('email', 100);
    table.string('department', 100);
    table.boolean('is_primary').defaultTo(false);
    table.string('status', 20).defaultTo('active');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.foreign('developer_id').references('id').inTable('developers').onDelete('CASCADE');
    table.index(['developer_id', 'contact_type']);
  });

  // 5. 创建应用元数据表
  await knex.schema.createTable('app_metadata', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable();
    table.string('metadata_type', 50).notNullable();
    table.string('metadata_key', 100).notNullable();
    table.text('metadata_value');
    table.string('language', 10).defaultTo('zh-CN');
    table.integer('store_id').unsigned();
    table.string('version', 20);
    table.string('status', 20).defaultTo('active');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.foreign('app_id').references('id').inTable('apps').onDelete('CASCADE');
    table.foreign('store_id').references('id').inTable('stores').onDelete('CASCADE');
    table.index(['app_id', 'metadata_type', 'store_id']);
  });

  // 6. 创建发布审计日志表
  await knex.schema.createTable('release_audit_logs', (table) => {
    table.increments('id').primary();
    table.integer('release_id').unsigned().notNullable();
    table.integer('user_id').unsigned().notNullable();
    table.string('action', 50).notNullable();
    table.text('old_value');
    table.text('new_value');
    table.string('ip_address', 45);
    table.text('user_agent');
    table.text('description');
    table.timestamp('created_at').defaultTo(knex.fn.now());

    table.foreign('release_id').references('id').inTable('releases').onDelete('CASCADE');
    table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
    table.index(['release_id', 'user_id', 'action', 'created_at']);
  });

  // 7. 创建应用商店状态表
  await knex.schema.createTable('app_store_status', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable();
    table.integer('store_id').unsigned().notNullable();
    table.string('current_version', 50);
    table.string('store_status', 50);
    table.string('review_status', 50);
    table.timestamp('last_review_date');
    table.timestamp('last_updated_date');
    table.integer('download_count');
    table.decimal('rating', 3, 2);
    table.integer('review_count');
    table.string('store_url', 500);
    table.string('data_source', 50).defaultTo('api');
    table.timestamp('last_sync_at');
    table.string('sync_status', 20).defaultTo('pending');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.foreign('app_id').references('id').inTable('apps').onDelete('CASCADE');
    table.foreign('store_id').references('id').inTable('stores').onDelete('CASCADE');
    table.unique(['app_id', 'store_id']);
    table.index(['sync_status', 'last_sync_at']);
  });

  // 8. 创建索引
  await knex.schema.raw('CREATE INDEX idx_store_credentials_token_expires ON store_credentials(token_expires_at)');
  await knex.schema.raw('CREATE INDEX idx_store_credentials_validation_status ON store_credentials(validation_status)');
}

export async function down(knex: Knex): Promise<void> {
  // 删除新增的表
  await knex.schema.dropTableIfExists('app_store_status');
  await knex.schema.dropTableIfExists('release_audit_logs');
  await knex.schema.dropTableIfExists('app_metadata');
  await knex.schema.dropTableIfExists('developer_contacts');
  await knex.schema.dropTableIfExists('store_specific_configs');
  await knex.schema.dropTableIfExists('app_configs');

  // 恢复原有表的字段
  await knex.schema.alterTable('store_credentials', (table) => {
    table.dropColumn('access_token');
    table.dropColumn('refresh_token');
    table.dropColumn('token_expires_at');
    table.dropColumn('app_key');
    table.dropColumn('app_secret');
    table.dropColumn('developer_name');
    table.dropColumn('company_name');
    table.dropColumn('certification_info');
    table.dropColumn('validated_at');
    table.dropColumn('validation_status');
  });

  await knex.schema.alterTable('releases', (table) => {
    table.dropColumn('retry_count');
    table.dropColumn('max_retries');
    table.dropColumn('next_retry_at');
    table.dropColumn('store_release_id');
    table.dropColumn('store_review_id');
  });

  await knex.schema.alterTable('versions', (table) => {
    table.dropColumn('release_channel');
    table.dropColumn('build_variant');
    table.dropColumn('signature_hash');
    table.dropColumn('md5_hash');
    table.dropColumn('sha256_hash');
  });

  await knex.schema.alterTable('apps', (table) => {
    table.dropColumn('website_url');
    table.dropColumn('support_email');
    table.dropColumn('support_phone');
    table.dropColumn('privacy_policy_url');
    table.dropColumn('terms_of_service_url');
  });

  await knex.schema.alterTable('stores', (table) => {
    table.dropColumn('api_docs_url');
    table.dropColumn('upload_requirements');
    table.dropColumn('review_timeline');
    table.dropColumn('max_file_size_mb');
  });
}