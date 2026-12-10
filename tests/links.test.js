import { mergeConfig } from '../js/config.js';
import { deviceLinks, fillPattern, safeUrl } from '../js/model/links.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const server = (portGroups, ports) => ({ id: 'd', name: 'web 1', hostname: 'web1', domain: 'lab.example', portGroups, ports });

test('links: the IPMI link appears once the IPMI port has an address', () => {
  equal(deviceLinks(server([{ id: 'g', count: 1, role: 'ipmi' }]), config), []);
  const d = server([{ id: 'n', count: 2 }, { id: 'g', count: 1, role: 'ipmi' }], { 'n:1': { ip: '10.0.0.9' }, 'g:1': { ip: '10.9.0.5/24' } });
  equal(deviceLinks(d, config), [{ label: 'IPMI', url: 'https://10.9.0.5/' }]);
});

test('links: patterns are filled and encoded; own links are added; unsafe addresses are dropped', () => {
  const cfg = { links: [{ label: 'Graphs', url: 'https://mon.example/host?h={fqdn}&n={name}' }, { label: 'Tag', url: 'https://x/{assetTag}' }, { label: 'Bad', url: 'javascript:alert({name})' }] };
  const d = { ...server(), links: [{ label: 'Ticket', url: 'https://tickets.example/42' }, { label: 'x', url: 'javascript:alert(1)' }, { url: 'data:text/html,hi' }] };
  equal(deviceLinks(d, cfg), [
    { label: 'Graphs', url: 'https://mon.example/host?h=web1.lab.example&n=web%201' },
    { label: 'Ticket', url: 'https://tickets.example/42' },
  ]);
  equal([safeUrl('ssh://admin@10.0.0.1'), safeUrl('file:///etc/passwd'), fillPattern('{ipmi}', { ipmi: 'javascript:1' })], ['ssh://admin@10.0.0.1', null, null]);
});
