import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('stores', (table) => {
    table.increments('id').primary();
    table.string('name', 50).notNullable().unique();
    table.string('code', 20).notNullable().unique();
    table.string('api_endpoint', 500);
    table.string('status', 20).defaultTo('active');
    table.text('description');
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });

  // 创建索引
  await knex.schema.raw('CREATE INDEX idx_stores_code ON stores(code)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('stores');
}