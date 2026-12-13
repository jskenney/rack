import { tests } from './harness.js';
import './model.test.js';
import './edit.test.js';
import './cable-import.test.js';
import './cables.test.js';
import './convenience.test.js';
import './chassis.test.js';
import './api.test.js';
import './detail.test.js';
import './distance.test.js';
import './network.test.js';
import './planning.test.js';
import './report.test.js';
import './layout.test.js';
import './lshw.test.js';
import './library.test.js';
import './transceiver.test.js';
import './power.test.js';
import './examples.test.js';
import './history.test.js';
import './import.test.js';
import './links.test.js';
import './rooms.test.js';
import './settings.test.js';
import './source.test.js';

const list = document.getElementById('results');
let failed = 0;
for (const { name, fn } of tests) {
  const item = document.createElement('li');
  try {
    await fn();
    item.className = 'pass';
    item.textContent = `✓ ${name}`;
  } catch (e) {
    failed++;
    item.className = 'fail';
    item.textContent = `✗ ${name}\n   ${e.message}`;
  }
  list.append(item);
}
document.getElementById('summary').textContent =
  `${tests.length - failed} of ${tests.length} passed` + (failed ? `, ${failed} failed` : '');
window.testResults = { total: tests.length, failed };
