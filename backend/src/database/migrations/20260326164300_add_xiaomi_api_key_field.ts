import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('store_credentials', (table) => {
    table.string('xiaomi_api_key', 200).nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('store_credentials', (table) => {
    table.dropColumn('xiaomi_api_key');
  });
}