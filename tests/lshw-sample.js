// A made-up `lshw -json` report in the shape the tool writes, for the tests
// and as examples/lshw/web-01.json.

const dimm = (n, size) => ({
  id: `bank:${n}`, class: 'memory', claimed: true, slot: `DIMM_${n}`,
  ...(size
    ? { description: 'DIMM DDR4 Synchronous Registered (Buffered) 2933 MHz (0.3 ns)', product: 'EX32G2933R', vendor: 'Example Memory', serial: `M00${n}`, units: 'bytes', size, width: 64, clock: 2933000000 }
    : { description: 'DIMM DDR4 Synchronous [empty]', product: 'NO DIMM', vendor: 'NO DIMM', serial: 'NO DIMM' }),
});
const nic = (n, bus, extra) => ({
  id: `network:${n}`, class: 'network', claimed: true, description: 'Ethernet interface', vendor: 'Example Networks',
  businfo: bus, logicalname: `eno${n + 1}`, serial: `02:00:5e:10:00:0${'cd'[n]}`, units: 'bit/s', ...extra,
});

export const SAMPLE = {
  id: 'web-01', class: 'system', claimed: true, description: 'Rack Mount Chassis',
  product: 'ES-1100 (To be filled by O.E.M.)', vendor: 'Example Systems', version: '1.0', serial: 'ESX1100A0042', width: 64,
  children: [{
    id: 'core', class: 'bus', claimed: true, description: 'Motherboard', product: 'X12-EX', vendor: 'Example Boards', serial: 'BRD0042',
    children: [
      { id: 'firmware', class: 'memory', description: 'BIOS', vendor: 'Example BIOS Inc.', version: '2.4', date: '03/14/2025', units: 'bytes', size: 65536 },
      { id: 'cpu:0', class: 'processor', product: 'Example(R) Gold 6330 CPU @ 2.00GHz', vendor: 'Example Corp.', slot: 'CPU1', units: 'Hz', size: 2000000000, capacity: 4500000000, configuration: { cores: '28', enabledcores: '28', threads: '56' } },
      { id: 'cpu:1', class: 'processor', product: 'Example(R) Gold 6330 CPU @ 2.00GHz', vendor: 'Example Corp.', slot: 'CPU2', units: 'Hz', size: 2000000000, capacity: 4500000000, configuration: { cores: '28', enabledcores: '28', threads: '56' } },
      { id: 'cache:0', class: 'memory', description: 'L1 cache', units: 'bytes', size: 2293760 },
      { id: 'memory', class: 'memory', description: 'System Memory', units: 'bytes', size: 137438953472, children: [dimm(0, 34359738368), dimm(1, 34359738368), dimm(2, 34359738368), dimm(3, 34359738368), dimm(4, 0), dimm(5, 0)] },
      {
        id: 'pci', class: 'bridge', businfo: 'pci@0000:00:00.0', description: 'Host bridge',
        children: [
          nic(0, 'pci@0000:18:00.0', { product: 'Ethernet Controller 10G', size: 10000000000, capacity: 10000000000, configuration: { autonegotiation: 'on', driver: 'exnic', ip: '10.10.0.12', link: 'yes', port: 'twisted pair', speed: '10Gbit/s' } }),
          nic(1, 'pci@0000:18:00.1', { product: 'Ethernet Controller 10G', capacity: 10000000000, configuration: { driver: 'exnic', link: 'no', port: 'twisted pair' } }),
          { id: 'network:2', class: 'network', description: 'Ethernet interface', product: 'Ethernet Virtual Function', businfo: 'pci@0000:18:02.0', logicalname: 'eno1v0', serial: '02:00:5e:20:00:99' },
          { id: 'display', class: 'display', description: 'VGA compatible controller', product: 'ASPEED Graphics Family', vendor: 'ASPEED Technology, Inc.', businfo: 'pci@0000:03:00.0' },
          { id: 'display:1', class: 'display', description: 'VGA compatible controller', product: 'EX 4000 Compute', vendor: 'Example Graphics', businfo: 'pci@0000:65:00.0' },
          {
            id: 'sata', class: 'storage', description: 'SATA controller', product: 'C620 SATA Controller [AHCI mode]', vendor: 'Example Corp.', businfo: 'pci@0000:00:17.0',
            children: [
              { id: 'disk:0', class: 'disk', description: 'ATA Disk', product: 'EXAMPLE SSD 960', vendor: 'ATA', businfo: 'scsi@0:0.0.0', logicalname: '/dev/sda', serial: 'S1', units: 'bytes', size: 960197124096 },
              { id: 'disk:1', class: 'disk', description: 'ATA Disk', product: 'EXAMPLE SSD 960', vendor: 'ATA', businfo: 'scsi@1:0.0.0', logicalname: '/dev/sdb', serial: 'S2', units: 'bytes', size: 960197124096 },
              { id: 'cdrom', class: 'disk', description: 'DVD reader', product: 'Virtual CDROM', businfo: 'scsi@5:0.0.0', logicalname: '/dev/sr0' },
            ],
          },
          {
            id: 'nvme', class: 'storage', description: 'NVMe device', product: 'EXAMPLE NV1920', vendor: 'Example Storage', businfo: 'pci@0000:5e:00.0', logicalname: '/dev/nvme0', serial: 'N1',
            children: [
              { id: 'namespace:0', class: 'disk', description: 'NVMe disk', logicalname: 'hwmon2' },
              { id: 'namespace:1', class: 'disk', description: 'NVMe disk', businfo: 'nvme@0:1', logicalname: '/dev/nvme0n1', units: 'bytes', size: 1920383410176 },
            ],
          },
        ],
      },
    ],
  },
  { id: 'power:0', class: 'power', description: 'To Be Filled By O.E.M.', product: 'PWS-800', vendor: 'Example Power', serial: 'P1', units: 'mWh', capacity: 800000 },
  { id: 'power:1', class: 'power', description: 'To Be Filled By O.E.M.', product: 'PWS-800', vendor: 'Example Power', serial: 'P2', units: 'mWh', capacity: 800000 },
  { id: 'network', class: 'network', description: 'Ethernet interface', logicalname: 'docker0', serial: '02:42:00:00:00:01', configuration: { ip: '172.17.0.1' } },
  ],
};
