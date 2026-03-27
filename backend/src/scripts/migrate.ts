import db from '../config/database';
import path from 'path';
import fs from 'fs';

async function runMigrations() {
  try {
    console.log('开始执行数据库迁移...');
    
    // 创建migrations目录
    const migrationsDir = path.resolve(__dirname, '../database/migrations');
    if (!fs.existsSync(migrationsDir)) {
      fs.mkdirSync(migrationsDir, { recursive: true });
    }
    
    // 执行迁移
    const [batchNo, log] = await db.migrate.latest();
    console.log(`迁移完成，批次号: ${batchNo}`);
    console.log('迁移日志:', log);
    
    // 检查表结构
    const tables = await db.raw(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'knex_%'
    `);
    
    console.log('数据库表列表:');
    tables.forEach((table: any) => {
      console.log(`  - ${table.name}`);
    });
    
    console.log('数据库迁移完成！');
    process.exit(0);
  } catch (error) {
    console.error('数据库迁移失败:', error);
    process.exit(1);
  }
}

runMigrations();