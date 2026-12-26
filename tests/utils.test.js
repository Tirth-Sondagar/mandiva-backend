const test = require('node:test');
const assert = require('node:assert/strict');
const slugify = require('../src/utils/slugify');
const { getPagination, paginationMeta } = require('../src/utils/pagination');
const ApiResponse = require('../src/utils/ApiResponse');

test('slugify creates stable URL-safe slugs', () => {
  assert.equal(slugify('  Mandiva Premium Shirts  '), 'mandiva-premium-shirts');
  assert.equal(slugify('Café & Décor'), 'cafe-decor');
});

test('pagination applies defaults and caps large page sizes', () => {
  assert.deepEqual(getPagination({}), { page: 1, limit: 20, offset: 0 });
  assert.deepEqual(getPagination({ page: '3', limit: '1000' }), { page: 3, limit: 100, offset: 200 });
  assert.deepEqual(getPagination({ page: '-2', limit: '-5' }), { page: 1, limit: 1, offset: 0 });
});

test('pagination metadata includes navigation state', () => {
  assert.deepEqual(paginationMeta(2, 20, 45), { page: 2, limit: 20, total: 45, totalPages: 3, hasNextPage: true, hasPreviousPage: true });
});

test('API response envelope exposes consistent success fields', () => {
  assert.deepEqual({ ...new ApiResponse(201, 'Created', { id: 1 }) }, { success: true, statusCode: 201, message: 'Created', data: { id: 1 } });
  assert.equal(new ApiResponse(422, 'Invalid').success, false);
});
