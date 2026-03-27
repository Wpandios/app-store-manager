import db from '../config/database';

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginationResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export abstract class BaseModel<T> {
  protected tableName: string;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  /**
   * 创建新记录
   */
  async create(data: Partial<T>): Promise<T> {
    const [id] = await db(this.tableName).insert(data);
    return this.findById(id);
  }

  /**
   * 批量创建记录
   */
  async createMany(data: Partial<T>[]): Promise<number[]> {
    return await db(this.tableName).insert(data);
  }

  /**
   * 根据ID查找记录
   */
  async findById(id: number | string): Promise<T | null> {
    return db(this.tableName).where({ id }).first();
  }

  /**
   * 根据条件查找单条记录
   */
  async findOne(conditions: Partial<T>): Promise<T | null> {
    return db(this.tableName).where(conditions).first();
  }

  /**
   * 根据条件查找多条记录
   */
  async findAll(conditions?: Partial<T>): Promise<T[]> {
    const query = db(this.tableName);
    if (conditions) {
      query.where(conditions);
    }
    return query;
  }

  /**
   * 分页查询
   */
  async paginate(
    conditions?: Partial<T>,
    options: PaginationOptions = {}
  ): Promise<PaginationResult<T>> {
    const {
      page = 1,
      limit = 20,
      sortBy = 'created_at',
      sortOrder = 'desc'
    } = options;

    const offset = (page - 1) * limit;

    const query = db(this.tableName);
    if (conditions) {
      query.where(conditions);
    }

    // 获取总数
    const totalResult = await query.clone().count('* as count').first();
    const total = totalResult ? Number(totalResult.count) : 0;

    // 获取分页数据
    const items = await query
      .orderBy(sortBy, sortOrder)
      .offset(offset)
      .limit(limit);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * 更新记录
   */
  async update(id: number | string, data: Partial<T>): Promise<T | null> {
    await db(this.tableName)
      .where({ id })
      .update({ ...data, updated_at: db.fn.now() });
    return this.findById(id);
  }

  /**
   * 删除记录
   */
  async delete(id: number | string): Promise<boolean> {
    const result = await db(this.tableName).where({ id }).delete();
    return result > 0;
  }

  /**
   * 批量删除
   */
  async deleteMany(conditions: Partial<T>): Promise<number> {
    return await db(this.tableName).where(conditions).delete();
  }

  /**
   * 统计数量
   */
  async count(conditions?: Partial<T>): Promise<number> {
    const query = db(this.tableName);
    if (conditions) {
      query.where(conditions);
    }
    const result = await query.count('* as count').first();
    return result ? Number(result.count) : 0;
  }

  /**
   * 判断记录是否存在
   */
  async exists(conditions: Partial<T>): Promise<boolean> {
    const result = await db(this.tableName)
      .where(conditions)
      .select('id')
      .first();
    return !!result;
  }
}