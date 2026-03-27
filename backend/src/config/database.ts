import knex from 'knex';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

const dbDir = path.resolve(__dirname, '../../database');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = knex({
  client: 'better-sqlite3',
  connection: {
    filename: path.resolve(dbDir, 'app_store_manager.db')
  },
  useNullAsDefault: true
});

export default db;
