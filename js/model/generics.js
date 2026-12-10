// Built-in generic devices offered in the palette (DESIGN.md 5.4).

export const GENERICS = [
  { label: '1U server', proto: { name: 'New server', kind: 'server' } },
  { label: '2U server', proto: { name: 'New server', kind: 'server', height: 2 } },
  { label: '1U switch', proto: { name: 'New switch', kind: 'switch' } },
  {
    label: '24-port patch panel',
    proto: {
      name: 'Patch panel',
      kind: 'patch-panel',
      portGroups: [{ id: 'g1', count: 24, connector: 'RJ45' }],
    },
  },
  {
    label: '2U 4-node chassis',
    proto: { name: 'Chassis', kind: 'chassis', height: 2, bays: { rows: 2, cols: 2 } },
  },
  {
    label: '8-outlet PDU',
    proto: { name: 'PDU', kind: 'pdu', portGroups: [{ id: 'g1', count: 8, connector: 'C13', role: 'power' }] },
  },
  {
    label: 'Zero-U PDU (24 outlets)',
    proto: { name: 'PDU', kind: 'pdu', mount: 'right', portGroups: [{ id: 'g1', count: 24, connector: 'C13', role: 'power' }] },
  },
  {
    label: '2U UPS',
    proto: { name: 'UPS', kind: 'ups', height: 2, portGroups: [{ id: 'g1', count: 8, connector: 'C13', role: 'power' }] },
  },
  { label: '1U blank', proto: { name: 'Blank', kind: 'blank' } },
  { label: '2U blank', proto: { name: 'Blank', kind: 'blank', height: 2 } },
];
