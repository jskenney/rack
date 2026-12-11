import { mergeConfig } from '../js/config.js';
import { addCable, mismatch, pickEmptyCage, pickSocket, transceiverFix } from '../js/model/cables.js';
import { connectorText, expandPorts, isCage, setTransceiver, transceiverChoices, transceiverCounts } from '../js/model/ports.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () => ({
  racks: [], rooms: [], templates: [], cables: [],
  devices: [
    { id: 'sw', name: 'sw', kind: 'switch', portGroups: [{ id: 'g', count: 4, speed: '10G', connector: 'SFP+' }, { id: 'm', count: 1, speed: '1G', connector: 'RJ45' }] },
    { id: 'srv', name: 'srv', portGroups: [{ id: 'e', count: 2, speed: '10G', connector: 'RJ45' }] },
  ],
});

test('a transceiver changes what a cage takes, and only cages hold one', () => {
  const s = site();
  const sw = s.devices[0];
  assert(isCage('SFP+') && isCage('QSFP28') && !isCage('RJ45') && !isCage('LC'));
  equal(transceiverChoices(config), ['RJ45', 'LC', 'MPO']);
  equal(setTransceiver(sw, 'g:2', 'RJ45'), 1);
  equal(setTransceiver(sw, 'm:1', 'LC'), 0); // an RJ45 port is not a cage
  const p2 = expandPorts(sw)[1];
  equal([p2.connector, p2.cage, p2.xcvr, connectorText(p2)], ['RJ45', 'SFP+', 'RJ45', 'SFP+ with RJ45 transceiver']);
  equal(expandPorts(sw)[0].connector, 'SFP+');
  equal(setTransceiver(sw, 'g', 'RJ45'), 3); // the rest of the group
  equal(transceiverCounts(sw), [['RJ45', 4]]);
  equal(setTransceiver(sw, 'g', null), 4);
  equal(sw.ports, undefined);
});

test('cabling: a copper cable finds the port with a transceiver, and a mismatch offers one', () => {
  const s = site();
  const [sw, srv] = s.devices;
  const cable = addCable(s, { device: 'srv', port: 'e:1' }, { device: 'sw', port: 'g:1' }).cable ?? s.cables[0];
  assert(mismatch(s, config, cable));
  const fix = transceiverFix(s, config, cable);
  equal([fix.device, fix.port, fix.connector], ['sw', 'g:1', 'RJ45']);
  setTransceiver(sw, fix.port, fix.connector);
  equal([mismatch(s, config, cable), transceiverFix(s, config, cable)], [null, null]);
  setTransceiver(sw, 'g:3', 'RJ45');
  // The next 10G copper cable goes to port 3, the free one that takes copper, not port 2.
  equal(pickSocket(s, config, sw, { speed: '10G', connector: 'RJ45' }).end?.port, 'g:3');
  assert(srv);
  // With no copper port free, a copper cable is offered the next empty cage and the transceiver to fit.
  const bare = site();
  bare.devices[0].portGroups.pop();
  assert(pickSocket(bare, config, bare.devices[0], { speed: '10G', connector: 'RJ45' }).error);
  const cage = pickEmptyCage(bare, config, bare.devices[0], { speed: '10G', connector: 'RJ45' });
  equal([cage.end.port, cage.fit], ['g:1', 'RJ45']);
  equal(pickEmptyCage(bare, config, bare.devices[0], { speed: '10G', connector: 'SFP+' }), null);
});
