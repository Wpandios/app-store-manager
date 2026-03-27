import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('apps', (table) => {
    table.increments('id').primary();
    table.string('name', 100).notNullable();
    table.string('package_name', 255).notNullable().unique();
    table.string('app_key', 100).notNullable().unique();
    table.integer('developer_id').unsigned().notNullable();
    table.string('icon_url', 500);
    table.text('description');
    table.string('category', 50);
    table.string('status', 20).defaultTo('active');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    // 外键约束
    table.foreign('developer_id').references('id').inTable('developers').onDelete('CASCADE');
  });

  // 创建索引
  await knex.schema.raw('CREATE INDEX idx_apps_package_name ON apps(package_name)');
  await knex.schema.raw('CREATE INDEX idx_apps_developer_id ON apps(developer_id)');
  await knex.schema.raw('CREATE INDEX idx_apps_status ON apps(status)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('apps');
}