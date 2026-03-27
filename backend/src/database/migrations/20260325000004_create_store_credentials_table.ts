import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('store_credentials', (table) => {
    table.increments('id').primary();
    table.integer('store_id').unsigned().notNullable();
    table.integer('developer_id').unsigned().notNullable();
    table.integer('app_id').unsigned().notNullable();
    table.string('api_key', 500);
    table.string('api_secret', 500);
    table.string('account_id', 100);
    table.text('extra_config'); // JSON格式存储额外配置
    table.string('status', 20).defaultTo('active');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    // 外键约束
    table.foreign('store_id').references('id').inTable('stores').onDelete('CASCADE');
    table.foreign('developer_id').references('id').inTable('developers').onDelete('CASCADE');
    table.foreign('app_id').references('id').inTable('apps').onDelete('CASCADE');

    // 唯一约束：一个应用在一个商店只能有一套凭证
    table.unique(['store_id', 'developer_id', 'app_id']);
  });

  // 创建索引
  await knex.schema.raw('CREATE INDEX idx_store_credentials_store_id ON store_credentials(store_id)');
  await knex.schema.raw('CREATE INDEX idx_store_credentials_developer_id ON store_credentials(developer_id)');
  await knex.schema.raw('CREATE INDEX idx_store_credentials_app_id ON store_credentials(app_id)');
  await knex.schema.raw('CREATE INDEX idx_store_credentials_status ON store_credentials(status)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('store_credentials');
}