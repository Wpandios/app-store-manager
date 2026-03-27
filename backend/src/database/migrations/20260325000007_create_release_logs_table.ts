import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('release_logs', (table) => {
    table.increments('id').primary();
    table.integer('release_id').unsigned().notNullable();
    table.string('log_level', 10).notNullable();
    table.text('message').notNullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());

    // 外键约束
    table.foreign('release_id').references('id').inTable('releases').onDelete('CASCADE');
  });

  // 创建索引
  await knex.schema.raw('CREATE INDEX idx_release_logs_release_id ON release_logs(release_id)');
  await knex.schema.raw('CREATE INDEX idx_release_logs_log_level ON release_logs(log_level)');
  await knex.schema.raw('CREATE INDEX idx_release_logs_created_at ON release_logs(created_at)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('release_logs');
}