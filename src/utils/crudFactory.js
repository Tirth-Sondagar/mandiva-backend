const router = require('express').Router();
const { pool } = require('../config/database');
const ApiError = require('./ApiError');
const ApiResponse = require('./ApiResponse');
const { getPagination, paginationMeta } = require('./pagination');
const slugify = require('./slugify');

function buildResourceRouter(config) {
  const r = require('express').Router();
  const table = config.table;
  const fields = config.fields;
  const select = config.select || '*';
  const searchable = config.search || [];
  const slugField = config.slugField || null;
  const publicOnly = config.publicOnly === true;

  r.get('/', async (req, res) => {
    const { page, limit, offset } = getPagination(req.query);
    const where = [];
    const values = [];
    if (config.activeField && (publicOnly || req.query.active !== undefined)) {
      where.push(`${config.activeField} = ?`);
      values.push(publicOnly ? 1 : Number(req.query.active) ? 1 : 0);
    }
    if (config.statusField && req.query.status && config.statusValues?.includes(req.query.status)) {
      where.push(`${config.statusField} = ?`); values.push(req.query.status);
    }
    if (req.query.search && searchable.length) {
      where.push(`(${searchable.map((field) => `${field} LIKE ?`).join(' OR ')})`);
      searchable.forEach(() => values.push(`%${req.query.search}%`));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderBy = config.orderBy || 'id DESC';
    const [[count]] = await pool.execute(`SELECT COUNT(*) AS total FROM ${table} ${whereSql}`, values);
    const [rows] = await pool.execute(`SELECT ${select} FROM ${table} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`, [...values, limit, offset]);
    res.json(new ApiResponse(200, `${config.label} fetched`, rows, paginationMeta(page, limit, count.total)));
  });

  r.get('/:id', async (req, res) => {
    const [rows] = await pool.execute(`SELECT ${select} FROM ${table} WHERE id = ? LIMIT 1`, [req.params.id]);
    if (!rows.length) throw new ApiError(404, `${config.labelSingular} not found`);
    res.json(new ApiResponse(200, `${config.labelSingular} fetched`, rows[0]));
  });

  r.post('/', async (req, res) => {
    const data = {};
    for (const field of fields) if (req.body[field] !== undefined) data[field] = req.body[field];
    for (const field of config.required || []) if (data[field] === undefined || data[field] === null || data[field] === '') throw new ApiError(422, `${field} is required`);
    if (slugField && !data[slugField] && data.name) data[slugField] = slugify(data.name);
    if (config.normalize) config.normalize(data, req);
    if (config.validate) config.validate(data, req);
    const keys = Object.keys(data);
    if (!keys.length) throw new ApiError(400, 'No valid fields were supplied');
    const [result] = await pool.execute(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((key) => data[key]));
    res.status(201).json(new ApiResponse(201, `${config.labelSingular} created`, { id: result.insertId }));
  });

  r.patch('/:id', async (req, res) => {
    const data = {};
    for (const field of fields) if (req.body[field] !== undefined) data[field] = req.body[field];
    if (slugField && data.name && !data[slugField]) data[slugField] = slugify(data.name);
    if (config.normalize) config.normalize(data, req);
    if (config.validate) config.validate(data, req);
    const keys = Object.keys(data);
    if (!keys.length) throw new ApiError(400, 'No valid fields were supplied');
    const [result] = await pool.execute(`UPDATE ${table} SET ${keys.map((key) => `${key} = ?`).join(', ')} WHERE id = ?`, [...keys.map((key) => data[key]), req.params.id]);
    if (!result.affectedRows) throw new ApiError(404, `${config.labelSingular} not found`);
    res.json(new ApiResponse(200, `${config.labelSingular} updated`));
  });

  r.delete('/:id', async (req, res) => {
    let result;
    if (config.activeField) result = (await pool.execute(`UPDATE ${table} SET ${config.activeField} = 0 WHERE id = ?`, [req.params.id]))[0];
    else if (config.softDelete) result = (await pool.execute(`UPDATE ${table} SET deleted_at = UTC_TIMESTAMP() WHERE id = ?`, [req.params.id]))[0];
    else result = (await pool.execute(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]))[0];
    if (!result.affectedRows) throw new ApiError(404, `${config.labelSingular} not found`);
    res.json(new ApiResponse(200, `${config.labelSingular} deleted`));
  });
  return r;
}
module.exports = { buildResourceRouter };
