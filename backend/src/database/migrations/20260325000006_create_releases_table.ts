import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('releases', (table) => {
    table.increments('id').primary();
    table.integer('version_id').unsigned().notNullable();
    table.integer('store_id').unsigned().notNullable();
    table.string('release_type', 20).defaultTo('standard');
    table.timestamp('scheduled_time');
    table.timestamp('actual_time');
    table.string('status', 20).defaultTo('pending');
    table.integer('progress').defaultTo(0);
    table.text('error_message');
    table.string('result_url', 500);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    // 外键约束
    table.foreign('version_id').references('id').inTable('versions').onDelete('CASCADE');
    table.foreign('store_id').references('id').inTable('stores').onDelete('CASCADE');

    // 唯一约束：一个版本在一个商店只能有一个发布记录
    table.unique(['version_id', 'store_id']);
  });

  // 创建索引
  await knex.schema.raw('CREATE INDEX idx_releases_version_id ON releases(version_id)');
  await knex.schema.raw('CREATE INDEX idx_releases_store_id ON releases(store_id)');
  await knex.schema.raw('CREATE INDEX idx_releases_status ON releases(status)');
  await knex.schema.raw('CREATE INDEX idx_releases_created_at ON releases(created_at)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('releases');
}