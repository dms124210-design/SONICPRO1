'use strict';
const assert = require('assert');
const { classifyServers, orderAvailable } = require('../lib/pairing-allocator');

const fleet = [
  { id: 'ordinary', enabled: 'true', capacity: '25', used: '2', live: 'Live' },
  { id: 'premium', enabled: 'true', capacity: '25', used: '2', premiumOnly: 'true', live: 'true' },
  { id: 'admin', enabled: 'true', capacity: '25', used: '2', adminOnly: '1', live: true },
  { id: 'full', enabled: true, capacity: '25', used: '25', live: true }
];

function ids(result) { return result.available.map(x => x.server.id); }

let result = classifyServers(fleet, { isPremium: true, isAdmin: true });
assert.deepStrictEqual(ids(result).sort(), ['admin', 'ordinary', 'premium']);
assert.strictEqual(result.allEligibleFull, false);

result = classifyServers(fleet, { isPremium: true, isAdmin: false });
assert.deepStrictEqual(ids(result).sort(), ['ordinary', 'premium']);
assert.ok(!ids(result).includes('admin'));

result = classifyServers(fleet, { isPremium: false, isAdmin: false });
assert.deepStrictEqual(ids(result), ['ordinary']);
assert.ok(!ids(result).includes('premium'));
assert.ok(!ids(result).includes('admin'));

result = classifyServers([{ id: 'full', enabled: 'true', capacity: '25', used: '25', live: 'online' }], { isPremium: false });
assert.strictEqual(result.allEligibleFull, true);
assert.strictEqual(result.available.length, 0);

result = classifyServers([{ id: 'offline', enabled: true, capacity: '25', used: '2', live: 'offline' }], { isPremium: false });
assert.strictEqual(result.allEligibleFull, false);
assert.strictEqual(result.available.length, 0);

const rotatedA = orderAvailable(result = [ { server: { id: '1' } }, { server: { id: '2' } }, { server: { id: '3' } } ], 0);
const rotatedB = orderAvailable(result, 1);
assert.deepStrictEqual(rotatedA.map(x => x.server.id), ['1', '2', '3']);
assert.deepStrictEqual(rotatedB.map(x => x.server.id), ['2', '3', '1']);

console.log('pairing allocator tests passed');
