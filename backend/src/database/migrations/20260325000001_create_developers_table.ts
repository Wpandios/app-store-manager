import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('developers', (table) => {
    table.increments('id').primary();
    table.string('name', 100).notNullable();
    table.string('company_code', 50).notNullable().unique();
    table.string('contact_person', 50);
    table.string('contact_phone', 20);
    table.string('contact_email', 100);
    table.string('status', 20).defaultTo('active');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  // 创建索引
  await knex.schema.raw('CREATE INDEX idx_developers_company_code ON developers(company_code)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('developers');
}