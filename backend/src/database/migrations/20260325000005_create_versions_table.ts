import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('versions', (table) => {
    table.increments('id').primary();
    table.integer('app_id').unsigned().notNullable();
    table.integer('version_code').notNullable();
    table.string('version_name', 50).notNullable();
    table.string('build_number', 50);
    table.text('release_notes');
    table.string('download_url', 500);
    table.integer('file_size');
    table.integer('min_sdk_version');
    table.integer('target_sdk_version');
    table.string('status', 20).defaultTo('draft');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    // 外键约束
    table.foreign('app_id').references('id').inTable('apps').onDelete('CASCADE');

    // 唯一约束：一个应用不能有重复的版本号
    table.unique(['app_id', 'version_code']);
  });

  // 创建索引
  await knex.schema.raw('CREATE INDEX idx_versions_app_id ON versions(app_id)');
  await knex.schema.raw('CREATE INDEX idx_versions_status ON versions(status)');
  await knex.schema.raw('CREATE INDEX idx_versions_created_at ON versions(created_at)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('versions');
}