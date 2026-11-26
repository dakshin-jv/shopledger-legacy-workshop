var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function line(id, name, hsn, price, qty) {
  return { id: id, name: name, sku: 'SKU-' + id, hsn: hsn, price: price, qty: qty };
}

function billedOrder(items, coupon) {
  var totals = pricing.computeTotals(items, coupon);
  return {
    id: 1, date: '01/01/2022', customer: 'Example', status: 'completed',
    items: items, coupon: coupon || '', subtotal: totals.subtotal,
    discount: totals.discount, tax: totals.tax, total: totals.total
  };
}

test('mixed HSN rates match billing on invoice', function () {
  var items = [line(1, 'Rice', '1006', 500, 1), line(2, 'Tea', '0902', 500, 1)];
  var billed = pricing.computeTotals(items, '');
  var printed = invoice.computeInvoiceFigures(billedOrder(items, ''));

  assert.deepEqual(billed.lines.map(function (row) { return [row.gstPercent, row.tax]; }), [[5, 25], [18, 90]]);
  assert.deepEqual([billed.subtotal, billed.tax, billed.cgst, billed.sgst, billed.total], [1000, 115, 57.5, 57.5, 1115]);
  assert.deepEqual(printed.rows.map(function (row) { return [row.gstPercent, row.lineTax]; }), [[5, 25], [18, 90]]);
  assert.deepEqual([printed.subtotal, printed.tax, printed.cgst, printed.sgst, printed.total], [1000, 115, 57.5, 57.5, 1115]);
});

test('percentage coupon cap and tax match billing on invoice', function () {
  var items = [line(1, 'Rice', '1006', 2000, 1)];
  var billed = pricing.computeTotals(items, 'SAVE10');
  var printed = invoice.computeInvoiceFigures(billedOrder(items, 'SAVE10'));

  assert.deepEqual([billed.discount, billed.tax, billed.total], [150, 92.5, 1942.5]);
  assert.deepEqual([printed.discount, printed.tax, printed.total], [150, 92.5, 1942.5]);
});

test('flat discount reduces taxable value on invoice', function () {
  var items = [line(1, 'Rice', '1006', 500, 1)];
  var billed = pricing.computeTotals(items, 'FLAT50');
  var printed = invoice.computeInvoiceFigures(billedOrder(items, 'FLAT50'));

  assert.deepEqual([billed.discount, billed.tax, billed.total], [50, 22.5, 472.5]);
  assert.deepEqual([printed.discount, printed.tax, printed.total], [50, 22.5, 472.5]);
});

test('decimal and zero explicit GST rates match billing on invoice', function () {
  var fractional = Object.assign(line(1, 'Item', '1006', 100, 1), { gstRate: 0.05 });
  var zero = Object.assign(line(2, 'Item', '1006', 100, 1), { gstRate: 0 });
  assert.deepEqual(pricing.computeTotals([fractional, zero], '').lines.map(function (row) { return row.gstPercent; }), [5, 0]);
  assert.deepEqual(invoice.computeInvoiceFigures({ items: [fractional, zero] }).rows.map(function (row) { return row.gstPercent; }), [5, 0]);
});

test('CURRENT BEHAVIOUR: matching 18% invoice has no reconciliation notice', function () {
  var order = billedOrder([line(1, 'Tea', '0902', 100, 1)], '');
  var figures = invoice.computeInvoiceFigures(order);
  assert.deepEqual([figures.tax, figures.total], [18, 118]);
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
  assert.equal(reports.getGstReconciliation({ orders: [order] }).mismatchCount, 0);
});

test('CURRENT BEHAVIOUR: reconciliation reports mismatch and excludes cancelled orders', function () {
  var order = billedOrder([line(1, 'Rice', '1006', 500, 1)], '');
  order.tax = 90;
  order.total = 590;
  var cancelled = Object.assign({}, order, { id: 2, status: 'cancelled' });
  var result = reports.getGstReconciliation({ orders: [order, cancelled] });

  assert.deepEqual([result.totalChecked, result.mismatchCount, result.totalDelta], [1, 1, 65]);
  assert.deepEqual([result.rows[0].ledgerTax, result.rows[0].invoiceTax, result.rows[0].delta, result.rows[0].matched], [90, 25, -65, false]);
  assert.match(invoice.render(order), /Invoice computed total \(₹525\.00\).*Order Ledger recorded total \(₹590\.00\).*−?[-]?₹65\.00/);
});
