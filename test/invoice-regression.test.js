var test = require('node:test');
var assert = require('node:assert/strict');
var invoice = require('../lib/invoice');

test('invoice reflects billed totals and discounted GST for mixed slabs', function () {
  var order = {
    id: 42, date: '01/01/2022', customer: 'Example', coupon: 'SAVE10',
    items: [
      { id: 1, name: 'Rice', sku: 'R', hsn: '1006', price: 500, qty: 1 },
      { id: 2, name: 'Tea', sku: 'T', hsn: '0902', price: 500, qty: 1 }
    ],
    subtotal: 1000, discount: 100, tax: 103.5, total: 1003.5
  };
  var figures = invoice.computeInvoiceFigures(order);
  assert.deepEqual([figures.subtotal, figures.discount, figures.tax, figures.cgst, figures.sgst, figures.total],
    [1000, 100, 103.5, 51.75, 51.75, 1003.5]);
  assert.deepEqual(figures.rows.map(function (row) { return [row.gstPercent, row.lineTax]; }), [[5, 22.5], [18, 81]]);
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
});
